import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Connection, type Model } from "mongoose";
import { clerkAccount } from "../auth/clerk-account.js";
import { BillingService } from "../billing/billing.service.js";
import { PLAN_CATALOG, type PaidPlanId } from "../billing/plan-catalog.js";
import { chatEntitlement } from "../chat/chat-store.js";
import { PageResult, pageResult, paginationWindow } from "../contract/pagination.js";
import { NotificationService } from "../notifications/notification.service.js";
import { OpenWorkReconciliationService } from "../open-work/reconciliation.service.js";
import { HybridStore } from "../pdf-review/hybrid-store.js";
import { XpEventsRepository } from "../progress/xp-events.repository.js";
import { TeacherApplications } from "../teacher-applications/teacher-applications.service.js";
import { AdminAuditService, type AdminRequestContext } from "./admin-audit.service.js";
import { hmacAuditValue, maskEmail, vietnamDayString } from "./admin-crypto.js";
import type {
  AdjustAiEntitlementDto,
  AdminAiAccountsQueryDto,
  AdminAiFeedbackQueryDto,
  AdminClassesQueryDto,
  AdminLessonsQueryDto,
  AdminMediaOrphansQueryDto,
  AdminMutationDto,
  AdminOpsStatusQueryDto,
  AdminPaymentOrdersQueryDto,
  AdminPaymentsOverviewQueryDto,
  AdminPaymentTransactionsQueryDto,
  AdminPrincipalsQueryDto,
  AdminReviewTeacherAppDto,
  AdminSessionsQueryDto,
  AdminUsersQueryDto,
  ChangeUserRoleDto,
  GrantPromotionDto,
  ReconcilePaymentTransactionDto,
} from "./admin.dto.js";
import { AdminIntentsService } from "./admin-intents.service.js";
import { AdminConsoleSessionGuard } from "./admin.guards.js";
import { AdminIdentityResolver } from "./admin-identity.js";
import { AdminOutboxService } from "./admin-outbox.service.js";
import { Permission, permissionsForRoles, type AdminRole } from "./admin-permissions.js";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function adminUserStatus(status: unknown): string {
  return status === "active" || status === "suspended" || status === "deleted" ? status : "unknown";
}

@Injectable()
export class AdminOpsService implements OnModuleInit {
  private readonly db;
  private overviewCache: { expiresAt: number; data: Record<string, unknown> } | null = null;
  private customPiiLookup?: (userId: string) => Promise<{ email: string; emailVerified: boolean; fullName: string }>;
  private readonly identityResolver = new AdminIdentityResolver();

  protected resolveIdentities(profiles: Parameters<AdminIdentityResolver["resolve"]>[0]) {
    return this.identityResolver.resolve(profiles);
  }

  async notificationRecipientIdentities(ids: string[]) {
    const objectIds = ids.filter(id => /^[a-f0-9]{24}$/i.test(id)).map(id => new Types.ObjectId(id));
    if (!objectIds.length) return [];
    const users = await this.db.collection("users").find({ _id: { $in: objectIds } },
      { projection: { clerkUserId: 1, displayName: 1, status: 1 } }).toArray();
    const identities = await this.resolveIdentities(users.map(user => ({ clerkUserId: String(user.clerkUserId), displayName: user.displayName, status: user.status })));
    return users.map(user => ({ id: String(user._id), displayName: identities.get(String(user.clerkUserId))?.displayName ?? "" }));
  }

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel("AdminPrincipal") private readonly principalModel: Model<any>,
    @InjectModel("AdminConsoleSession") private readonly sessionModel: Model<any>,
    @InjectModel("SystemSetting") private readonly settingModel: Model<any>,
    private readonly auditService: AdminAuditService,
    private readonly intentsService: AdminIntentsService,
    private readonly outboxService: AdminOutboxService,
    private readonly teacherApps: TeacherApplications,
    private readonly xpEvents: XpEventsRepository,
    @Optional() private readonly openWorkReconciliation?: OpenWorkReconciliationService,
    @Optional() private readonly billingService?: BillingService,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() private readonly pdfCredits?: HybridStore,
  ) {
    this.db = connection.getClient().db(connection.name);
  }

  async isActiveAdmin(userId: string): Promise<boolean> {
    const doc = await this.principalModel.exists({ _id: userId, status: "active", "roles.0": { $exists: true } });
    return Boolean(doc);
  }

  onModuleInit() {
    this.intentsService.registerExecutor("grant_admin_role", (payload, ctx, _reason, session) =>
      this.executeGrantAdminRole(payload as { targetUserId: string; role: AdminRole }, ctx, session),
    );
    this.intentsService.registerExecutor("revoke_admin_role", (payload, ctx, _reason, session) =>
      this.executeRevokeAdminRole(
        payload as { targetUserId: string; role: AdminRole; expectedRevision: number },
        ctx,
        session,
      ),
    );
    this.intentsService.registerExecutor("revoke_admin", (payload, ctx, _reason, session) =>
      this.executeRevokeAdmin(payload as { targetUserId: string; expectedRevision: number }, ctx, session),
    );
    this.intentsService.registerExecutor("update_system_settings", (payload, ctx, _reason, session) =>
      this.executeUpdateSystemSettings(payload, ctx, session),
    );
  }

  setPiiLookupForTesting(fn?: (userId: string) => Promise<{ email: string; emailVerified: boolean; fullName: string }>) {
    this.customPiiLookup = fn;
  }

  invalidateOverviewCache() {
    this.overviewCache = null;
  }

  // ────────────────────────── PHASE 0: Session helpers ──────────────────────────

  async heartbeatSession(sid: string) {
    const now = new Date();
    const doc = await this.sessionModel
      .findOneAndUpdate({ sid, revokedAt: null }, { $set: { lastSeenAt: now } }, { returnDocument: "after" })
      .lean<any>();
    if (!doc) throw new NotFoundException();
    return { sid: doc.sid, lastSeenAt: doc.lastSeenAt, expiresAt: doc.expiresAt };
  }

  async logoutSession(sid: string) {
    const now = new Date();
    await this.sessionModel.updateOne({ sid, revokedAt: null }, { $set: { revokedAt: now } });
    return { revoked: true };
  }

  // ────────────────────────── PHASE 1: Users & Teacher Reviews ──────────────────────────

  private async assertCanMutateTargetUser(
    actorId: string,
    actorPerms: Set<Permission>,
    targetUserId: string,
    session?: ClientSession,
  ) {
    if (targetUserId === actorId) {
      throw new ForbiddenException({
        code: "ADMIN_SELF_TARGET_FORBIDDEN",
        message: "Cannot perform administrative mutations on your own account.",
      });
    }
    const targetPrincipal = await this.principalModel
      .findOne({ _id: targetUserId, status: "active" })
      .session(session ?? null)
      .lean<any>();
    if (targetPrincipal && !actorPerms.has(Permission.ADMINS_MANAGE)) {
      throw new ForbiddenException({
        code: "ADMIN_TARGET_PROTECTED",
        message: "Target is an active admin principal; admin.admins.manage is required.",
      });
    }
  }

  async listUsers(query: AdminUsersQueryDto) {
    const filter: Record<string, any> = {};
    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;
    if (query.query?.trim()) {
      const search = query.query.trim();
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ clerkUserId: rx }, { displayName: rx }];
      if (/^[a-f0-9]{24}$/i.test(search)) filter.$or.push({ _id: new Types.ObjectId(search) });
      if (!/^[a-f0-9]{24}$/i.test(search) && !/^user_[a-zA-Z0-9_]+$/.test(search)) {
        const [identityIds, applicationMatches] = await Promise.all([
          this.identityResolver.matchingIds(search),
          this.db.collection("teacher_applications").find({ $or: [
            { "profile.fullName": rx },
            ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(search) ? [{ "profile.email": new RegExp(`^${escapeRegex(search)}$`, "i") }] : []),
          ] }, { projection: { _id: 1 } }).limit(101).toArray(),
        ]);
        if (applicationMatches.length > 100) throw new BadRequestException({ code: "ADMIN_USER_SEARCH_TOO_BROAD", message: "Use a more specific name, full email or account ID." });
        filter.$or.push({ clerkUserId: { $in: [...identityIds, ...applicationMatches.map(row => String(row._id))] } });
      }
    }
    const usersCol = this.db.collection("users");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      usersCol.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      usersCol.countDocuments(filter),
    ]);

    const userIds = rows.map(r => String(r.clerkUserId));
    const appRows = userIds.length
      ? await this.db
          .collection("teacher_applications")
          .find({ _id: { $in: userIds as any } }, { projection: { "profile.email": 1, "profile.fullName": 1 } })
          .toArray()
      : [];
    const knownEmails = new Map<string, string>(appRows.map(a => [String(a._id), String(a.profile?.email ?? "")]));
    const knownNames = new Map<string, string>(appRows.map(a => [String(a._id), String(a.profile?.fullName ?? "")]));
    const identities = await this.resolveIdentities(rows.map(u => ({ clerkUserId: String(u.clerkUserId), status: u.status,
      displayName: String(u.displayName ?? "").trim() || knownNames.get(String(u.clerkUserId)),
      email: knownEmails.get(String(u.clerkUserId)) || u.email })));

    const items = rows.map(u => ({
      id: String(u._id),
      clerkUserId: String(u.clerkUserId),
      displayName: identities.get(String(u.clerkUserId))?.displayName ?? "",
      emailMasked: identities.get(String(u.clerkUserId))?.emailMasked ?? null,
      role: String(u.role),
      status: adminUserStatus(u.status),
      locale: String(u.locale ?? "vi"),
      revision: Number(u.revision ?? 1),
      createdAt: u.createdAt ?? null,
      updatedAt: u.updatedAt ?? null,
    }));
    return pageResult(items, total, query);
  }

  async getUserDetail(userId: string) {
    const user = await this.db.collection("users").findOne({ clerkUserId: userId });
    if (!user) throw new NotFoundException();

    const [totalXp, ownedClassesCount, memberClassesCount, appDoc, principal] = await Promise.all([
      this.xpEvents.getUserTotalXp(userId),
      this.db.collection("classes").countDocuments({ teacherId: userId }),
      this.db.collection("classmemberships").countDocuments({ userId, status: "approved" }),
      this.db.collection("teacher_applications").findOne({ _id: userId as any }, { projection: { status: 1, "profile.email": 1, "profile.fullName": 1 } }),
      this.principalModel.findById(userId).lean<any>(),
    ]);

    const identity = (await this.resolveIdentities([{ clerkUserId: userId, status: user.status,
      displayName: String(user.displayName ?? "").trim() || appDoc?.profile?.fullName,
      email: appDoc?.profile?.email || user.email }])).get(userId);
    return {
      clerkUserId: String(user.clerkUserId),
      displayName: identity?.displayName ?? "",
      emailMasked: identity?.emailMasked ?? null,
      role: String(user.role),
      status: adminUserStatus(user.status),
      locale: String(user.locale ?? "vi"),
      revision: Number(user.revision ?? 1),
      totalXp,
      ownedClassesCount,
      memberClassesCount,
      teacherApplicationStatus: appDoc?.status ?? "NOT_APPLIED",
      isAdminPrincipal: Boolean(principal && principal.status === "active"),
      createdAt: user.createdAt ?? null,
      updatedAt: user.updatedAt ?? null,
    };
  }

  async revealUserPii(userId: string, ctx: AdminRequestContext, dto: AdminMutationDto) {
    const user = await this.db.collection("users").findOne({ clerkUserId: userId });
    if (!user) throw new NotFoundException();

    const pii = this.customPiiLookup
      ? await this.customPiiLookup(userId)
      : await clerkAccount(userId).then(p => ({
          email: p.email,
          emailVerified: p.emailVerified,
          fullName: p.fullName,
        }));

    // Record audit event WITHOUT storing raw email in audit changes or receipt!
    await this.auditService.mutate({
      ctx,
      operation: "admin.users.pii.reveal",
      resourceId: userId,
      targetType: "user",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, reason: dto.reason },
      work: async () => ({
        result: { revealed: true, clerkUserId: userId },
        changes: { revealedFields: ["email", "fullName"] },
      }),
    });

    return {
      clerkUserId: userId,
      email: pii.email,
      emailVerified: pii.emailVerified,
      fullName: pii.fullName,
    };
  }

  async getUserBilling(userId: string) {
    if (!this.billingService) {
      throw new NotFoundException({ code: "BILLING_UNAVAILABLE", message: "Billing service unavailable." });
    }
    return this.billingService.adminGetUserBilling(userId);
  }

  async managePromotion(userId: string, ctx: AdminRequestContext, actorPerms: Set<Permission>, dto: AdminMutationDto | GrantPromotionDto, promotionId?: string) {
    const billing = this.billingService;
    if (!billing) throw new NotFoundException({ code: "BILLING_UNAVAILABLE" });
    const grant = "planId" in dto ? dto : undefined;
    const operation = promotionId ? "admin.users.promotion.revoke" : "admin.users.promotion.grant";
    try {
      const result = await this.auditService.mutate<{ id: string; planId: PaidPlanId; expiresAt?: Date | string; revokedAt?: Date }>({
        ctx, operation, resourceId: userId, targetType: "subscription",
        operationKey: dto.operationKey, reason: dto.reason,
        fingerprintPayload: { userId, promotionId: promotionId ?? null, ...dto },
        work: async session => {
          await this.assertCanMutateTargetUser(ctx.actorId, actorPerms, userId, session);
          if (promotionId) return billing.revokePromotionInSession(userId, promotionId, ctx.actorId, dto.reason, session);
          if (!grant) throw new BadRequestException();
          const activationKey = `grant:${createHash("sha256").update(JSON.stringify([ctx.actorId, userId, dto.operationKey])).digest("hex")}`;
          return billing.grantPromotionInSession({ ...grant, userId, actorId: ctx.actorId, activationKey }, session);
        },
      });
      const plan = PLAN_CATALOG[result.planId]?.name;
      if (this.notifications && plan) {
        const expiry = result.expiresAt && new Date(result.expiresAt);
        const date = expiry && Number.isFinite(+expiry) ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(expiry) : null;
        await this.notifications.emit({
          eventKey: `promotion.${promotionId ? "revoke" : "grant"}:${result.id}`, targetUserKey: userId,
          type: "PROMOTION", actionUrl: "/upgrade-plans",
          title: promotionId ? "Đã thu hồi ưu đãi" : "Bạn vừa nhận được ưu đãi Premium",
          message: promotionId ? `Ưu đãi ${plan} đã được thu hồi. Xem gói hiện tại của bạn trên KaZhen.` :
            `Gói ${plan} đã được kích hoạt${date ? ` đến ngày ${date}` : ""}. Xem quyền lợi của bạn trên KaZhen.`,
          titleEn: promotionId ? "Offer revoked" : "You received a Premium offer",
          messageEn: promotionId ? `Your ${plan} offer was revoked. View your current plan on KaZhen.` :
            `Your ${plan} offer is active${date ? ` until ${date} (Vietnam time)` : ""}. View your plan on KaZhen.`,
        });
      }
      return result;
    } catch (error) {
      if ((error as { code?: unknown })?.code === 11000) throw new ConflictException({ code: "ACTIVE_PROMOTION_EXISTS" });
      throw error;
    }
  }

  async setUserSuspension(
    userId: string,
    suspend: boolean,
    ctx: AdminRequestContext,
    actorPerms: Set<Permission>,
    dto: AdminMutationDto,
  ) {
    const operation = suspend ? "admin.users.suspend" : "admin.users.unsuspend";
    const result = await this.auditService.mutate({
      ctx,
      operation,
      resourceId: userId,
      targetType: "user",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, suspend, reason: dto.reason },
      work: async session => {
        await this.assertCanMutateTargetUser(ctx.actorId, actorPerms, userId, session);
        const usersCol = this.db.collection("users");
        const existing = await usersCol.findOne({ clerkUserId: userId }, { session });
        if (!existing) throw new NotFoundException();
        if (existing.status === "deleted") {
          throw new ConflictException({ code: "ADMIN_USER_DELETED", message: "Cannot modify a deleted user." });
        }

        const nextStatus = suspend ? "suspended" : "active";
        const nextRevision = Number(existing.revision ?? 1) + 1;
        const now = new Date();
        await usersCol.updateOne(
          { clerkUserId: userId },
          { $set: { status: nextStatus, revision: nextRevision, updatedAt: now } },
          { session },
        );

        if (suspend) {
          await this.sessionModel.updateMany(
            { adminId: userId, revokedAt: null },
            { $set: { revokedAt: now } },
            { session },
          );
          await this.outboxService.enqueueClerkSessionRevocation(userId, session);
        }

        this.invalidateOverviewCache();
        return {
          result: { clerkUserId: userId, status: nextStatus, revision: nextRevision },
          changes: { previousStatus: existing.status, status: nextStatus, revision: nextRevision },
        };
      },
    });

    if (suspend) void this.outboxService.drainIdentityOutbox().catch(() => undefined);
    await this.notifications?.emit({
      eventKey: `account.status:${userId}:${result.revision}`, targetUserKey: userId, type: "ACCOUNT", actionUrl: "/profile",
      title: suspend ? "Tài khoản đã bị tạm khóa" : "Tài khoản đã được khôi phục",
      message: suspend ? "Quyền truy cập KaZhen của bạn đã bị tạm khóa." : "Bạn có thể tiếp tục sử dụng KaZhen.",
      titleEn: suspend ? "Account suspended" : "Account restored",
      messageEn: suspend ? "Access to your KaZhen account was suspended." : "You can use KaZhen again.",
    });
    return result;
  }

  async revokeUserSessions(
    userId: string,
    ctx: AdminRequestContext,
    actorPerms: Set<Permission>,
    dto: AdminMutationDto,
  ) {
    const result = await this.auditService.mutate({
      ctx,
      operation: "admin.users.sessions.revoke",
      resourceId: userId,
      targetType: "user",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, reason: dto.reason },
      work: async session => {
        await this.assertCanMutateTargetUser(ctx.actorId, actorPerms, userId, session);
        const existing = await this.db.collection("users").findOne({ clerkUserId: userId }, { session });
        if (!existing) throw new NotFoundException();
        const now = new Date();
        await this.sessionModel.updateMany(
          { adminId: userId, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        );
        const outbox = await this.outboxService.enqueueClerkSessionRevocation(userId, session);
        return {
          result: { clerkUserId: userId, revocationQueued: true, outboxId: String(outbox._id) },
          changes: { revocationQueued: true },
        };
      },
    });
    void this.outboxService.drainIdentityOutbox().catch(() => undefined);
    return result;
  }

  async changeUserRole(
    userId: string,
    ctx: AdminRequestContext,
    actorPerms: Set<Permission>,
    dto: ChangeUserRoleDto,
  ) {
    return this.auditService.mutate({
      ctx,
      operation: "admin.users.role.change",
      resourceId: userId,
      targetType: "user",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, role: dto.role, expectedRevision: dto.expectedRevision, reason: dto.reason },
      work: async session => {
        await this.assertCanMutateTargetUser(ctx.actorId, actorPerms, userId, session);
        const usersCol = this.db.collection("users");
        const existing = await usersCol.findOne({ clerkUserId: userId }, { session });
        if (!existing) throw new NotFoundException();
        if (existing.status === "deleted") {
          throw new ConflictException({ code: "ADMIN_USER_DELETED", message: "Cannot assign role to deleted user." });
        }

        const currentRevision = Number(existing.revision ?? 1);
        if (currentRevision !== dto.expectedRevision) {
          throw new ConflictException({
            code: "REVISION_CONFLICT",
            message: "User revision changed concurrently.",
            currentRevision,
          });
        }

        const nextRevision = currentRevision + 1;
        const casFilter: Record<string, any> = {
          clerkUserId: userId,
          status: { $ne: "deleted" },
          $or: [
            { revision: dto.expectedRevision },
            ...(dto.expectedRevision === 1 ? [{ revision: { $exists: false } }] : []),
          ],
        };
        const updated = await usersCol.findOneAndUpdate(
          casFilter,
          { $set: { role: dto.role, revision: nextRevision, updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!updated) {
          const latest = await usersCol.findOne({ clerkUserId: userId }, { session });
          throw new ConflictException({
            code: "REVISION_CONFLICT",
            message: "User revision changed concurrently.",
            currentRevision: Number(latest?.revision ?? currentRevision),
          });
        }

        return {
          result: { clerkUserId: userId, role: dto.role, revision: nextRevision },
          changes: { previousRole: existing.role, role: dto.role, revision: nextRevision },
        };
      },
    });
  }

  async reviewTeacherApplication(userId: string, ctx: AdminRequestContext, dto: AdminReviewTeacherAppDto) {
    if (userId === ctx.actorId) {
      throw new ForbiddenException({
        code: "TEACHER_APPLICATION_ROLE_FORBIDDEN",
        message: "Cannot review your own teacher application.",
      });
    }
    const note = (dto.note?.trim() || dto.reason).slice(0, 1000);
    const result = await this.auditService.mutate({
      ctx,
      operation: "admin.teacher_applications.review",
      resourceId: userId,
      targetType: "teacher_application",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, revision: dto.revision, action: dto.action, note, reason: dto.reason },
      work: async session => {
        const res = await this.teacherApps.reviewInSession(
          ctx.actorId,
          userId,
          dto.revision,
          { action: dto.action, note },
          session,
        );
        return {
          result: res,
          changes: { action: dto.action, revision: dto.revision },
        };
      },
    });
    this.teacherApps.kickMailQueue();
    await this.teacherApps.notifyReview?.(userId, dto.revision, dto.action);
    return result;
  }

  // ────────────────────────── PHASE 2: Classes, Public Lessons, Media ──────────────────────────

  async listClasses(query: AdminClassesQueryDto) {
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.teacherId) filter.teacherId = query.teacherId;
    if (query.query?.trim()) {
      const rx = new RegExp(escapeRegex(query.query.trim()), "i");
      filter.$or = [{ name: rx }, { code: rx }];
    }

    const classesCol = this.db.collection("classes");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      classesCol.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      classesCol.countDocuments(filter),
    ]);

    const classIds = rows.map(r => String(r._id));
    const classObjectIds = rows.map(r => r._id);
    const teacherIds = [...new Set(rows.map(r => String(r.teacherId)))];

    const [teachers, memberCounts, lessonCounts, openCounts] = await Promise.all([
      teacherIds.length
        ? this.db
            .collection("users")
            .find({ clerkUserId: { $in: teacherIds } }, { projection: { clerkUserId: 1, displayName: 1, status: 1 } })
            .toArray()
        : [],
      classIds.length
        ? this.db
            .collection("classmemberships")
            .aggregate([
              { $match: { classId: { $in: classIds } } },
              { $group: { _id: { classId: "$classId", status: "$status" }, count: { $sum: 1 } } },
            ])
            .toArray()
        : [],
      classIds.length
        ? this.db
            .collection("lessons")
            .aggregate([
              { $match: { classId: { $in: classIds } } },
              { $group: { _id: "$classId", count: { $sum: 1 } } },
            ])
            .toArray()
        : [],
      classObjectIds.length
        ? this.db
            .collection("openActivities")
            .aggregate([
              { $match: { classId: { $in: classObjectIds } } },
              { $group: { _id: "$classId", count: { $sum: 1 } } },
            ])
            .toArray()
        : [],
    ]);

    const teacherMap = await this.resolveIdentities(teachers.map(t => ({ clerkUserId: String(t.clerkUserId), displayName: t.displayName, status: t.status })));
    const memberMap = new Map<string, Record<string, number>>();
    for (const m of memberCounts) {
      const cid = String(m._id.classId);
      const cur = memberMap.get(cid) ?? { approved: 0, pending: 0, rejected: 0, revoked: 0, left: 0 };
      cur[String(m._id.status)] = m.count;
      memberMap.set(cid, cur);
    }
    const lessonMap = new Map(lessonCounts.map(l => [String(l._id), Number(l.count)]));
    const openMap = new Map(openCounts.map(o => [String(o._id), Number(o.count)]));

    // STRICT WHITELIST: metadata & counts ONLY — never submissions, rubrics, or chats.
    const items = rows.map(c => {
      const id = String(c._id);
      return {
        id,
        name: String(c.name),
        code: String(c.code),
        status: String(c.status),
        teacherId: String(c.teacherId),
        teacherDisplayName: teacherMap.get(String(c.teacherId))?.displayName ?? "",
        memberCounts: memberMap.get(id) ?? { approved: 0, pending: 0, rejected: 0, revoked: 0, left: 0 },
        lessonCount: lessonMap.get(id) ?? 0,
        openActivityCount: openMap.get(id) ?? 0,
        createdAt: c.createdAt ?? null,
        updatedAt: c.updatedAt ?? null,
      };
    });
    return pageResult(items, total, query);
  }

  async getClassDetail(classId: string) {
    if (!Types.ObjectId.isValid(classId)) throw new NotFoundException();
    const oid = new Types.ObjectId(classId);
    const cls = await this.db.collection("classes").findOne({ _id: oid });
    if (!cls) throw new NotFoundException();

    const [teacher, memberAgg, lessonCount, challengeCount, openActivityCount] = await Promise.all([
      this.db.collection("users").findOne({ clerkUserId: cls.teacherId }, { projection: { displayName: 1, status: 1 } }),
      this.db
        .collection("classmemberships")
        .aggregate([
          { $match: { classId } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ])
        .toArray(),
      this.db.collection("lessons").countDocuments({ classId }),
      this.db.collection("weeklychallenges").countDocuments({ classId }),
      this.db.collection("openActivities").countDocuments({ classId: oid }),
    ]);

    const memberCounts: Record<string, number> = { approved: 0, pending: 0, rejected: 0, revoked: 0, left: 0 };
    for (const row of memberAgg) memberCounts[String(row._id)] = Number(row.count);
    const identity = (await this.resolveIdentities([{ clerkUserId: String(cls.teacherId), displayName: teacher?.displayName, status: teacher?.status }])).get(String(cls.teacherId));

    return {
      id: classId,
      name: String(cls.name),
      code: String(cls.code),
      status: String(cls.status),
      teacherId: String(cls.teacherId),
      teacherDisplayName: identity?.displayName ?? "",
      memberCounts,
      activitiesCount: {
        lessons: lessonCount,
        weeklyChallenges: challengeCount,
        openActivities: openActivityCount,
      },
      createdAt: cls.createdAt ?? null,
      updatedAt: cls.updatedAt ?? null,
    };
  }

  async setClassArchiveState(classId: string, archive: boolean, ctx: AdminRequestContext, dto: AdminMutationDto) {
    if (!Types.ObjectId.isValid(classId)) throw new NotFoundException();
    const oid = new Types.ObjectId(classId);
    const nextStatus = archive ? "archived" : "active";
    return this.auditService.mutate({
      ctx,
      operation: archive ? "admin.classes.archive" : "admin.classes.restore",
      resourceId: classId,
      targetType: "class",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { classId, archive, reason: dto.reason },
      work: async session => {
        const classesCol = this.db.collection("classes");
        const existing = await classesCol.findOne({ _id: oid }, { session });
        if (!existing) throw new NotFoundException();
        await classesCol.updateOne(
          { _id: oid },
          { $set: { status: nextStatus, updatedAt: new Date() } },
          { session },
        );
        this.invalidateOverviewCache();
        return {
          result: { id: classId, status: nextStatus },
          changes: { previousStatus: existing.status, status: nextStatus },
        };
      },
    });
  }

  async listPublicLessons(query: AdminLessonsQueryDto) {
    // Only public lessons may be browsed/moderated by admin (no private class content access).
    const filter: Record<string, any> = { scope: "public" };
    if (query.status) filter.status = query.status;
    if (query.query?.trim()) {
      const rx = new RegExp(escapeRegex(query.query.trim()), "i");
      filter.$or = [{ title: rx }, { slug: rx }];
    }
    const lessonsCol = this.db.collection("lessons");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      lessonsCol.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      lessonsCol.countDocuments(filter),
    ]);
    const items = rows.map(l => ({
      id: String(l._id),
      title: String(l.title),
      slug: String(l.slug),
      description: String(l.description ?? ""),
      teacherId: String(l.teacherId),
      scope: "public" as const,
      status: String(l.status),
      currentVersion: Number(l.currentVersion ?? 1),
      publishedVersion: l.publishedVersion ?? null,
      createdAt: l.createdAt ?? null,
      updatedAt: l.updatedAt ?? null,
    }));
    return pageResult(items, total, query);
  }

  async unpublishPublicLesson(lessonId: string, ctx: AdminRequestContext, dto: AdminMutationDto) {
    if (!Types.ObjectId.isValid(lessonId)) throw new NotFoundException();
    const oid = new Types.ObjectId(lessonId);
    return this.auditService.mutate({
      ctx,
      operation: "admin.lessons.unpublish",
      resourceId: lessonId,
      targetType: "lesson",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { lessonId, reason: dto.reason },
      work: async session => {
        const lessonsCol = this.db.collection("lessons");
        const versionsCol = this.db.collection("lessonversions");
        const lesson = await lessonsCol.findOne({ _id: oid }, { session });
        if (!lesson || lesson.scope !== "public") throw new NotFoundException();

        const now = new Date();
        // Unpublish to archived without deleting any version (preserving BR-05 version immutability).
        await lessonsCol.updateOne({ _id: oid }, { $set: { status: "archived", updatedAt: now } }, { session });
        await versionsCol.updateMany(
          { lessonId: { $in: [oid, lessonId] }, status: "published" },
          { $set: { status: "archived", updatedAt: now } },
          { session },
        );
        return {
          result: { id: lessonId, scope: "public", status: "archived", versionsPreserved: true },
          changes: { previousStatus: lesson.status, status: "archived", publishedVersion: lesson.publishedVersion },
        };
      },
    });
  }

  async getMediaStats() {
    const cutoff24h = new Date(Date.now() - 24 * 3600_000);
    const [lessonMediaAgg, submissionMediaAgg, orphanCount, backupHoldCount, reservedIntentsAgg] = await Promise.all([
      this.db
        .collection("mediaassets")
        .aggregate([{ $group: { _id: "$status", count: { $sum: 1 }, totalBytes: { $sum: "$bytes" } } }])
        .toArray(),
      this.db
        .collection("openSubmissionAssets")
        .aggregate([
          { $group: { _id: "$status", count: { $sum: 1 }, totalBytes: { $sum: { $ifNull: ["$metadata.bytes", 0] } } } },
        ])
        .toArray(),
      this.db.collection("openSubmissionAssets").countDocuments({
        status: { $in: ["ready", "pending", "failed"] },
        refs: { $size: 0 },
        backupHolds: { $size: 0 },
        orphanedAt: { $lte: cutoff24h },
        deletionFence: null,
      }),
      this.db.collection("openSubmissionAssets").countDocuments({
        "backupHolds.0": { $exists: true },
      }),
      this.db
        .collection("openMediaIntents")
        .aggregate([
          { $match: { status: "reserved" } },
          { $group: { _id: null, count: { $sum: 1 }, reservedBytes: { $sum: "$reservedBytes" } } },
        ])
        .toArray(),
    ]);

    return {
      lessonAudio: lessonMediaAgg.map(r => ({
        status: String(r._id),
        count: Number(r.count),
        totalBytes: Number(r.totalBytes ?? 0),
      })),
      submissionMedia: submissionMediaAgg.map(r => ({
        status: String(r._id),
        count: Number(r.count),
        totalBytes: Number(r.totalBytes ?? 0),
      })),
      eligibleOrphansCount: orphanCount,
      backupHoldsCount: backupHoldCount,
      reservedIntents: {
        count: Number(reservedIntentsAgg[0]?.count ?? 0),
        reservedBytes: Number(reservedIntentsAgg[0]?.reservedBytes ?? 0),
      },
    };
  }

  async listMediaOrphans(query: AdminMediaOrphansQueryDto) {
    const graceMs = (query.graceHours ?? 24) * 3600_000;
    const cutoff = new Date(Date.now() - graceMs);
    const filter = {
      status: { $in: ["ready", "pending", "failed"] },
      refs: { $size: 0 },
      orphanedAt: { $ne: null, $lte: cutoff },
    };
    const col = this.db.collection("openSubmissionAssets");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      col.find(filter).sort({ orphanedAt: 1, _id: 1 }).skip(skip).limit(limit).toArray(),
      col.countDocuments(filter),
    ]);

    // STRICT WHITELIST: NO Cloudinary URLs, NO publicIds, NO owner PII!
    const items = rows.map(r => ({
      id: String(r._id),
      status: String(r.status),
      kind: String(r.metadata?.kind ?? "unknown"),
      format: String(r.metadata?.format ?? ""),
      bytes: Number(r.metadata?.bytes ?? 0),
      orphanedAt: r.orphanedAt ?? null,
      backupHoldsCount: Array.isArray(r.backupHolds) ? r.backupHolds.length : 0,
      hasDeletionFence: Boolean(r.deletionFence),
      eligibleForCleanup:
        (!Array.isArray(r.backupHolds) || r.backupHolds.length === 0) && !r.deletionFence,
    }));
    return pageResult(items, total, query);
  }

  async runMediaCleanupWithIntent(
    intentId: string,
    payloadHash: string,
    ctx: AdminRequestContext,
    granted: Set<Permission>,
    reason: string,
  ) {
    // Step 1: Atomically claim single-use L3 intent in DB (no external HTTP in transaction).
    const claimed = await this.intentsService.claimSingleUseIntent(
      intentId,
      ctx,
      granted,
      payloadHash,
      "media_cleanup",
    );
    const { batchSize = 50, graceHours = 24, dryRun = false } = claimed.payload as {
      batchSize?: number;
      graceHours?: number;
      dryRun?: boolean;
    };

    // Step 2: Execute orphan reconciliation OUTSIDE transaction (respects backupHolds & deletionFence CAS).
    const summary = this.openWorkReconciliation
      ? await this.openWorkReconciliation.reconcileOrphans({
          batchSize,
          gracePeriodMs: Math.max(24, graceHours) * 3600_000,
          dryRun,
        })
      : { scanned: 0, deletedCount: 0, failedCount: 0, bytesReclaimed: 0 };

    // Step 3: Record hash-chained audit event of actual outcome.
    await this.auditService.mutate({
      ctx,
      operation: "admin.media.cleanup",
      resourceId: intentId,
      targetType: "media_cleanup",
      operationKey: `intent_${intentId}`,
      reason,
      fingerprintPayload: { intentId, payloadHash },
      work: async () => ({
        result: { intentId, dryRun, ...summary },
        changes: { dryRun, ...summary },
      }),
    });

    return { intentId, dryRun, ...summary };
  }

  // ────────────────────────── PHASE 3: AI Tutor, Ops, Overview ──────────────────────────

  async listAiAccounts(query: AdminAiAccountsQueryDto) {
    const filter: Record<string, any> = {};
    if (query.query?.trim()) {
      filter._id = new RegExp(escapeRegex(query.query.trim()), "i");
    }
    if (query.plan) {
      filter.plan = query.plan === "free" ? { $exists: false } : query.plan;
    }

    const col = this.db.collection<any>("ai_chat_accounts");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      col.find(filter).sort({ _id: 1 }).skip(skip).limit(limit).toArray(),
      col.countDocuments(filter),
    ]);

    const users = await this.db.collection("users").find({ clerkUserId: { $in: rows.map(row => row._id) } },
      { projection: { clerkUserId: 1, status: 1, displayName: 1, role: 1 } }).toArray();
    const profiles = new Map(users.map(user => [user.clerkUserId, user]));
    const identities = await this.resolveIdentities(users.map(user => ({ clerkUserId: String(user.clerkUserId), displayName: user.displayName, status: user.status })));
    const teacherRows = rows.filter(row => profiles.get(row._id)?.role === "teacher");
    const pdf = teacherRows.length ? await this.pdfCredits?.balances(teacherRows) : undefined;
    const items = rows.map(acc => {
      const entitlement = chatEntitlement(acc);
      const profile = profiles.get(acc._id);
      return {
        userId: String(acc._id),
        status: profile?.status ?? null,
        role: profile?.role ?? null,
        displayName: identities.get(String(acc._id))?.displayName ?? null,
        credits: entitlement.credits,
        pdf: pdf?.get(acc._id) ?? null,
        plan: entitlement.plan,
        paid: entitlement.paid,
        remaining: entitlement.remaining,
        trial: Number(acc.trial ?? 0),
        trialUsed: Number(acc.trialUsed ?? 0),
        paidPeriod: acc.paidPeriod ?? null,
        paidUsed: Number(acc.paidUsed ?? 0),
        bonusCredits: Number(acc.bonusCredits ?? 0),
        adjustmentsCount: Array.isArray(acc.adjustments) ? acc.adjustments.length : 0,
      };
    });
    return pageResult(items, total, query);
  }

  async getAiAccount(userId: string) {
    const acc = await this.db.collection<any>("ai_chat_accounts").findOne({ _id: userId });
    const profile = await this.db.collection("users").findOne({ clerkUserId: userId }, { projection: { role: 1, status: 1, displayName: 1 } });
    const entitlement = chatEntitlement(acc);
    const identity = (await this.resolveIdentities([{ clerkUserId: userId, displayName: profile?.displayName, status: profile?.status }])).get(userId);
    return {
      userId,
      exists: Boolean(acc),
      profile: profile ? { role: profile.role, status: adminUserStatus(profile.status), displayName: identity?.displayName ?? "" } : null,
      pdf: profile?.role === "teacher" && this.pdfCredits ? await this.pdfCredits.balance(userId) : null,
      entitlement,
      trial: Number(acc?.trial ?? 0),
      trialUsed: Number(acc?.trialUsed ?? 0),
      paidPeriod: acc?.paidPeriod ?? null,
      paidUsed: Number(acc?.paidUsed ?? 0),
      bonusCredits: Number(acc?.bonusCredits ?? 0),
      adjustments: (acc?.adjustments ?? []).map((entry: any) => ({
        id: entry.id,
        at: entry.at,
        actorId: entry.actorId,
        delta: entry.delta ?? 0,
        previousPlan: entry.previousPlan ?? null,
        plan: entry.plan ?? null,
        planUntil: entry.planUntil ?? null,
        reason: entry.reason,
        before: entry.before ?? null,
        after: entry.after ?? null,
      })),
    };
  }

  async adjustAiEntitlement(userId: string, ctx: AdminRequestContext, dto: AdjustAiEntitlementDto) {
    if (!dto.reason.trim() || !dto.delta) throw new BadRequestException({ code: "AI_CREDIT_ADJUSTMENT_INVALID" });
    return this.auditService.mutate({
      ctx,
      operation: "admin.ai.entitlement_adjustment",
      resourceId: userId,
      targetType: "ai_chat_account",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: {
        userId,
        delta: dto.delta ?? null,
        // Keep the existing fingerprint for retries of credit-only adjustments.
        plan: null,
        planDays: null,
        reason: dto.reason,
      },
      work: async session => {
        const col = this.db.collection<any>("ai_chat_accounts");
        const existing = await col.findOne({ _id: userId }, { session });
        const now = new Date();
        const before = Number(existing?.bonusCredits ?? 0);
        const after = before + dto.delta;
        if (dto.delta < 0) {
          // A legacy reservation without a bucket may still settle against bonus.
          const reserved = existing?.active && await this.db.collection("ai_chat_requests").findOne({
            _id: existing.active, userId, leaseUntil: { $gt: now }, reservation: { $exists: true },
            $or: [{ reservationBucket: "bonus" }, { reservationBucket: { $exists: false } }],
          }, { session, projection: { _id: 1 } });
          if (after < (reserved ? 1 : 0)) throw new ConflictException({ code: "AI_CREDIT_ADJUSTMENT_INSUFFICIENT" });
        }
        const ledgerEntry = {
          id: randomUUID(),
          at: now,
          actorId: ctx.actorId,
          delta: dto.delta ?? 0,
          previousPlan: existing?.plan ?? "free",
          plan: null,
          planUntil: null,
          reason: dto.reason,
          operationKey: dto.operationKey,
          before,
          after,
        };

        const updateDoc: Record<string, any> = {
          $push: { adjustments: ledgerEntry },
        };
        if (dto.delta !== undefined && dto.delta !== 0) {
          updateDoc.$inc = { bonusCredits: dto.delta };
        }

        await col.updateOne({ _id: userId }, updateDoc, { upsert: true, session });
        const updated = await col.findOne({ _id: userId }, { session });
        const entitlement = chatEntitlement(updated, now);

        return {
          result: {
            userId,
            adjustmentId: ledgerEntry.id,
            bonusCredits: Number(updated?.bonusCredits ?? 0),
            entitlement,
          },
          changes: {
            adjustmentId: ledgerEntry.id,
            delta: dto.delta ?? 0,
            before,
            after,
            availableBefore: chatEntitlement(existing, now).credits.available,
            availableAfter: entitlement.credits.available,
            previousPlan: existing?.plan ?? "free",
            plan: null,
          },
        };
      },
    });
  }

  async getAiHealth() {
    const base = process.env.AI_SERVICE_BASE_URL?.trim();
    if (!base) {
      return { configured: false, status: "unconfigured" as const, models: [], latencyMs: null };
    }
    const start = Date.now();
    try {
      const service = new URL(`${base.replace(/\/+$/u, "")}/`);
      const res = await fetch(new URL("models", service), {
        signal: AbortSignal.timeout(2_500),
        redirect: "error",
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        void res.body?.cancel().catch(() => undefined);
        return { configured: true, status: "degraded" as const, models: [], latencyMs };
      }
      const json = (await res.json()) as { data?: { id?: string }[] };
      const models = Array.isArray(json?.data)
        ? json.data.map(m => String(m?.id ?? "")).filter(Boolean)
        : [];
      return {
        configured: true,
        status: models.length > 0 ? ("healthy" as const) : ("degraded" as const),
        models,
        latencyMs,
      };
    } catch {
      return { configured: true, status: "unreachable" as const, models: [], latencyMs: Date.now() - start };
    }
  }

  async listAiFeedback(query: AdminAiFeedbackQueryDto) {
    const filter: Record<string, any> = {
      hidden: { $ne: true },
      "feedback.createdAt": { $exists: true },
    };
    if (query.reason) filter["feedback.reason"] = query.reason;

    const col = this.db.collection<any>("ai_chat_requests");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      col
        .find(filter, {
          projection: {
            requestId: 1,
            userId: 1,
            state: 1,
            feedback: 1,
            "reply.code": 1,
            "reply.topic": 1,
            "reply.generated": 1,
          },
        })
        .sort({ "feedback.createdAt": -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      col.countDocuments(filter),
    ]);

    // STRICT WHITELIST: feedback metadata & reason ONLY — never chat prompt/reply text or raw PII!
    const items = rows.map(r => ({
      requestId: String(r.requestId),
      userRefHmac: hmacAuditValue(String(r.userId ?? "")).slice(0, 16),
      reason: String(r.feedback?.reason ?? ""),
      feedbackAt: r.feedback?.createdAt ?? null,
      state: String(r.state ?? ""),
      generated: Boolean(r.reply?.generated),
      topic: r.reply?.topic ?? null,
      replyCode: r.reply?.code ?? null,
    }));
    return pageResult(items, total, query);
  }

  async listWebhookReceipts(query: AdminOpsStatusQueryDto) {
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    const col = this.db.collection("webhookreceipts");
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      col.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray(),
      col.countDocuments(filter),
    ]);
    const items = rows.map(r => ({
      id: String(r._id),
      provider: r.provider ?? null,
      eventId: r.eventId ?? null,
      status: String(r.status),
      createdAt: r.createdAt ?? null,
      updatedAt: r.updatedAt ?? null,
    }));
    return pageResult(items, total, query);
  }

  // ────────────────────────── PAYMENTS & RECONCILIATION ──────────────────────────

  async getPaymentsOverview(query: AdminPaymentsOverviewQueryDto) {
    if (!this.billingService) {
      throw new NotFoundException({ code: "BILLING_UNAVAILABLE", message: "Billing service unavailable." });
    }
    return this.billingService.adminGetPaymentsOverview(query.environment);
  }

  async listPaymentOrders(query: AdminPaymentOrdersQueryDto) {
    if (!this.billingService) {
      throw new NotFoundException({ code: "BILLING_UNAVAILABLE", message: "Billing service unavailable." });
    }
    const result = await this.billingService.adminListPaymentOrders(query);
    const identities = await this.resolveIdentities(result.data.map(row => ({ clerkUserId: row.userId, displayName: row.userDisplayName })));
    return new PageResult(result.data.map(row => ({ ...row, userDisplayName: identities.get(row.userId)?.displayName ?? row.userDisplayName })), result.meta);
  }

  async listPaymentTransactions(query: AdminPaymentTransactionsQueryDto) {
    if (!this.billingService) {
      throw new NotFoundException({ code: "BILLING_UNAVAILABLE", message: "Billing service unavailable." });
    }
    return this.billingService.adminListPaymentTransactions(query);
  }

  async reconcilePaymentTransaction(
    transactionId: string,
    ctx: AdminRequestContext,
    dto: ReconcilePaymentTransactionDto,
  ) {
    if (!this.billingService) {
      throw new NotFoundException({ code: "BILLING_UNAVAILABLE", message: "Billing service unavailable." });
    }
    const billing = this.billingService;
    const result = await this.auditService.mutate({
      ctx,
      operation: "admin.payments.reconcile",
      resourceId: transactionId,
      targetType: "payment_transaction",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: {
        transactionId,
        action: dto.action,
        paymentOrderId: dto.paymentOrderId ?? null,
        reason: dto.reason,
      },
      work: async session => {
        const res = await billing.adminReconcileTransactionInSession({
          transactionId,
          paymentOrderId: dto.paymentOrderId,
          action: dto.action,
          actorId: ctx.actorId,
          reason: dto.reason,
          session,
        });
        this.invalidateOverviewCache();
        return res;
      },
    });
    if (result.activated === true && typeof result.paymentOrderId === "string") await billing.notifyPayment?.(result.paymentOrderId);
    return result;
  }

  async getOverview() {
    const now = Date.now();
    if (this.overviewCache && this.overviewCache.expiresAt > now) {
      return this.overviewCache.data;
    }

    const sevenDaysAgoDay = vietnamDayString(new Date(now - 6 * 86_400_000));
    const [
      usersByStatus,
      activeUsers7dAgg,
      classesByStatus,
      practiceCount,
      challengeSubCount,
      openSubCount,
      aiActiveCount,
      teacherMailFailed,
      adminMailFailed,
      webhookFailed,
      auditExpiring30d,
    ] = await Promise.all([
      this.db
        .collection("users")
        .aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
        .toArray(),
      this.db
        .collection("dailyActivities")
        .aggregate([
          { $match: { localDate: { $gte: sevenDaysAgoDay } } },
          { $group: { _id: "$userId" } },
          { $count: "active7d" },
        ])
        .toArray(),
      this.db
        .collection("classes")
        .aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
        .toArray(),
      this.db.collection("practiceattempts").countDocuments({ status: "completed" }),
      this.db.collection("challengeattempts").countDocuments({ status: "submitted" }),
      this.db.collection("openSubmissions").countDocuments({}),
      this.db.collection("ai_chat_requests").countDocuments({
        state: { $in: ["VALIDATING", "QUEUED", "THINKING"] },
        leaseUntil: { $gt: new Date(now) },
      }),
      this.db.collection("teacher_application_mail").countDocuments({ status: "failed" }),
      this.db.collection("admin_mail_outbox").countDocuments({ status: "failed" }),
      this.db.collection("webhookreceipts").countDocuments({ status: "failed" }),
      this.auditService.countExpiringWithinDays(30, new Date(now)),
    ]);

    const userStatusMap: Record<string, number> = { active: 0, suspended: 0, deleted: 0, unknown: 0 };
    let totalUsers = 0;
    for (const u of usersByStatus) {
      const c = Number(u.count);
      userStatusMap[adminUserStatus(u._id)] += c;
      totalUsers += c;
    }

    const classStatusMap: Record<string, number> = { active: 0, archived: 0 };
    let totalClasses = 0;
    for (const c of classesByStatus) {
      const n = Number(c.count);
      classStatusMap[String(c._id)] = n;
      totalClasses += n;
    }

    const data = {
      generatedAt: new Date(now).toISOString(),
      users: {
        total: totalUsers,
        active: userStatusMap.active ?? 0,
        suspended: userStatusMap.suspended ?? 0,
        deleted: userStatusMap.deleted,
        unknown: userStatusMap.unknown,
        active7d: Number(activeUsers7dAgg[0]?.active7d ?? 0),
      },
      classes: {
        total: totalClasses,
        active: classStatusMap.active ?? 0,
        archived: classStatusMap.archived ?? 0,
      },
      submissions: {
        practiceCompleted: practiceCount,
        challengeSubmitted: challengeSubCount,
        openSubmissions: openSubCount,
      },
      aiQueue: {
        inFlightRequests: aiActiveCount,
      },
      ops: {
        mailOutboxFailed: teacherMailFailed + adminMailFailed,
        webhookFailed,
      },
      audit: {
        expiringWithin30Days: auditExpiring30d,
      },
      backupStatus: "Chưa kiểm chứng",
    };

    this.overviewCache = { expiresAt: now + 60_000, data };
    return data;
  }

  // ────────────────────────── PHASE 4: Admins, Sessions, System Settings ──────────────────────────

  async listAdmins(query: AdminPrincipalsQueryDto) {
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.role) filter.roles = query.role;
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      this.principalModel.find(filter).sort({ createdAt: -1, _id: 1 }).skip(skip).limit(limit).lean<any[]>(),
      this.principalModel.countDocuments(filter),
    ]);
    const identities = await this.resolveIdentities(rows.map(p => ({ clerkUserId: String(p._id) })));
    const items = rows.map(p => ({
      adminId: String(p._id),
      displayName: identities.get(String(p._id))?.displayName ?? "",
      roles: p.roles ?? [],
      permissions: [...permissionsForRoles(p.roles ?? [])],
      status: p.status,
      grantedBy: p.grantedBy,
      revokedBy: p.revokedBy ?? null,
      revision: p.revision,
      createdAt: p.createdAt ?? null,
      updatedAt: p.updatedAt ?? null,
    }));
    return pageResult(items, total, query);
  }

  async getAdmin(adminId: string) {
    const p = await this.principalModel.findById(adminId).lean<any>();
    if (!p) throw new NotFoundException();
    return {
      adminId: String(p._id),
      roles: p.roles ?? [],
      permissions: [...permissionsForRoles(p.roles ?? [])],
      status: p.status,
      grantedBy: p.grantedBy,
      revokedBy: p.revokedBy ?? null,
      revision: p.revision,
      createdAt: p.createdAt ?? null,
      updatedAt: p.updatedAt ?? null,
    };
  }

  private async assertNotLastSuperAdmin(targetUserId: string, session: ClientSession) {
    const otherSupers = await this.principalModel
      .countDocuments({
        _id: { $ne: targetUserId },
        status: "active",
        roles: "super_admin",
      })
      .session(session);
    if (otherSupers === 0) {
      throw new ConflictException({
        code: "ADMIN_LAST_SUPER_ADMIN",
        message: "Cannot remove or revoke the last active super_admin.",
      });
    }
  }

  private async executeGrantAdminRole(
    payload: { targetUserId: string; role: AdminRole },
    ctx: AdminRequestContext,
    session: ClientSession,
  ) {
    if (payload.targetUserId === ctx.actorId) {
      throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot grant role to yourself." });
    }
    const existing = await this.principalModel.findById(payload.targetUserId).session(session);
    if (existing) {
      const roles = Array.from(new Set([...(existing.status === "active" ? existing.roles : []), payload.role]));
      existing.roles = roles;
      existing.status = "active";
      existing.grantedBy = ctx.actorId;
      existing.revokedBy = null;
      existing.revision += 1;
      await existing.save({ session });
      return {
        result: { adminId: payload.targetUserId, roles, status: "active", revision: existing.revision },
        targetType: "admin_principal",
        targetId: payload.targetUserId,
        changes: { grantedRole: payload.role, roles, revision: existing.revision },
      };
    }

    const created = await this.principalModel.create(
      [
        {
          _id: payload.targetUserId,
          roles: [payload.role],
          status: "active",
          grantedBy: ctx.actorId,
          revokedBy: null,
          revision: 1,
        },
      ],
      { session },
    );
    return {
      result: { adminId: payload.targetUserId, roles: [payload.role], status: "active", revision: created[0].revision },
      targetType: "admin_principal",
      targetId: payload.targetUserId,
      changes: { grantedRole: payload.role, roles: [payload.role], revision: 1 },
    };
  }

  private async executeRevokeAdminRole(
    payload: { targetUserId: string; role: AdminRole; expectedRevision: number },
    ctx: AdminRequestContext,
    session: ClientSession,
  ) {
    if (payload.targetUserId === ctx.actorId) {
      throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot modify your own roles." });
    }
    const existing = await this.principalModel.findById(payload.targetUserId).session(session);
    if (!existing) throw new NotFoundException();
    if (existing.revision !== payload.expectedRevision) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: "Admin principal revision changed concurrently.",
        currentRevision: existing.revision,
      });
    }
    if (payload.role === "super_admin" && existing.status === "active" && existing.roles.includes("super_admin")) {
      await this.assertNotLastSuperAdmin(payload.targetUserId, session);
    }

    const nextRoles = (existing.roles ?? []).filter((r: string) => r !== payload.role);
    existing.roles = nextRoles;
    existing.revision += 1;
    if (nextRoles.length === 0) {
      existing.status = "revoked";
      existing.revokedBy = ctx.actorId;
      await this.sessionModel.updateMany(
        { adminId: payload.targetUserId, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { session },
      );
    }
    await existing.save({ session });

    return {
      result: {
        adminId: payload.targetUserId,
        roles: nextRoles,
        status: existing.status,
        revision: existing.revision,
      },
      targetType: "admin_principal",
      targetId: payload.targetUserId,
      changes: { revokedRole: payload.role, roles: nextRoles, status: existing.status, revision: existing.revision },
    };
  }

  private async executeRevokeAdmin(
    payload: { targetUserId: string; expectedRevision: number },
    ctx: AdminRequestContext,
    session: ClientSession,
  ) {
    if (payload.targetUserId === ctx.actorId) {
      throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot revoke yourself." });
    }
    const existing = await this.principalModel.findById(payload.targetUserId).session(session);
    if (!existing) throw new NotFoundException();
    if (existing.revision !== payload.expectedRevision) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: "Admin principal revision changed concurrently.",
        currentRevision: existing.revision,
      });
    }
    if (existing.status === "active" && existing.roles.includes("super_admin")) {
      await this.assertNotLastSuperAdmin(payload.targetUserId, session);
    }

    const previousRoles = [...(existing.roles ?? [])];
    existing.roles = [];
    existing.status = "revoked";
    existing.revokedBy = ctx.actorId;
    existing.revision += 1;
    await existing.save({ session });

    await this.sessionModel.updateMany(
      { adminId: payload.targetUserId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { session },
    );

    return {
      result: { adminId: payload.targetUserId, roles: [], status: "revoked", revision: existing.revision },
      targetType: "admin_principal",
      targetId: payload.targetUserId,
      changes: { previousRoles, status: "revoked", revision: existing.revision },
    };
  }

  async listConsoleSessions(query: AdminSessionsQueryDto) {
    const now = new Date();
    const filter: Record<string, any> = {};
    if (query.adminId) filter.adminId = query.adminId;
    if (query.activeOnly !== false) {
      filter.revokedAt = null;
      filter.expiresAt = { $gt: now };
      filter.lastSeenAt = { $gte: new Date(now.getTime() - AdminConsoleSessionGuard.idleTimeoutMs()) };
    }
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      this.sessionModel.find(filter).sort({ lastSeenAt: -1 }).skip(skip).limit(limit).lean<any[]>(),
      this.sessionModel.countDocuments(filter),
    ]);
    const identities = await this.resolveIdentities(rows.map(s => ({ clerkUserId: String(s.adminId) })));
    const items = rows.map(s => ({
      sid: s.sid,
      adminId: s.adminId,
      displayName: identities.get(String(s.adminId))?.displayName ?? "",
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt ?? null,
    }));
    return pageResult(items, total, query);
  }

  async revokeConsoleSession(sid: string, ctx: AdminRequestContext, dto: AdminMutationDto) {
    return this.auditService.mutate({
      ctx,
      operation: "admin.sessions.revoke",
      resourceId: sid,
      targetType: "admin_console_session",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { sid, reason: dto.reason },
      work: async session => {
        const doc = await this.sessionModel.findOne({ sid }).session(session);
        if (!doc) throw new NotFoundException();
        const now = new Date();
        doc.revokedAt = doc.revokedAt ?? now;
        await doc.save({ session });
        return {
          result: { sid, adminId: doc.adminId, revokedAt: doc.revokedAt },
          changes: { adminId: doc.adminId, revoked: true },
        };
      },
    });
  }

  async getSystemSettings() {
    const doc = await this.settingModel.findById("global").lean<any>();
    return {
      maintenanceMode: Boolean(doc?.maintenanceMode ?? false),
      maintenanceMessage: String(doc?.maintenanceMessage ?? ""),
      featureFlags: (doc?.featureFlags ?? {}) as Record<string, boolean>,
      revision: Number(doc?.revision ?? 0),
      updatedBy: doc?.updatedBy ?? null,
      updatedAt: doc?.updatedAt ?? null,
    };
  }

  private async executeUpdateSystemSettings(
    payload: Record<string, unknown>,
    ctx: AdminRequestContext,
    session: ClientSession,
  ) {
    const expectedRevision = Number(payload.expectedRevision ?? 0);
    const existing = await this.settingModel.findById("global").session(session);
    const currentRevision = Number(existing?.revision ?? 0);
    if (currentRevision !== expectedRevision) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: "System settings revision changed concurrently.",
        currentRevision,
      });
    }

    const nextRevision = currentRevision + 1;
    const nextMode =
      payload.maintenanceMode !== undefined ? Boolean(payload.maintenanceMode) : Boolean(existing?.maintenanceMode ?? false);
    const nextMsg =
      payload.maintenanceMessage !== undefined
        ? String(payload.maintenanceMessage)
        : String(existing?.maintenanceMessage ?? "");
    const nextFlags =
      payload.featureFlags !== undefined
        ? (payload.featureFlags as Record<string, boolean>)
        : ((existing?.featureFlags ?? {}) as Record<string, boolean>);

    if (existing) {
      existing.maintenanceMode = nextMode;
      existing.maintenanceMessage = nextMsg;
      existing.featureFlags = nextFlags;
      existing.revision = nextRevision;
      existing.updatedBy = ctx.actorId;
      await existing.save({ session });
    } else {
      await this.settingModel.create(
        [
          {
            _id: "global",
            maintenanceMode: nextMode,
            maintenanceMessage: nextMsg,
            featureFlags: nextFlags,
            revision: nextRevision,
            updatedBy: ctx.actorId,
          },
        ],
        { session },
      );
    }

    return {
      result: {
        maintenanceMode: nextMode,
        maintenanceMessage: nextMsg,
        featureFlags: nextFlags,
        revision: nextRevision,
      },
      targetType: "system_settings",
      targetId: "global",
      changes: {
        maintenanceMode: nextMode,
        featureFlags: nextFlags,
        revision: nextRevision,
      },
    };
  }
}
