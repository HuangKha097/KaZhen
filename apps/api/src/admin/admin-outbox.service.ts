import { createClerkClient } from "@clerk/backend";
import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Connection, type Model } from "mongoose";
import { clerkAccount } from "../auth/clerk-account.js";
import { pageResult, paginationWindow } from "../contract/pagination.js";
import { MailService } from "../mail/mail.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import { TeacherApplications } from "../teacher-applications/teacher-applications.service.js";
import { AdminAuditService, type AdminRequestContext } from "./admin-audit.service.js";
import { maskEmail } from "./admin-crypto.js";
import type { AdminMutationDto, AdminOpsStatusQueryDto } from "./admin.dto.js";
import { Permission, permissionsForRoles } from "./admin-permissions.js";

const MAX_OUTBOX_ATTEMPTS = 5;

function backoffDelayMs(attemptNumber: number): number {
  return Math.min(3600_000, 15_000 * 2 ** Math.max(0, attemptNumber - 1));
}

function restrictionMessage(
  locale: "vi" | "en",
  events: { type: string; event: string; expiresAt?: Date | null }[],
): { subject: string; text: string } {
  const onlyRemoved = events.length > 0 && events.every(e => e.event === "removed");
  if (locale === "en") {
    if (onlyRemoved) {
      return {
        subject: "[KaZhen] Temporary account restriction lifted",
        text: "A temporary usage restriction on your KaZhen account has been removed. You may continue studying normally.",
      };
    }
    const lines = events.map(e => {
      const until = e.expiresAt ? ` until ${new Date(e.expiresAt).toISOString()}` : "";
      return `- ${e.event === "removed" ? "Lifted" : "Temporary limit"}: ${e.type}${until}`;
    });
    return {
      subject: "[KaZhen] Temporary account usage restriction notice",
      text: [
        "One or more temporary usage protections were applied to or updated on your KaZhen account:",
        ...lines,
        "These limits automatically expire at the indicated time. If you believe this was an error, please contact KaZhen support.",
      ].join("\n"),
    };
  }

  if (onlyRemoved) {
    return {
      subject: "[KaZhen] Đã gỡ hạn chế tạm thời trên tài khoản",
      text: "Hạn chế sử dụng tạm thời trên tài khoản KaZhen của bạn đã được gỡ bỏ. Bạn có thể tiếp tục học tập bình thường.",
    };
  }
  const lines = events.map(e => {
    const until = e.expiresAt ? ` (đến ${new Date(e.expiresAt).toISOString()})` : "";
    return `- ${e.event === "removed" ? "Đã gỡ" : "Hạn chế tạm thời"}: ${e.type}${until}`;
  });
  return {
    subject: "[KaZhen] Thông báo hạn chế tạm thời trên tài khoản",
    text: [
      "Tài khoản KaZhen của bạn hiện có cập nhật về giới hạn sử dụng tạm thời để bảo vệ hệ thống:",
      ...lines,
      "Các giới hạn tạm thời sẽ tự động hết hiệu lực khi đến hạn. Nếu cần hỗ trợ, vui lòng liên hệ đội ngũ KaZhen.",
    ].join("\n"),
  };
}

@Injectable()
export class AdminOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminOutboxService.name);
  private readonly teacherMailCollection;
  private timer?: NodeJS.Timeout;
  private drainingIdentity = false;
  private drainingMail = false;
  private customClerkRevoker?: (targetUserId: string) => Promise<void>;
  private customEmailResolver?: (userId: string) => Promise<string | null>;

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel("AdminIdentityOutbox") private readonly identityModel: Model<any>,
    @InjectModel("AdminMailOutbox") private readonly adminMailModel: Model<any>,
    @InjectModel("AdminPrincipal") private readonly principalModel: Model<any>,
    private readonly mailService: MailService,
    private readonly teacherApps: TeacherApplications,
    private readonly auditService: AdminAuditService,
    @Optional() private readonly notifications?: NotificationService,
  ) {
    const db = connection.getClient().db(connection.name);
    this.teacherMailCollection = db.collection<any>("teacher_application_mail");
  }

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.drainIdentityOutbox().catch(() => undefined);
      void this.drainMailOutbox().catch(() => undefined);
      void this.notifications?.maintain();
    }, 30_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  setClerkRevokerForTesting(fn?: (targetUserId: string) => Promise<void>) {
    this.customClerkRevoker = fn;
  }

  setEmailResolverForTesting(fn?: (userId: string) => Promise<string | null>) {
    this.customEmailResolver = fn;
  }

  async enqueueClerkSessionRevocation(targetUserId: string, session?: ClientSession) {
    const now = new Date();
    const created = await this.identityModel.create(
      [
        {
          action: "revoke_clerk_sessions",
          targetUserId,
          status: "queued",
          attempts: 0,
          nextAt: now,
          leaseUntil: null,
          lastError: null,
          expiresAt: new Date(now.getTime() + 30 * 86_400_000),
        },
      ],
      session ? { session } : undefined,
    );
    return created[0];
  }

  private async revokeClerkSessionsUpstream(targetUserId: string) {
    if (this.customClerkRevoker) {
      await this.customClerkRevoker(targetUserId);
      return;
    }
    const secretKey = process.env.CLERK_SECRET_KEY?.trim();
    if (!secretKey) throw new Error("CLERK_SECRET_KEY not configured");
    const clerk = createClerkClient({ secretKey });
    const listRes = await clerk.sessions.getSessionList({ userId: targetUserId, status: "active" });
    const sessions = Array.isArray((listRes as any)?.data) ? (listRes as any).data : Array.isArray(listRes) ? listRes : [];
    for (const item of sessions) {
      if (!item?.id) continue;
      try {
        await clerk.sessions.revokeSession(item.id);
      } catch (err: any) {
        // Idempotent if session already ended/revoked between list and revoke
        if (err?.status === 404 || err?.status === 400) continue;
        throw err;
      }
    }
  }

  async drainIdentityOutbox(now = new Date()): Promise<{ processed: number; failed: number }> {
    if (this.drainingIdentity) return { processed: 0, failed: 0 };
    this.drainingIdentity = true;
    let processed = 0;
    let failed = 0;
    try {
      for (let i = 0; i < 20; i++) {
        const leaseUntil = new Date(now.getTime() + 45_000);
        const job = await this.identityModel
          .findOneAndUpdate(
            {
              status: "queued",
              nextAt: { $lte: now },
              $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
            },
            { $set: { leaseUntil }, $inc: { attempts: 1 } },
            { sort: { nextAt: 1 }, returnDocument: "after" },
          )
          .lean<any>();
        if (!job) break;

        try {
          await this.revokeClerkSessionsUpstream(job.targetUserId);
          await this.identityModel.updateOne(
            { _id: job._id },
            { $set: { status: "completed", leaseUntil: null, lastError: null } },
          );
          processed++;
        } catch (err: any) {
          failed++;
          const terminal = job.attempts >= MAX_OUTBOX_ATTEMPTS;
          const nextAt = new Date(now.getTime() + backoffDelayMs(job.attempts));
          await this.identityModel.updateOne(
            { _id: job._id },
            {
              $set: {
                status: terminal ? "failed" : "queued",
                nextAt,
                leaseUntil: null,
                lastError: String(err?.message ?? "Clerk revocation failed").slice(0, 300),
              },
            },
          );
        }
      }
    } finally {
      this.drainingIdentity = false;
    }
    return { processed, failed };
  }

  async enqueueRestrictionNoticeInSession(
    params: {
      restrictionId: string;
      userId: string;
      locale: "vi" | "en";
      type: string;
      event: "created" | "extended" | "removed";
      expiresAt?: Date | null;
    },
    session?: ClientSession,
  ): Promise<boolean> {
    const dedupeKey = `restriction:${params.restrictionId}:${params.event}`;
    // Prevent duplicate notice for the exact (restrictionId, event) pair across batches or standalone rows
    const alreadyExists = await this.adminMailModel
      .findOne({
        $or: [
          { dedupeKey },
          { events: { $elemMatch: { restrictionId: params.restrictionId, event: params.event } } },
        ],
      })
      .session(session ?? null)
      .lean();
    if (alreadyExists) return false;

    const now = new Date();
    const rawWindow = Number(process.env.SECURITY_MAIL_BATCH_WINDOW_MS ?? 15 * 60_000);
    const batchWindowMs = Number.isFinite(rawWindow) && rawWindow >= 0 ? rawWindow : 15 * 60_000;
    const item = {
      restrictionId: params.restrictionId,
      type: params.type,
      event: params.event,
      expiresAt: params.expiresAt ?? null,
    };

    // Merge multiple restrictions for the same user within 15 minutes into 1 queued email
    const pendingBatch = await this.adminMailModel
      .findOne({
        recipientUserId: params.userId,
        kind: "user_restriction",
        status: "queued",
        leaseUntil: null,
        createdAt: { $gte: new Date(now.getTime() - 15 * 60_000) },
      })
      .session(session ?? null);

    if (pendingBatch) {
      const mergedEvents = [...(pendingBatch.events ?? []), item];
      const msg = restrictionMessage(params.locale, mergedEvents);
      pendingBatch.events = mergedEvents;
      pendingBatch.subject = msg.subject;
      pendingBatch.text = msg.text;
      await pendingBatch.save(session ? { session } : undefined);
      return true;
    }

    const msg = restrictionMessage(params.locale, [item]);
    try {
      await this.adminMailModel.create(
        [
          {
            kind: "user_restriction",
            dedupeKey,
            recipientUserId: params.userId,
            to: null,
            locale: params.locale,
            events: [item],
            subject: msg.subject,
            text: msg.text,
            status: "queued",
            attempts: 0,
            nextAt: new Date(now.getTime() + batchWindowMs),
            leaseUntil: null,
            providerId: null,
            lastError: null,
            expiresAt: new Date(now.getTime() + 14 * 86_400_000),
          },
        ],
        session ? { session } : undefined,
      );
      return true;
    } catch (err: any) {
      if (err?.code === 11000) return false;
      throw err;
    }
  }

  async enqueueHighSeveritySecurityAlertBatch(caseCount: number, now = new Date()) {
    const bucket15m = Math.floor(now.getTime() / (15 * 60_000));
    const dedupeKey = `security_alert_batch:${bucket15m}`;
    try {
      await this.adminMailModel.create({
        kind: "admin_security_alert",
        dedupeKey,
        recipientUserId: null,
        to: null,
        locale: "vi",
        events: [{ restrictionId: null, type: "high_severity_case", event: "batch" }],
        subject: "[KaZhen Admin] Cảnh báo an ninh mức cao cần xem xét",
        text: `Hệ thống vừa ghi nhận ${caseCount} hồ sơ cảnh báo mức cao mới trong hàng đợi An ninh & Lạm dụng (/admin/security/cases).`,
        status: "queued",
        attempts: 0,
        nextAt: new Date(now.getTime() + 60_000),
        leaseUntil: null,
        providerId: null,
        lastError: null,
        expiresAt: new Date(now.getTime() + 14 * 86_400_000),
      });
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }

  private async resolveRecipientEmail(userId: string): Promise<string | null> {
    if (this.customEmailResolver) return this.customEmailResolver(userId);
    const profile = await clerkAccount(userId).catch(() => null);
    return profile?.email || null;
  }

  async drainMailOutbox(now = new Date()): Promise<{ sent: number; failed: number }> {
    if (this.drainingMail) return { sent: 0, failed: 0 };
    this.drainingMail = true;
    let sent = 0;
    let failed = 0;
    try {
      for (let i = 0; i < 20; i++) {
        const leaseUntil = new Date(now.getTime() + 45_000);
        const job = await this.adminMailModel
          .findOneAndUpdate(
            {
              status: "queued",
              nextAt: { $lte: now },
              $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
            },
            { $set: { leaseUntil }, $inc: { attempts: 1 } },
            { sort: { nextAt: 1 }, returnDocument: "after" },
          )
          .lean<any>();
        if (!job) break;

        try {
          const recipients: string[] = [];
          if (job.to) {
            recipients.push(job.to);
          } else if (job.kind === "user_restriction" && job.recipientUserId) {
            const email = await this.resolveRecipientEmail(job.recipientUserId);
            if (email) recipients.push(email);
          } else if (job.kind === "admin_security_alert") {
            const principals = await this.principalModel.find({ status: "active" }).lean<any[]>();
            for (const p of principals) {
              if (permissionsForRoles(p.roles).has(Permission.SECURITY_READ)) {
                const email = await this.resolveRecipientEmail(p._id);
                if (email) recipients.push(email);
              }
            }
          }

          if (recipients.length === 0) {
            throw new Error("No verified recipient email available");
          }

          let providerId: string | null = null;
          for (const email of [...new Set(recipients)]) {
            const res = await this.mailService.sendMail({
              to: email,
              subject: job.subject,
              html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${job.text.replace(/[<>&]/g, (c: string) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c] ?? c))}</pre>`,
              text: job.text,
              idempotencyKey: `${job._id}:${email}:${job.attempts}`,
            });
            if (!res.success) throw new Error(res.error ?? "Mail dispatch failed");
            providerId = res.messageId ?? providerId;
          }

          await this.adminMailModel.updateOne(
            { _id: job._id },
            { $set: { status: "sent", leaseUntil: null, providerId, lastError: null } },
          );
          sent++;
        } catch (err: any) {
          failed++;
          const terminal = job.attempts >= MAX_OUTBOX_ATTEMPTS;
          const nextAt = new Date(now.getTime() + backoffDelayMs(job.attempts));
          await this.adminMailModel.updateOne(
            { _id: job._id },
            {
              $set: {
                status: terminal ? "failed" : "queued",
                nextAt,
                leaseUntil: null,
                lastError: String(err?.message ?? "Mail send error").slice(0, 300),
              },
            },
          );
        }
      }
    } catch (err: any) {
      this.logger.warn(`Admin mail outbox drain error: ${err?.message ?? err}`);
    } finally {
      this.drainingMail = false;
    }
    return { sent, failed };
  }

  async listMailOutbox(query: AdminOpsStatusQueryDto) {
    const statusFilter = query.status ? { status: query.status } : {};
    const { skip, limit } = paginationWindow(query);
    const [teacherTotal, adminTotal] = await Promise.all([
      this.teacherMailCollection.countDocuments(statusFilter),
      this.adminMailModel.countDocuments(statusFilter),
    ]);
    const total = teacherTotal + adminTotal;
    if (skip >= total) return pageResult([], total, query);
    const [teacherRows, adminRows] = await Promise.all([
      this.teacherMailCollection.find(statusFilter).sort({ nextAt: -1, _id: -1 }).limit(skip + limit).toArray(),
      this.adminMailModel.find(statusFilter).sort({ nextAt: -1, _id: -1 }).limit(skip + limit).lean<any[]>(),
    ]);

    const combined = [
      ...teacherRows.map(row => ({
        id: `teacher:${row._id}`,
        source: "teacher_application_mail" as const,
        status: row.status,
        attempts: row.attempts ?? 0,
        recipientMasked: maskEmail(row.to ?? row.deliveryRecipient ?? null),
        subject: row.subject,
        nextAt: row.nextAt,
        expiresAt: row.expiresAt,
      })),
      ...adminRows.map(row => ({
        id: `admin:${row._id}`,
        source: "admin_mail_outbox" as const,
        kind: row.kind,
        status: row.status,
        attempts: row.attempts ?? 0,
        recipientMasked: maskEmail(row.to ?? null),
        subject: row.subject,
        nextAt: row.nextAt,
        expiresAt: row.expiresAt,
        lastError: row.lastError ?? null,
      })),
    ].sort((a, b) => new Date(b.nextAt).getTime() - new Date(a.nextAt).getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

    return pageResult(combined.slice(skip, skip + limit), total, query);
  }

  async retryMailOutbox(prefixedId: string, ctx: AdminRequestContext, dto: AdminMutationDto) {
    const result = await this.auditService.mutate({
      ctx,
      operation: "admin.ops.mail_outbox.retry",
      resourceId: prefixedId,
      targetType: "mail_outbox",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { id: prefixedId, reason: dto.reason },
      work: async session => {
        const now = new Date();
        const retryable = {
          status: { $in: ["queued", "failed"] },
          $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
        };
        if (prefixedId.startsWith("admin:")) {
          const rawId = prefixedId.slice("admin:".length);
          if (!Types.ObjectId.isValid(rawId)) throw new NotFoundException();
          const updated = await this.adminMailModel
            .findOneAndUpdate(
              { _id: new Types.ObjectId(rawId), ...retryable },
              {
                $set: {
                  status: "queued",
                  attempts: 0,
                  nextAt: now,
                  leaseUntil: null,
                  lastError: null,
                  expiresAt: new Date(now.getTime() + 7 * 86_400_000),
                },
              },
              { returnDocument: "after", session },
            )
            .lean<any>();
          if (!updated) {
            const exists = await this.adminMailModel.findOne({ _id: new Types.ObjectId(rawId) }).session(session).lean();
            if (!exists) throw new NotFoundException();
            throw new ConflictException({ code: "ADMIN_MAIL_OUTBOX_NOT_RETRYABLE", message: "Mail was sent or is being delivered." });
          }
          return {
            result: { id: prefixedId, status: "queued", nextAt: now },
            changes: { source: "admin_mail_outbox", status: "queued" },
          };
        }

        const rawTeacherId = prefixedId.startsWith("teacher:") ? prefixedId.slice("teacher:".length) : prefixedId;
        const updated = await this.teacherMailCollection.findOneAndUpdate(
          { _id: rawTeacherId, ...retryable },
          {
            $set: {
              status: "queued",
              attempts: 0,
              nextAt: now,
              expiresAt: new Date(now.getTime() + 7 * 86_400_000),
            },
            $unset: { leaseUntil: "" },
          },
          { returnDocument: "after", session },
        );
        if (!updated) {
          const exists = await this.teacherMailCollection.findOne({ _id: rawTeacherId }, { session });
          if (!exists) throw new NotFoundException();
          throw new ConflictException({ code: "ADMIN_MAIL_OUTBOX_NOT_RETRYABLE", message: "Mail was sent or is being delivered." });
        }
        return {
          result: { id: `teacher:${rawTeacherId}`, status: "queued", nextAt: now },
          changes: { source: "teacher_application_mail", status: "queued" },
        };
      },
    });

    if (prefixedId.startsWith("admin:")) {
      void this.drainMailOutbox().catch(() => undefined);
    } else {
      this.teacherApps.kickMailQueue();
    }
    return result;
  }
}
