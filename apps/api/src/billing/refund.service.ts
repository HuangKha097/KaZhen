import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Connection, type Model } from "mongoose";
import { AdminAuditService, type AdminRequestContext } from "../admin/admin-audit.service.js";
import { AdminIdentityResolver } from "../admin/admin-identity.js";
import { chatEntitlement, chatPlanCatalog } from "../chat/chat-store.js";
import { paginationWindow, pageResult } from "../contract/pagination.js";
import { TransactionService } from "../database/transaction.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import { BillingService } from "./billing.service.js";
import { addMonthsClampedUtc, classroomLimitsForPlan } from "./plan-catalog.js";
import { periodForOrder, revokePeriod, type EntitlementPeriod } from "./refund-policy.js";
import type { CreateRefundDto, RefundQueryDto, ReviewRefundDto } from "./refund.dto.js";

const conflict = (code: string) => new ConflictException({ code });
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const objectId = (id: string) => {
  if (!/^[a-fA-F0-9]{24}$/.test(id)) throw new NotFoundException({ code: "REFUND_NOT_FOUND" });
  return new Types.ObjectId(id);
};

@Injectable()
export class RefundService {
  private readonly db;
  private readonly identities = new AdminIdentityResolver();
  constructor(@InjectConnection() connection: Connection,
    @InjectModel("RefundRequest") private readonly refunds: Model<any>,
    @InjectModel("Subscription") private readonly subscriptions: Model<any>,
    private readonly billing: BillingService, private readonly transactions: TransactionService,
    private readonly audit: AdminAuditService, private readonly notifications: NotificationService) {
    this.db = connection.getClient().db(connection.name);
  }

  private environment() { return this.billing.getSepayConfig().environment; }

  /** Additive lazy migration: reconstruct only provable financial periods, never invent missing lineage. */
  private async periods(sub: any, session?: ClientSession): Promise<EntitlementPeriod[]> {
    if (sub.entitlementPeriods) return sub.entitlementPeriods;
    const orders = this.db.collection<any>("payment_orders");
    const first = sub.paymentOrderId && await orders.findOne({ _id: objectId(sub.paymentOrderId), userId: sub.userId, status: "PAID" }, { session });
    if (!first || sub.source !== "payment") throw conflict("REFUND_LINEAGE_UNAVAILABLE");
    const renewals = sub.renewalHistory ?? [];
    const firstEnd = renewals[0]?.previousExpiresAt ?? sub.expiresAt;
    if (+addMonthsClampedUtc(sub.startedAt, first.durationMonths) !== +firstEnd) throw conflict("REFUND_LINEAGE_UNAVAILABLE");
    const periods = [periodForOrder(String(first._id), sub.startedAt, firstEnd, first.durationMonths, sub.startedAt)];
    for (const r of renewals) {
      const order = r.paymentOrderId && await orders.findOne({ _id: objectId(r.paymentOrderId), userId: sub.userId, status: "PAID" }, { session });
      if (!order || +addMonthsClampedUtc(r.previousExpiresAt, order.durationMonths) !== +r.newExpiresAt || +periods.at(-1)!.end !== +r.previousExpiresAt) {
        throw conflict("REFUND_LINEAGE_UNAVAILABLE");
      }
      periods.push(periodForOrder(String(order._id), r.previousExpiresAt, r.newExpiresAt, order.durationMonths, r.renewedAt));
    }
    return periods;
  }

  private async scope(userId: string, orderId: string, session?: ClientSession) {
    const order = await this.db.collection<any>("payment_orders").findOne({ _id: objectId(orderId), userId, environment: this.environment() }, { session });
    if (!order) throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND" });
    if (order.status !== "PAID" || order.provider !== "sepay" || !order.subscriptionId || !order.providerTransactionId) throw conflict("REFUND_PAYMENT_INELIGIBLE");
    const tx = await this.db.collection<any>("payment_transactions").findOne({ paymentOrderId: orderId, userId,
      environment: order.environment, providerTransactionId: order.providerTransactionId, transferType: "in",
      processingStatus: { $in: ["PROCESSED", "RECONCILED"] } }, { session });
    if (!tx || tx.amountVnd <= 0 || tx.amountVnd !== order.finalAmountVnd) throw conflict("REFUND_PAYMENT_INELIGIBLE");
    const sub = await this.subscriptions.findOne({ _id: objectId(order.subscriptionId), userId }).session(session ?? null).lean<any>();
    if (!sub) throw conflict("REFUND_LINEAGE_UNAVAILABLE");
    const periods = await this.periods(sub, session);
    const period = periods.find(p => p.orderId === orderId);
    if (!period) throw conflict("REFUND_LINEAGE_UNAVAILABLE");
    return { order, tx, sub, periods, period };
  }

  async eligibility(userId: string, orderId: string) {
    const requests = await this.refunds.find({ userId, orderId, environment: this.environment() }).sort({ createdAt: -1 }).lean<any[]>();
    try {
      const scope = await this.scope(userId, orderId);
      return { eligible: !scope.period.refundedAt && !requests.some(r => r.active),
        reason: scope.period.refundedAt ? "REFUNDED" : requests.some(r => r.active) ? "REFUND_ACTIVE" : null,
        payment: this.payment(scope), refunds: requests.map(r => this.publicRequest(r)),
        paidCreditFrozen: !!scope.period.holdId && scope.period.start <= new Date() && scope.period.end > new Date() };
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      return { eligible: false, reason: (error.getResponse() as any).code, payment: null,
        refunds: requests.map(r => this.publicRequest(r)), paidCreditFrozen: false };
    }
  }

  private payment(s: Awaited<ReturnType<RefundService["scope"]>>) {
    return { orderId: String(s.order._id), paymentCode: s.order.paymentCode, transactionId: String(s.tx._id),
      planName: s.order.planName, planId: s.order.planId, billingInterval: s.order.billingInterval,
      paidAt: s.order.paidAt, amountVnd: s.tx.amountVnd, originalAmountVnd: s.order.originalAmountVnd,
      discountAmountVnd: s.order.discountAmountVnd, type: s.sub.paymentOrderId === String(s.order._id) ? "PURCHASE" : "RENEWAL",
      start: s.period.start, end: s.period.end, originalStart: s.period.originalStart, originalEnd: s.period.originalEnd };
  }

  private publicRequest(r: any) {
    return { id: String(r._id), orderId: r.orderId, status: r.status, amountVnd: r.amountVnd, reason: r.reason,
      description: r.description, createdAt: r.createdAt, reviewedAt: r.reviewedAt, adminNote: r.adminNote, refundedAt: r.refundedAt };
  }

  private async snapshot(s: Awaited<ReturnType<RefundService["scope"]>>, now: Date, session?: ClientSession) {
    const account = await this.db.collection<any>("ai_chat_accounts").findOne({ _id: s.order.userId }, { session });
    const pending = await this.db.collection("ai_chat_requests").countDocuments({ userId: s.order.userId,
      state: { $nin: ["COMPLETED", "FAILED", "CANCELLED"] }, leaseUntil: { $gt: now }, reservation: { $exists: true, $ne: "trial" },
      $or: [{ entitlementOrderId: String(s.order._id) }, { entitlementOrderId: { $exists: false },
        reservationBucket: { $nin: ["trial", "bonus"] }, startedAt: { $gte: s.period.start, $lt: s.period.end } }],
    }, { session });
    const pendingPdf = s.order.planId === "teacher_pro" ? await this.db.collection("ai_pdf_jobs").countDocuments({
      ownerId: s.order.userId, state: "reserved", leaseUntil: { $gt: now },
      $or: [{ entitlementOrderId: String(s.order._id) }, {
        entitlementOrderId: { $exists: false }, accountId: /:teacher_pro$/,
        createdAt: { $gte: s.period.start, $lt: s.period.end },
      }],
    }, { session }) : 0;
    const retained = await this.db.collection("ai_chat_requests").aggregate([
      { $match: { userId: s.order.userId, startedAt: { $gte: s.period.originalStart, $lt: s.period.originalEnd } } },
      { $group: { _id: "$state", count: { $sum: 1 }, generated: { $sum: { $cond: ["$reply.generated", 1, 0] } } } },
    ], { session }).toArray();
    const projected = revokePeriod(s.periods, String(s.order._id), now);
    const valid = projected.filter(p => !p.refundedAt);
    const projectedEnd = valid.at(-1)?.end ?? null;
    const entitlement = chatEntitlement(account, now);
    const catalog = chatPlanCatalog();
    const limit = account?.plan === "teacher_pro" ? catalog.teacher_pro.limit : account?.plan === "student_plus" ? catalog.student_plus.limit : null;
    const cycle = now.toISOString().slice(0, 7);
    const used = account ? account.paidPeriod === cycle ? account.paidUsed ?? 0 : 0 : null;
    const active = account?.planUntil > now && (!account.paidWindows || account.paidWindows.some((p: EntitlementPeriod) => !p.refundedAt && p.start <= now && p.end > now));
    const paidCreditFrozen = entitlement.paidCreditFrozen;
    const classes = s.order.planId === "teacher_pro" ? await this.db.collection("classes").countDocuments({ teacherId: s.order.userId, status: "active" }, { session }) : null;
    const freeLimits = classroomLimitsForPlan("free");
    let classroomStats: { approvedMemberships: number; classesOverStudentLimit: number } | null = null;
    let lessons: number | null = null;
    if (s.order.planId === "teacher_pro") {
      const [stats] = await this.db.collection("classes").aggregate([
        { $match: { teacherId: s.order.userId, status: "active" } },
        { $lookup: { from: "classmemberships", let: { classId: { $toString: "$_id" } }, pipeline: [
          { $match: { $expr: { $eq: ["$classId", "$$classId"] }, status: "approved" } }, { $count: "count" },
        ], as: "members" } },
        { $set: { count: { $ifNull: [{ $arrayElemAt: ["$members.count", 0] }, 0] } } },
        { $group: { _id: null, approvedMemberships: { $sum: "$count" }, classesOverStudentLimit: {
          $sum: freeLimits.maxStudentsPerClass == null ? 0 : { $cond: [{ $gt: ["$count", freeLimits.maxStudentsPerClass] }, 1, 0] },
        } } },
      ], { session }).toArray();
      classroomStats = { approvedMemberships: stats?.approvedMemberships ?? 0, classesOverStudentLimit: stats?.classesOverStudentLimit ?? 0 };
      lessons = await this.db.collection("lessons").countDocuments({ teacherId: s.order.userId }, { session });
    }
    const state = { payment: this.payment(s), subscription: { id: String(s.sub._id), revision: s.sub.revision,
      expiresAt: s.sub.expiresAt, periods: s.periods, projectedEnd },
      credit: { scope: "CURRENT_ACCOUNT_CYCLE", cycle, limit: active ? limit : 0, paidUsed: used,
        paidRemaining: active && used !== null && limit !== null ? Math.max(0, limit - used) : null, available: entitlement.remaining,
        bonus: account?.bonusCredits ?? null, trialGranted: account?.trial ?? null, trialUsed: account?.trialUsed ?? null,
        pending, pendingPdf, paidCreditFrozen, frozen: paidCreditFrozen && used !== null && limit !== null ? Math.max(0, limit - used) : 0,
        transactionPaidUsed: null, historicalPaidUsed: null },
      ai: { scope: "RETAINED_REQUESTS_IN_ORIGINAL_ENTITLEMENT_WINDOW", retained, tokens: null, cost: null, pdfDocuments: null, pdfPages: null },
      premium: { scope: "CURRENT_ACCOUNT", activeClasses: classes, studentCount: classroomStats?.approvedMemberships ?? null, lessons,
        freeLimits: s.order.planId === "teacher_pro" ? freeLimits : null,
        classesAboveFree: classes == null || freeLimits.maxClasses == null ? null : Math.max(0, classes - freeLimits.maxClasses),
        classesOverStudentLimit: classroomStats?.classesOverStudentLimit ?? null,
        notApplicable: s.order.planId === "student_plus" ? ["activeClasses", "studentCount", "teacherLessons"] : [] },
      completeness: { transactionUsage: "INSUFFICIENT_DATA", message: "Không đủ dữ liệu đối soát usage theo giao dịch; credit là chu kỳ tài khoản, lịch sử AI có TTL. Không suy diễn phần thiếu bằng 0." },
      sources: ["payment_orders", "payment_transactions", "subscriptions", "ai_chat_accounts", "ai_chat_requests (TTL)", "ai_pdf_jobs", "classes", "classmemberships", "lessons"] };
    // Projected time advances with the clock; only source changes invalidate the review receipt.
    return { ...state, timestamp: now, reviewToken: hash({ ...state,
      subscription: { ...state.subscription, projectedEnd: undefined } }) };
  }

  private async savePeriods(sub: any, periods: EntitlementPeriod[], session: ClientSession, settle = false) {
    const end = periods.filter(p => !p.refundedAt).at(-1)?.end ?? sub.startedAt;
    const updated = await this.subscriptions.updateOne({ _id: sub._id, revision: sub.revision }, {
      $set: { entitlementPeriods: periods, ...(settle ? { expiresAt: end } : {}) }, $inc: { revision: 1 },
    }, { session });
    if (updated.modifiedCount !== 1) throw conflict("REFUND_CONCURRENT_CHANGE");
    if (sub.status === "active") await this.db.collection<any>("ai_chat_accounts").updateOne({ _id: sub.userId }, {
      $set: { paidWindows: periods, billingSubscriptionId: String(sub._id), ...(settle ? { planUntil: end } : {}) },
      $inc: { refundRevision: 1 },
    }, { session, upsert: true });
  }

  async create(userId: string, orderId: string, dto: CreateRefundDto, ctx: AdminRequestContext) {
    if (dto.reason === "OTHER" && !dto.description?.trim()) throw new BadRequestException({ code: "REFUND_DESCRIPTION_REQUIRED" });
    try {
      return await this.transactions.run(async session => {
        const replay = await this.refunds.findOne({ userId, operationKey: dto.operationKey }).session(session).lean<any>();
        if (replay) {
          if (replay.orderId !== orderId || replay.reason !== dto.reason || (replay.description ?? "") !== (dto.description ?? "")) throw conflict("OPERATION_KEY_CONFLICT");
          return this.publicRequest(replay);
        }
        const s = await this.scope(userId, orderId, session);
        if (s.period.refundedAt || s.period.holdId || await this.refunds.exists({ orderId, active: true }).session(session)) throw conflict("REFUND_ALREADY_EXISTS");
        const now = new Date();
        const id = new Types.ObjectId();
        s.period.holdId = String(id); s.period.heldAt = now;
        await this.savePeriods(s.sub, s.periods, session);
        s.sub.revision += 1;
        const initialSnapshot = await this.snapshot(s, now, session);
        const [request] = await this.refunds.create([{ _id: id, userId, orderId, transactionId: String(s.tx._id),
          subscriptionId: String(s.sub._id), environment: s.order.environment, amountVnd: s.tx.amountVnd,
          planId: s.order.planId, billingInterval: s.order.billingInterval, reason: dto.reason, description: dto.description,
          operationKey: dto.operationKey, status: "PENDING", active: true, initialSnapshot,
          timeline: [{ at: now, actorId: userId, status: "PENDING" }] }], { session });
        await this.audit.appendInSession(session, { ctx, action: "billing.refund.request", target: { type: "refund", id: String(id) },
          reason: dto.reason, changes: { orderId, amountVnd: s.tx.amountVnd }, outcome: "success" });
        await this.notify(request.toObject(), session, s.order);
        return this.publicRequest(request);
      });
    } catch (error: any) {
      if (error?.code === 11000) throw conflict("REFUND_ALREADY_EXISTS");
      throw error;
    }
  }

  async list(query: RefundQueryDto) {
    const { skip, limit } = paginationWindow(query);
    const search = query.search?.trim();
    const paymentOrder = search ? await this.db.collection("payment_orders").findOne({ paymentCode: search, environment: this.environment() }, { projection: { _id: 1 } }) : null;
    const filter: any = { environment: this.environment(), ...(query.status ? { status: query.status } : {}),
      ...(search ? { $or: [{ userId: search }, { orderId: search }, ...(paymentOrder ? [{ orderId: String(paymentOrder._id) }] : []), ...(Types.ObjectId.isValid(search) ? [{ _id: objectId(search) }] : [])] } : {}) };
    const items = await this.refunds.find(filter).sort({ createdAt: query.sort === "asc" ? 1 : -1, _id: query.sort === "asc" ? 1 : -1 }).skip(skip).limit(limit).lean<any[]>();
    const total = await this.refunds.countDocuments(filter);
    const users = await this.db.collection("users").find({ clerkUserId: { $in: items.map(r => r.userId) } }, { projection: { clerkUserId: 1, displayName: 1, status: 1 } }).toArray();
    const identities = await this.identities.resolve(users.map(user => ({ clerkUserId: String(user.clerkUserId), displayName: user.displayName, status: user.status })));
    return pageResult(items.map(r => ({ ...this.publicRequest(r), userId: r.userId, userName: identities.get(r.userId)?.displayName ?? null,
      paymentCode: r.initialSnapshot.payment.paymentCode, paymentType: r.initialSnapshot.payment.type,
      billingInterval: r.billingInterval, planId: r.planId, revision: r.revision, reviewedBy: r.reviewedBy })), total, query);
  }

  async overview() {
    const rows = await this.refunds.aggregate([{ $match: { environment: this.environment() } },
      { $group: { _id: "$status", count: { $sum: 1 }, amountVnd: { $sum: "$amountVnd" } } }]);
    return { total: rows.reduce((sum, r) => sum + r.count, 0), statuses: rows,
      refundedAmountVnd: rows.find(r => r._id === "REFUNDED")?.amountVnd ?? 0 };
  }

  async detail(id: string) {
    const request = await this.refunds.findOne({ _id: objectId(id), environment: this.environment() }).lean<any>();
    if (!request) throw new NotFoundException({ code: "REFUND_NOT_FOUND" });
    const s = await this.scope(request.userId, request.orderId);
    const live = await this.snapshot(s, new Date());
    const user = await this.db.collection("users").findOne({ clerkUserId: request.userId }, { projection: { displayName: 1, email: 1, role: 1 } });
    return { ...request, id: String(request._id), user, live, changedSinceRequest: request.initialSnapshot.reviewToken !== live.reviewToken };
  }

  async review(id: string, dto: ReviewRefundDto, ctx: AdminRequestContext) {
    return this.audit.mutate({ ctx, operation: "admin.refund.review", resourceId: id, targetType: "refund",
      operationKey: dto.operationKey, reason: dto.reason, fingerprintPayload: dto,
      work: async session => {
        const r = await this.refunds.findOne({ _id: objectId(id), environment: this.environment() }).session(session).lean<any>();
        if (!r) throw new NotFoundException({ code: "REFUND_NOT_FOUND" });
        if (r.revision !== dto.expectedRevision) throw conflict("REFUND_CONCURRENT_CHANGE");
        const settling = dto.action === "SETTLE";
        if (r.status !== (settling ? "APPROVED" : "PENDING")) throw conflict("REFUND_INVALID_TRANSITION");
        const now = new Date();
        const s = await this.scope(r.userId, r.orderId, session);
        if (s.period.holdId !== String(r._id)) throw conflict("REFUND_HOLD_MISMATCH");
        const live = await this.snapshot(s, now, session);
        if (live.reviewToken !== dto.reviewToken) throw conflict("REFUND_USAGE_CHANGED");
        if (settling && (live.credit.pending || live.credit.pendingPdf)) throw conflict("REFUND_AI_IN_FLIGHT");
        let settlementTransactionId: string | undefined;
        if (settling) {
          if (!dto.settlementTransactionId) throw new BadRequestException({ code: "REFUND_SETTLEMENT_REQUIRED" });
          if (dto.settlementVerified !== true) throw new BadRequestException({ code: "REFUND_BENEFICIARY_VERIFICATION_REQUIRED" });
          const out = await this.db.collection("payment_transactions").findOne({ _id: objectId(dto.settlementTransactionId),
            provider: "sepay", currency: "VND", environment: r.environment, transferType: "out", amountVnd: r.amountVnd,
            receivingAccountHash: s.tx.receivingAccountHash, transactionTimestamp: { $gte: r.reviewedAt, $lte: now } }, { session });
          if (!out || !out.referenceCode || !s.tx.receivingAccountHash) throw conflict("REFUND_SETTLEMENT_UNVERIFIED");
          const lock = await this.db.collection("payment_transactions").updateOne({ _id: out._id, revision: out.revision }, { $inc: { revision: 1 } }, { session });
          if (lock.modifiedCount !== 1) throw conflict("REFUND_CONCURRENT_CHANGE");
          settlementTransactionId = String(out._id);
          const periods = revokePeriod(s.periods, r.orderId, now);
          await this.savePeriods(s.sub, periods, session, true);
        } else if (dto.action === "REJECT") {
          delete s.period.holdId; delete s.period.heldAt;
          await this.savePeriods(s.sub, s.periods, session);
        } else {
          // Serialize approval with renewals and AI reservations as well as the request revision.
          await this.savePeriods(s.sub, s.periods, session);
        }
        const status = settling ? "REFUNDED" : dto.action === "APPROVE" ? "APPROVED" : "REJECTED";
        const updated = await this.refunds.findOneAndUpdate({ _id: r._id, revision: r.revision, status: r.status }, {
          $set: { status, active: status !== "REJECTED", adminNote: dto.reason, reviewedSnapshot: live,
            ...(settling ? { refundedAt: now, settlementTransactionId } : { reviewedAt: now, reviewedBy: ctx.actorId }) },
          $inc: { revision: 1 }, $push: { timeline: { at: now, actorId: ctx.actorId, status, note: dto.reason } },
        }, { session, returnDocument: "after" }).lean<any>();
        if (!updated) throw conflict("REFUND_CONCURRENT_CHANGE");
        await this.notify(updated, session, s.order);
        return { result: { ...this.publicRequest(updated), revision: updated.revision }, changes: { status, amountVnd: r.amountVnd, settlementTransactionId } };
      },
    }).catch((error: any) => {
      if (error?.code === 11000) throw conflict("REFUND_SETTLEMENT_ALREADY_USED");
      throw error;
    });
  }

  private async notify(r: any, session: ClientSession, order: any) {
    const titles: Record<string, string> = { PENDING: "Đã tiếp nhận yêu cầu hoàn tiền", APPROVED: "Yêu cầu đã được duyệt — Chờ hoàn tiền",
      REJECTED: "Yêu cầu hoàn tiền bị từ chối; quyền sử dụng hợp lệ đã được mở lại", REFUNDED: "Đã hoàn tiền thành công" };
    await this.notifications.enqueueInSession({ eventKey: `refund:${r._id}:${r.status}`, targetUserKey: r.userId, type: "BILLING",
      title: titles[r.status], message: `${order.planName} · ${order.paymentCode} · ${r.amountVnd.toLocaleString("vi-VN")}đ.${r.status === "REJECTED" ? ` Lý do: ${r.adminNote}` : ""}`,
      actionUrl: "/profile?tab=payments" }, session);
    if (r.status === "PENDING") {
      const user = await this.db.collection("users").findOne({ clerkUserId: r.userId }, { session, projection: { displayName: 1 } });
      const admins = await this.db.collection<any>("admin_principals").find({ status: "active", roles: { $in: ["super_admin", "ops_admin"] } }, { session }).toArray();
      for (const admin of admins) await this.notifications.enqueueInSession({ eventKey: `refund:${r._id}:admin:${admin._id}`, targetUserKey: String(admin._id), type: "BILLING",
        title: "Yêu cầu hoàn tiền mới", message: `${user?.displayName ?? "Người dùng"} · ${order.planName} · ${order.paymentCode} · ${r.amountVnd.toLocaleString("vi-VN")}đ`,
        actionUrl: `/admin?section=refunds&refundId=${r._id}` }, session);
    }
  }
}
