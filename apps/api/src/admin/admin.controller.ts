import type { Writable } from "node:stream";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { EmptyDto } from "../contract/dto.js";
import { TeacherApplications } from "../teacher-applications/teacher-applications.service.js";
import { AdminAuditService, extractAdminRequestContext } from "./admin-audit.service.js";
import {
  AdjustAiEntitlementDto,
  AdminAiAccountsQueryDto,
  AdminAiFeedbackQueryDto,
  AdminClassesQueryDto,
  AdminLessonsQueryDto,
  AdminMediaOrphansQueryDto,
  AdminMutationDto,
  GrantPromotionDto,
  AdminOccMutationDto,
  AdminOpsStatusQueryDto,
  AdminPaymentOrdersQueryDto,
  AdminPaymentsOverviewQueryDto,
  AdminPaymentTransactionsQueryDto,
  AdminPrincipalsQueryDto,
  AdminReviewTeacherAppDto,
  AdminSecurityCasesQueryDto,
  AdminSessionsQueryDto,
  AdminTeacherAppsQueryDto,
  AdminUsersQueryDto,
  AuditEventsQueryDto,
  AuditVerifyQueryDto,
  ChangeUserRoleDto,
  ConfirmActionIntentDto,
  CreateActionIntentDto,
  CreateUserRestrictionDto,
  ExportAuditExcelDto,
  IntentExecutionDto,
  ReconcilePaymentTransactionDto,
} from "./admin.dto.js";
import {
  ADMIN_CONTROLLER_GUARDS,
  AdminConsoleSessionGuard,
  type AdminHttpRequest,
} from "./admin.guards.js";
import { AdminIntentsService } from "./admin-intents.service.js";
import { AdminOpsService } from "./admin-ops.service.js";
import { AdminOutboxService } from "./admin-outbox.service.js";
import {
  AdminAudit,
  Permission,
  RateLimitPolicy,
  RequirePermission,
  RequireStepUp,
} from "./admin-permissions.js";
import { SecuritySignalService } from "./admin-security.service.js";

@Controller("admin")
@RateLimitPolicy("skip")
@UseGuards(...ADMIN_CONTROLLER_GUARDS)
export class AdminController {
  constructor(
    private readonly auditService: AdminAuditService,
    private readonly intentsService: AdminIntentsService,
    private readonly opsService: AdminOpsService,
    private readonly outboxService: AdminOutboxService,
    private readonly securityService: SecuritySignalService,
    private readonly teacherApps: TeacherApplications,
  ) {}

  // ────────────────────────── PHASE 0: Foundation, Session, Intents, Audit ──────────────────────────

  @Get("me")
  @Header("Cache-Control", "no-store")
  me(@Req() req: AdminHttpRequest) {
    const fva = req.adminFva!;
    const session = req.adminSession!;
    const idleExpiresAt = new Date(session.lastSeenAt.getTime() + AdminConsoleSessionGuard.idleTimeoutMs());
    return {
      adminId: req.adminPrincipal!._id,
      roles: req.adminPrincipal!.roles,
      permissions: [...(req.adminPermissions ?? [])],
      revision: req.adminPrincipal!.revision,
      session: {
        sid: session.sid,
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt,
        idleExpiresAt,
        expiresAt: session.expiresAt,
      },
      stepUp: {
        hasMfa: fva.hasMfa,
        f2AgeMinutes: fva.f2Age,
        l1: fva.l1,
        l2: fva.l2,
        l3: fva.l3,
      },
    };
  }

  @Post("session/heartbeat")
  @Header("Cache-Control", "no-store")
  heartbeat(@Req() req: AdminHttpRequest, @Body() _body: EmptyDto) {
    return this.opsService.heartbeatSession(req.adminSession!.sid);
  }

  @Post("session/logout")
  @Header("Cache-Control", "no-store")
  logout(@Req() req: AdminHttpRequest, @Body() _body: EmptyDto) {
    return this.opsService.logoutSession(req.adminSession!.sid);
  }

  @Post("action-intents")
  @RequireStepUp("L3")
  @AdminAudit("admin.action_intent.create")
  createIntent(@Req() req: AdminHttpRequest, @Body() dto: CreateActionIntentDto) {
    return this.intentsService.createIntent(
      extractAdminRequestContext(req, "L3"),
      req.adminPermissions ?? new Set(),
      dto,
    );
  }

  @Get("action-intents/:id")
  getIntent(@Req() req: AdminHttpRequest, @Param("id") id: string) {
    return this.intentsService.getIntent(id, req.user!.clerkUserId, req.adminPermissions ?? new Set());
  }

  @Post("action-intents/:id/approve")
  @RequirePermission(Permission.ADMINS_MANAGE)
  @RequireStepUp("L3")
  @AdminAudit("admin.action_intent.approve")
  approveIntent(@Req() req: AdminHttpRequest, @Param("id") id: string, @Body() dto: AdminMutationDto) {
    return this.intentsService.approveIntent(
      id,
      extractAdminRequestContext(req, "L3"),
      req.adminPermissions ?? new Set(),
      dto,
    );
  }

  @Post("action-intents/:id/confirm")
  @RequireStepUp("L3")
  @AdminAudit("admin.action_intent.confirm")
  async confirmIntent(
    @Req() req: AdminHttpRequest,
    @Param("id") id: string,
    @Body() dto: ConfirmActionIntentDto,
    @Res() res: Writable & { setHeader(name: string, value: string): void; status(code: number): { json(body: unknown): void } },
  ) {
    const ctx = extractAdminRequestContext(req, "L3");
    const perms = req.adminPermissions ?? new Set();
    const preview = await this.intentsService.getIntent(id, ctx.actorId, perms);

    if (preview.action === "media_cleanup") {
      const result = await this.opsService.runMediaCleanupWithIntent(id, dto.payloadHash, ctx, perms, dto.reason);
      res.status(201).json({ data: result });
      return;
    }

    if (preview.action === "export_audit_events") {
      const claimed = await this.intentsService.claimSingleUseIntent(
        id,
        ctx,
        perms,
        dto.payloadHash,
        "export_audit_events",
      );
      const p = claimed.payload as { from: string; to: string; filters?: Record<string, string> };
      await this.auditService.exportExcelToStream(res, ctx, {
        from: p.from,
        to: p.to,
        filters: p.filters,
        reason: dto.reason,
      });
      return;
    }

    const result = await this.intentsService.confirmIntent(id, ctx, perms, dto);
    res.status(201).json({ data: result });
  }

  @Post("action-intents/:id/cancel")
  @AdminAudit("admin.action_intent.cancel")
  cancelIntent(@Req() req: AdminHttpRequest, @Param("id") id: string, @Body() dto: AdminMutationDto) {
    return this.intentsService.cancelIntent(id, extractAdminRequestContext(req, req.adminStepUpLevel ?? "L1"), dto);
  }

  @Get("audit-events")
  @RequirePermission(Permission.AUDIT_READ)
  listAuditEvents(@Query() query: AuditEventsQueryDto) {
    return this.auditService.listEvents(query);
  }

  @Get("audit-events/verify")
  @RequirePermission(Permission.AUDIT_READ)
  verifyAuditChain(@Query() query: AuditVerifyQueryDto) {
    return this.auditService.verifyChain({ fromSeq: query.fromSeq, toSeq: query.toSeq });
  }

  @Post("audit-events/exports")
  @RequirePermission(Permission.AUDIT_EXPORT)
  @RequireStepUp("L3")
  @AdminAudit("admin.audit.export")
  async exportAuditEvents(
    @Req() req: AdminHttpRequest,
    @Body() dto: ExportAuditExcelDto,
    @Res() res: Writable & { setHeader(name: string, value: string): void; status(code: number): any },
  ) {
    const ctx = extractAdminRequestContext(req, "L3");
    const perms = req.adminPermissions ?? new Set();
    await this.intentsService.claimSingleUseIntent(
      dto.intentId,
      ctx,
      perms,
      dto.payloadHash,
      "export_audit_events",
      { from: dto.from, to: dto.to, ...(dto.filters ? { filters: dto.filters } : {}) },
    );
    await this.auditService.exportExcelToStream(res, ctx, {
      from: dto.from,
      to: dto.to,
      filters: dto.filters,
      reason: dto.reason,
    });
  }

  // ────────────────────────── PHASE 1: Users & Teacher Reviews ──────────────────────────

  @Get("users")
  @RequirePermission(Permission.USERS_READ)
  listUsers(@Query() query: AdminUsersQueryDto) {
    return this.opsService.listUsers(query);
  }

  @Get("users/:userId")
  @RequirePermission(Permission.USERS_READ)
  getUser(@Param("userId") userId: string) {
    return this.opsService.getUserDetail(userId);
  }

  @Get("users/:userId/billing")
  @RequirePermission(Permission.USERS_READ)
  getUserBilling(@Param("userId") userId: string) {
    return this.opsService.getUserBilling(userId);
  }

  @Post("users/:userId/promotions")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.promotion.grant")
  grantPromotion(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Body() dto: GrantPromotionDto) {
    return this.opsService.managePromotion(userId, extractAdminRequestContext(req, "L2"), req.adminPermissions ?? new Set(), dto);
  }

  @Post("users/:userId/promotions/:promotionId/revoke")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.promotion.revoke")
  revokePromotion(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Param("promotionId") promotionId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.managePromotion(userId, extractAdminRequestContext(req, "L2"), req.adminPermissions ?? new Set(), dto, promotionId);
  }

  @Post("users/:userId/pii/reveal")
  @RequirePermission(Permission.USERS_PII_REVEAL)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.pii.reveal")
  revealUserPii(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.revealUserPii(userId, extractAdminRequestContext(req, "L2"), dto);
  }

  @Post("users/:userId/suspend")
  @RequirePermission(Permission.USERS_SUSPEND)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.suspend")
  suspendUser(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.setUserSuspension(
      userId,
      true,
      extractAdminRequestContext(req, "L2"),
      req.adminPermissions ?? new Set(),
      dto,
    );
  }

  @Post("users/:userId/unsuspend")
  @RequirePermission(Permission.USERS_SUSPEND)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.unsuspend")
  unsuspendUser(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.setUserSuspension(
      userId,
      false,
      extractAdminRequestContext(req, "L2"),
      req.adminPermissions ?? new Set(),
      dto,
    );
  }

  @Post("users/:userId/sessions/revoke")
  @RequirePermission(Permission.USERS_SUSPEND)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.sessions.revoke")
  revokeUserSessions(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.revokeUserSessions(
      userId,
      extractAdminRequestContext(req, "L2"),
      req.adminPermissions ?? new Set(),
      dto,
    );
  }

  @Patch("users/:userId/role")
  @RequirePermission(Permission.USERS_ROLE)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.role.change")
  changeUserRole(@Req() req: AdminHttpRequest, @Param("userId") userId: string, @Body() dto: ChangeUserRoleDto) {
    return this.opsService.changeUserRole(
      userId,
      extractAdminRequestContext(req, "L2"),
      req.adminPermissions ?? new Set(),
      dto,
    );
  }

  @Get("teacher-applications")
  @RequirePermission(Permission.TEACHER_REVIEWS_READ)
  listTeacherApplications(@Req() req: AdminHttpRequest, @Query() query: AdminTeacherAppsQueryDto) {
    return this.teacherApps.list(req.user!.clerkUserId, query.status, query.after);
  }

  @Get("teacher-applications/:userId")
  @RequirePermission(Permission.TEACHER_REVIEWS_READ)
  detailTeacherApplication(@Req() req: AdminHttpRequest, @Param("userId") userId: string) {
    return this.teacherApps.detail(req.user!.clerkUserId, userId, true);
  }

  @Get("teacher-applications/:userId/proofs/:id")
  @RequirePermission(Permission.TEACHER_REVIEWS_READ)
  async teacherApplicationProof(
    @Req() req: AdminHttpRequest,
    @Param("userId") userId: string,
    @Param("id") id: string,
    @Res() res: { setHeader(name: string, value: string): void; send(data: Buffer): void },
  ) {
    const proof = await this.teacherApps.proof(req.user!.clerkUserId, userId, id);
    res.setHeader("Content-Type", proof.mime);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(proof.name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16))}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.send(proof.buffer);
  }

  @Post("teacher-applications/:userId/review")
  @RequirePermission(Permission.TEACHER_REVIEWS_DECIDE)
  @RequireStepUp("L2")
  @AdminAudit("admin.teacher_applications.review")
  reviewTeacherApplication(
    @Req() req: AdminHttpRequest,
    @Param("userId") userId: string,
    @Body() dto: AdminReviewTeacherAppDto,
  ) {
    return this.opsService.reviewTeacherApplication(userId, extractAdminRequestContext(req, "L2"), dto);
  }

  // ────────────────────────── PHASE 2: Classes, Public Lessons, Media ──────────────────────────

  @Get("classes")
  @RequirePermission(Permission.CLASSES_READ)
  listClasses(@Query() query: AdminClassesQueryDto) {
    return this.opsService.listClasses(query);
  }

  @Get("classes/:classId")
  @RequirePermission(Permission.CLASSES_READ)
  getClass(@Param("classId") classId: string) {
    return this.opsService.getClassDetail(classId);
  }

  @Post("classes/:classId/archive")
  @RequirePermission(Permission.CLASSES_MODERATE)
  @RequireStepUp("L2")
  @AdminAudit("admin.classes.archive")
  archiveClass(@Req() req: AdminHttpRequest, @Param("classId") classId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.setClassArchiveState(classId, true, extractAdminRequestContext(req, "L2"), dto);
  }

  @Post("classes/:classId/restore")
  @RequirePermission(Permission.CLASSES_MODERATE)
  @RequireStepUp("L2")
  @AdminAudit("admin.classes.restore")
  restoreClass(@Req() req: AdminHttpRequest, @Param("classId") classId: string, @Body() dto: AdminMutationDto) {
    return this.opsService.setClassArchiveState(classId, false, extractAdminRequestContext(req, "L2"), dto);
  }

  @Get("lessons")
  @RequirePermission(Permission.CONTENT_READ)
  listPublicLessons(@Query() query: AdminLessonsQueryDto) {
    return this.opsService.listPublicLessons(query);
  }

  @Post("lessons/:id/unpublish")
  @RequirePermission(Permission.CONTENT_MODERATE)
  @RequireStepUp("L2")
  @AdminAudit("admin.lessons.unpublish")
  unpublishLesson(@Req() req: AdminHttpRequest, @Param("id") id: string, @Body() dto: AdminMutationDto) {
    return this.opsService.unpublishPublicLesson(id, extractAdminRequestContext(req, "L2"), dto);
  }

  @Get("media/stats")
  @RequirePermission(Permission.MEDIA_READ)
  getMediaStats() {
    return this.opsService.getMediaStats();
  }

  @Get("media/orphans")
  @RequirePermission(Permission.MEDIA_READ)
  listMediaOrphans(@Query() query: AdminMediaOrphansQueryDto) {
    return this.opsService.listMediaOrphans(query);
  }

  @Post("media/cleanup")
  @RequirePermission(Permission.MEDIA_MANAGE)
  @RequireStepUp("L3")
  @AdminAudit("admin.media.cleanup")
  cleanupMedia(@Req() req: AdminHttpRequest, @Body() dto: IntentExecutionDto) {
    return this.opsService.runMediaCleanupWithIntent(
      dto.intentId,
      dto.payloadHash,
      extractAdminRequestContext(req, "L3"),
      req.adminPermissions ?? new Set(),
      dto.reason,
    );
  }

  // ────────────────────────── PHASE 3: AI Tutor, Ops, Overview ──────────────────────────

  @Get("overview")
  @RequirePermission(Permission.OVERVIEW_READ)
  getOverview() {
    return this.opsService.getOverview();
  }

  @Get("ai/accounts")
  @RequirePermission(Permission.AI_READ)
  listAiAccounts(@Query() query: AdminAiAccountsQueryDto) {
    return this.opsService.listAiAccounts(query);
  }

  @Get("ai/accounts/:userId")
  @RequirePermission(Permission.AI_READ)
  getAiAccount(@Param("userId") userId: string) {
    return this.opsService.getAiAccount(userId);
  }

  @Post("ai/accounts/:userId/entitlement-adjustments")
  @RequirePermission(Permission.AI_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.ai.entitlement_adjustment")
  adjustAiEntitlement(
    @Req() req: AdminHttpRequest,
    @Param("userId") userId: string,
    @Body() dto: AdjustAiEntitlementDto,
  ) {
    return this.opsService.adjustAiEntitlement(userId, extractAdminRequestContext(req, "L2"), dto);
  }

  @Get("ai/health")
  @RequirePermission(Permission.AI_READ)
  getAiHealth() {
    return this.opsService.getAiHealth();
  }

  @Get("ai/feedback")
  @RequirePermission(Permission.AI_READ)
  listAiFeedback(@Query() query: AdminAiFeedbackQueryDto) {
    return this.opsService.listAiFeedback(query);
  }

  @Get("ops/mail-outbox")
  @RequirePermission(Permission.OPS_READ)
  listMailOutbox(@Query() query: AdminOpsStatusQueryDto) {
    return this.outboxService.listMailOutbox(query);
  }

  @Post("ops/mail-outbox/:id/retry")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.ops.mail_outbox.retry")
  retryMailOutbox(@Req() req: AdminHttpRequest, @Param("id") id: string, @Body() dto: AdminMutationDto) {
    return this.outboxService.retryMailOutbox(id, extractAdminRequestContext(req, "L2"), dto);
  }

  @Get("ops/webhook-receipts")
  @RequirePermission(Permission.OPS_READ)
  listWebhookReceipts(@Query() query: AdminOpsStatusQueryDto) {
    return this.opsService.listWebhookReceipts(query);
  }

  @Get("payments/overview")
  @RequirePermission(Permission.OPS_READ)
  getPaymentsOverview(@Query() query: AdminPaymentsOverviewQueryDto) {
    return this.opsService.getPaymentsOverview(query);
  }

  @Get("payments/orders")
  @RequirePermission(Permission.OPS_READ)
  listPaymentOrders(@Query() query: AdminPaymentOrdersQueryDto) {
    return this.opsService.listPaymentOrders(query);
  }

  @Get("payments/transactions")
  @RequirePermission(Permission.OPS_READ)
  listPaymentTransactions(@Query() query: AdminPaymentTransactionsQueryDto) {
    return this.opsService.listPaymentTransactions(query);
  }

  @Post("payments/transactions/:id/reconcile")
  @RequirePermission(Permission.OPS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.payments.reconcile")
  reconcilePaymentTransaction(
    @Req() req: AdminHttpRequest,
    @Param("id") id: string,
    @Body() dto: ReconcilePaymentTransactionDto,
  ) {
    return this.opsService.reconcilePaymentTransaction(id, extractAdminRequestContext(req, "L2"), dto);
  }

  // ────────────────────────── PHASE 4: Admins, Sessions, System Config ──────────────────────────

  @Get("admins")
  @RequirePermission(Permission.ADMINS_READ)
  listAdmins(@Query() query: AdminPrincipalsQueryDto) {
    return this.opsService.listAdmins(query);
  }

  @Get("admins/:id")
  @RequirePermission(Permission.ADMINS_READ)
  getAdmin(@Param("id") id: string) {
    return this.opsService.getAdmin(id);
  }

  @Get("sessions")
  @RequirePermission(Permission.ADMINS_MANAGE)
  listSessions(@Query() query: AdminSessionsQueryDto) {
    return this.opsService.listConsoleSessions(query);
  }

  @Post("sessions/:sid/revoke")
  @RequirePermission(Permission.ADMINS_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.sessions.revoke")
  revokeSession(@Req() req: AdminHttpRequest, @Param("sid") sid: string, @Body() dto: AdminMutationDto) {
    return this.opsService.revokeConsoleSession(sid, extractAdminRequestContext(req, "L2"), dto);
  }

  @Get("system-settings")
  @RequirePermission(Permission.SYSTEM_CONFIG)
  getSystemSettings() {
    return this.opsService.getSystemSettings();
  }

  @Patch("system-settings")
  @RequirePermission(Permission.SYSTEM_CONFIG)
  @RequireStepUp("L3")
  @AdminAudit("admin.update_system_settings")
  updateSystemSettings(@Req() req: AdminHttpRequest, @Body() dto: IntentExecutionDto) {
    return this.intentsService.confirmIntent(
      dto.intentId,
      extractAdminRequestContext(req, "L3"),
      req.adminPermissions ?? new Set(),
      dto,
      "update_system_settings",
    );
  }

  // ────────────────────────── PHASE 5: Security & Abuse ──────────────────────────

  @Get("security/overview")
  @RequirePermission(Permission.SECURITY_READ)
  getSecurityOverview() {
    return this.securityService.getSecurityOverview();
  }

  @Get("security/cases")
  @RequirePermission(Permission.SECURITY_READ)
  listSecurityCases(@Query() query: AdminSecurityCasesQueryDto) {
    return this.securityService.listCases(query);
  }

  @Get("security/cases/:id")
  @RequirePermission(Permission.SECURITY_READ)
  getSecurityCase(@Param("id") id: string) {
    return this.securityService.getCaseDetail(id);
  }

  @Post("security/cases/:id/acknowledge")
  @RequirePermission(Permission.SECURITY_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.security.case.acknowledged")
  acknowledgeSecurityCase(
    @Req() req: AdminHttpRequest,
    @Param("id") id: string,
    @Body() dto: AdminOccMutationDto,
  ) {
    return this.securityService.transitionCase(id, "acknowledged", extractAdminRequestContext(req, "L2"), dto);
  }

  @Post("security/cases/:id/resolve")
  @RequirePermission(Permission.SECURITY_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.security.case.resolved")
  resolveSecurityCase(
    @Req() req: AdminHttpRequest,
    @Param("id") id: string,
    @Body() dto: AdminOccMutationDto,
  ) {
    return this.securityService.transitionCase(id, "resolved", extractAdminRequestContext(req, "L2"), dto);
  }

  @Post("security/cases/:id/false-positive")
  @RequirePermission(Permission.SECURITY_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.security.case.false_positive")
  falsePositiveSecurityCase(
    @Req() req: AdminHttpRequest,
    @Param("id") id: string,
    @Body() dto: AdminOccMutationDto,
  ) {
    return this.securityService.transitionCase(id, "false_positive", extractAdminRequestContext(req, "L2"), dto);
  }

  @Get("users/:userId/risk")
  @RequirePermission(Permission.SECURITY_READ)
  getUserRisk(@Param("userId") userId: string) {
    return this.securityService.getUserRisk(userId);
  }

  @Post("users/:userId/restrictions")
  @RequirePermission(Permission.SECURITY_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.restrictions.create")
  createUserRestriction(
    @Req() req: AdminHttpRequest,
    @Param("userId") userId: string,
    @Body() dto: CreateUserRestrictionDto,
  ) {
    return this.securityService.createManualRestriction(userId, extractAdminRequestContext(req, "L2"), dto);
  }

  @Delete("users/:userId/restrictions/:id")
  @RequirePermission(Permission.SECURITY_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.users.restrictions.remove")
  removeUserRestriction(
    @Req() req: AdminHttpRequest,
    @Param("userId") userId: string,
    @Param("id") id: string,
    @Body() dto: AdminMutationDto,
  ) {
    return this.securityService.removeRestriction(userId, id, extractAdminRequestContext(req, "L2"), dto);
  }

  @Patch("security/rules/:ruleId")
  @RequirePermission(Permission.SECURITY_MANAGE)
  @RequireStepUp("L3")
  @AdminAudit("admin.update_security_rule")
  async updateSecurityRule(
    @Req() req: AdminHttpRequest,
    @Param("ruleId") ruleId: string,
    @Body() dto: IntentExecutionDto,
  ) {
    const perms = req.adminPermissions ?? new Set();
    const preview = await this.intentsService.getIntent(dto.intentId, req.user!.clerkUserId, perms);
    if ((preview.payload as any)?.ruleId !== ruleId) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { ruleId: ["intentRuleMismatch"] } });
    }
    return this.intentsService.confirmIntent(
      dto.intentId,
      extractAdminRequestContext(req, "L3"),
      perms,
      dto,
      "update_security_rule",
    );
  }
}
