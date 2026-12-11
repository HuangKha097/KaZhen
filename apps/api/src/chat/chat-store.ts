import { createHash, randomUUID } from "node:crypto";
import { Injectable, OnModuleInit } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import type { ClientSession, Connection } from "mongoose";
import { TransactionService } from "../database/transaction.service.js";
import { chatPlanCatalog, creditRenewalDate } from "../billing/plan-catalog.js";
import { currentPeriod, type EntitlementPeriod } from "../billing/refund-policy.js";
import type { HelpTopic, PlanTier } from "./chat-help.js";
import { chatError, leaseMs, maxHistory, numberSetting, retentionDays, type ChatInput, type ChatRole, type FeedbackReason, type Reference } from "./chat-policy.js";

export type Reply = { text: string; action?: Reference; sources?: Reference[]; code?: string; generated?: boolean; topic?: HelpTopic; planTier?: PlanTier; unitId?: string };
export type Provenance = { role?: ChatRole; lessonId?: string; attemptId?: string; documents?: { id: string; hash: string }[]; related?: Provenance[] };
export type ChatState = "VALIDATING" | "QUEUED" | "THINKING" | "CANCELLING" | "COMPLETED" | "FAILED" | "CANCELLED";
export type ChatJob = {
  _id: string; userId: string; requestId: string; fingerprint: string; input?: ChatInput; state: ChatState;
  expiresAt: Date; startedAt: Date; leaseUntil: Date; retryCount: number; reply?: Reply; access?: Provenance;
  reservation?: "trial" | string; hidden?: boolean; retryAfter?: Date;
  reservationBucket?: "paid" | "trial" | "bonus";
  entitlementOrderId?: string | null;
  localUsage?: { attempts: number; measured: number; inputTokens: number; outputTokens: number };
  creditCharged?: boolean;
  feedback?: { reason: FeedbackReason; createdAt: Date };
};
type PlanId = "student_plus" | "teacher_pro";
type Account = {
  _id: string; trial?: number; trialUsed?: number; plan?: "paid" | PlanId; planUntil?: Date;
  paidPeriod?: string; paidUsed?: number; bonusCredits?: number;
  paidWindows?: EntitlementPeriod[];
  adjustments?: { id: string; at: Date; actorId: string; delta?: number; previousPlan?: string | null; plan?: string | null; planUntil?: Date | null; reason: string; operationKey: string }[];
  active?: string; leaseUntil?: Date;
  activeCreditBucket?: ChatJob["reservationBucket"];
  recent?: Date[]; lastAccepted?: string; blockedUntil?: Date; errorUntil?: Date;
};

function legacyPaidPlan() {
  const name = process.env.CHAT_PAID_PLAN_NAME?.trim();
  const limit = name ? numberSetting("CHAT_PAID_MONTHLY_LIMIT", 0, 100_000) : 0;
  const id = name?.toLowerCase() === "student plus" ? "student_plus"
    : name?.toLowerCase() === "teacher pro" ? "teacher_pro" : "paid";
  return name && limit ? { id, name, limit } as const : null;
}

export { chatPlanCatalog };

function activePaidPlan(account: Account | null, now: Date, credit = true) {
  const catalog = chatPlanCatalog();
  const legacy = legacyPaidPlan();
  const selected = account?.plan === "paid" ? legacy
    : account?.plan === "student_plus" || account?.plan === "teacher_pro" ? catalog[account.plan] : undefined;
  return selected && (!credit || selected.limit > 0) && account?.planUntil instanceof Date && account.planUntil > now &&
    (!account.paidWindows || currentPeriod(account.paidWindows, now, credit)) ? selected : null;
}

export function chatEntitlement(account: Account | null, now = new Date()) {
  const catalog = chatPlanCatalog();
  const legacy = legacyPaidPlan();
  const active = activePaidPlan(account, now);
  const membership = activePaidPlan(account, now, false);
  const period = now.toISOString().slice(0, 7);
  const granted = active?.limit ?? account?.trial ?? 0;
  const used = active ? (account?.paidPeriod === period ? account.paidUsed ?? 0 : 0) : account?.trialUsed ?? 0;
  const baseRemaining = Math.max(0, granted - used);
  const bonus = Math.max(0, account?.bonusCredits ?? 0);
  const remaining = baseRemaining + bonus;
  const plan = membership ? { id: membership.id, name: membership.name, expiresAt: account!.planUntil! }
    : { id: "free", name: "Free", expiresAt: null } as const;
  const offer = active ?? legacy ?? (catalog.student_plus.limit ? catalog.student_plus : null);
  const upgrade = offer && { id: offer.id, name: offer.name, limit: offer.limit };
  const paidCreditFrozen = !!account?.paidWindows?.some(p => !p.refundedAt && p.holdId && p.start <= now && p.end > now);
  const renewal = creditRenewalDate(now);
  const reserved = account?.active && account.leaseUntil && account.leaseUntil > now && account.activeCreditBucket ? 1 : 0;
  const payable = reserved && (account?.activeCreditBucket === "bonus" || account?.activeCreditBucket === (active ? "paid" : "trial")) ? 1 : 0;
  const frozen = paidCreditFrozen && membership ? Math.max(0, membership.limit - (account?.paidPeriod === period ? account.paidUsed ?? 0 : 0) - (reserved && account?.activeCreditBucket === "paid" ? 1 : 0)) : 0;
  const credits = { granted, used, bonus, frozen, reserved, total: granted + bonus, remaining, available: Math.max(0, remaining - payable),
    resetsAt: active && account!.planUntil! > renewal ? renewal : null };
  return { paid: !!active, remaining, plan, upgrade, period, trialGranted: account?.trial !== undefined, paidCreditFrozen, credits };
}

export const terminalChat = ["COMPLETED", "FAILED", "CANCELLED"] as const;

@Injectable()
export class ChatStore implements OnModuleInit {
  private readonly accounts;
  private readonly jobs;
  private readonly practiceAttempts;

  constructor(@InjectConnection() connection: Connection, private readonly transactions: TransactionService) {
    const db = connection.getClient().db(connection.name);
    this.accounts = db.collection<Account>("ai_chat_accounts");
    this.jobs = db.collection<ChatJob>("ai_chat_requests");
    this.practiceAttempts = db.collection("practiceattempts");
  }

  async onModuleInit() {
    await this.jobs.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await this.jobs.createIndex({ userId: 1, startedAt: -1 });
    await this.practiceAttempts.createIndex({ userId: 1, status: 1, completedAt: -1, _id: -1 });
  }

  account(userId: string) { return this.accounts.findOne({ _id: userId }); }

  async grant(userId: string) {
    await this.accounts.updateOne({ _id: userId }, [{ $set: { trial: {
      $ifNull: ["$trial", numberSetting("AI_FREE_TRIAL_CREDITS", 5, 100)],
    } } }], { upsert: true });
  }

  async rate(userId: string) {
    const now = new Date();
    const key = randomUUID();
    const interval = numberSetting("CHAT_MIN_SEND_INTERVAL_MS", 1_000, 60_000);
    const limit = numberSetting("CHAT_RATE_LIMIT_PER_MINUTE", 15, 300) || 1;
    const cooldown = numberSetting("CHAT_RATE_LIMIT_COOLDOWN_SECONDS", 30, 600);
    const state = await this.accounts.findOneAndUpdate({ _id: userId }, [
      { $set: { recent: { $filter: { input: { $ifNull: ["$recent", []] }, cond: { $gt: ["$$this", new Date(+now - 60_000)] } } } } },
      { $set: { blockedUntil: { $cond: [
        { $and: [{ $gte: [{ $size: "$recent" }, limit] }, { $lte: [{ $ifNull: ["$blockedUntil", new Date(0)] }, now] }] },
        new Date(+now + cooldown * 1_000), "$blockedUntil",
      ] } } },
      { $set: { allowed: { $and: [
        { $lt: [{ $size: "$recent" }, limit] }, { $lte: [{ $ifNull: ["$blockedUntil", new Date(0)] }, now] },
        interval ? { $lte: [{ $ifNull: [{ $arrayElemAt: ["$recent", -1] }, new Date(0)] }, new Date(+now - interval)] } : true,
      ] } } },
      { $set: { lastAccepted: { $cond: ["$allowed", key, "$lastAccepted"] },
        recent: { $cond: ["$allowed", { $concatArrays: ["$recent", [now]] }, "$recent"] } } },
      { $unset: "allowed" },
    ], { upsert: true, returnDocument: "after" });
    if (state?.lastAccepted === key) return 0;
    const windowEnds = state?.recent?.length === limit ? +state.recent[0] + 60_000 : 0;
    return Math.max(1, Math.ceil((Math.max(+(state?.blockedUntil ?? 0), windowEnds, +now + interval) - +now) / 1_000));
  }

  async prepare(userId: string, input: ChatInput) {
    const _id = `${userId}:${input.requestId}`;
    const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    return this.transactions.run(async session => {
      const existing = await this.jobs.findOne({ _id }, { session });
      if (existing) {
        if (existing.fingerprint !== fingerprint) throw chatError(409, "REQUEST_MISMATCH", "Mã gửi đã được dùng cho nội dung khác.");
        return { job: existing, created: false };
      }
      const now = new Date();
      const account = await this.accounts.findOne({ _id: userId }, { session });
      if (account?.active && account.leaseUntil && account.leaseUntil > now) {
        throw chatError(409, "ACTIVE_REQUEST", "Bạn còn một tin nhắn đang xử lý.");
      }
      let retryCount = 0;
      if (input.previousId) {
        const previous = await this.jobs.findOne({ _id: `${userId}:${input.previousId}`, hidden: { $ne: true }, expiresAt: { $gt: now } }, { session });
        const retrying = input.operation === "retry";
        if (!previous?.input || previous.input.message !== input.message ||
          JSON.stringify(previous.input.context) !== JSON.stringify(input.context) ||
          (retrying ? previous.state !== "FAILED" || !previous.retryAfter :
            previous.state !== "COMPLETED" || !previous.reply?.generated)) {
          throw chatError(409, "RETRY_INVALID", "Yêu cầu này không thể gửi lại.");
        }
        if (retrying && (previous.retryAfter! > now || (account?.errorUntil && account.errorUntil > now))) {
          throw chatError(429, "ERROR_COOLDOWN", "Hãy chờ một chút trước khi thử lại.");
        }
        if (retrying) {
          retryCount = previous.retryCount + 1;
          if (retryCount > numberSetting("CHAT_MAX_CONSECUTIVE_RETRIES", 2, 10)) {
            throw chatError(429, "RETRY_LIMIT", "Đã hết số lần thử lại cho tin nhắn này.");
          }
          // A failed request can only spawn one retry, even if multiple clients choose fresh IDs.
          const consumed = await this.jobs.updateOne({ _id: previous._id, retryAfter: previous.retryAfter },
            { $unset: { retryAfter: "" } }, { session });
          if (!consumed.modifiedCount) throw chatError(409, "RETRY_INVALID", "Yêu cầu này đã được gửi lại.");
        }
      }
      const leaseUntil = new Date(+now + leaseMs);
      if (account?.active) await this.expire(account.active, now, session);
      const job: ChatJob = { _id, userId, requestId: input.requestId, fingerprint, input, state: "VALIDATING", startedAt: now,
        leaseUntil, retryCount, expiresAt: new Date(+now + retentionDays * 86_400_000) };
      await this.accounts.updateOne({ _id: userId }, { $set: { active: _id, leaseUntil }, $unset: { activeCreditBucket: "" } }, { session });
      await this.jobs.insertOne(job, { session });
      return { job, created: true };
    });
  }

  private async expire(_id: string, now: Date, session?: ClientSession) {
    await this.jobs.updateOne({ _id, leaseUntil: { $lte: now }, state: { $nin: [...terminalChat] } }, {
      $set: { state: "FAILED", reply: { code: "REQUEST_TIMEOUT", text: "Yêu cầu đã hết thời gian xử lý." }, retryAfter: now },
      $unset: { reservation: "" },
    }, { session });
  }

  async reserve(job: ChatJob, access: Provenance) {
    return this.transactions.run(async session => {
      const now = new Date();
      const account = await this.accounts.findOne({ _id: job.userId, active: job._id, leaseUntil: { $gt: now } }, { session });
      if (!account) return false;
      const { paid, remaining, period, paidCreditFrozen } = chatEntitlement(account, now);
      if (remaining < 1 && paidCreditFrozen) throw chatError(403, "REFUND_HOLD", "Credit trả phí liên quan đến yêu cầu hoàn tiền đang được tạm khóa trong thời gian xét duyệt.");
      if (remaining < 1) throw chatError(403, paid ? "AI_QUOTA_EXHAUSTED" : "PLAN_REQUIRED", "Bạn đã dùng hết lượt AI Tutor hiện có.");
      const active = activePaidPlan(account, now);
      const baseRemaining = active ? active.limit - (account.paidPeriod === period ? account.paidUsed ?? 0 : 0)
        : (account.trial ?? 0) - (account.trialUsed ?? 0);
      const reservationBucket = baseRemaining > 0 ? paid ? "paid" : "trial" : "bonus";
      const entitlementOrderId = reservationBucket === "paid" && account.paidWindows ? currentPeriod(account.paidWindows, now, true)?.orderId : undefined;
      // Contend on the same account document as Refund Hold and settlement, preventing write skew.
      const updated = await this.jobs.updateOne({ _id: job._id, state: "VALIDATING", leaseUntil: { $gt: now } },
        { $set: { reservation: paid ? period : "trial", reservationBucket, state: "QUEUED", access,
          ...(entitlementOrderId !== undefined ? { entitlementOrderId } : {}) } }, { session });
      if (updated.modifiedCount) await this.accounts.updateOne({ _id: job.userId }, { $set: { activeCreditBucket: reservationBucket }, $inc: { creditReservationRevision: 1 } }, { session });
      return updated.modifiedCount === 1;
    });
  }

  thinking(job: ChatJob) {
    return this.jobs.updateOne({ _id: job._id, state: "QUEUED" }, { $set: { state: "THINKING" } });
  }

  async queueHelp(job: ChatJob) {
    const result = await this.jobs.updateOne({ _id: job._id, state: "VALIDATING", leaseUntil: { $gt: new Date() } },
      { $set: { state: "QUEUED" } });
    return result.modifiedCount === 1;
  }

  async routed(job: ChatJob) {
    const result = await this.jobs.updateOne({ _id: job._id, state: { $in: ["QUEUED", "THINKING"] }, leaseUntil: { $gt: new Date() } },
      { $set: { state: "VALIDATING" } });
    return result.modifiedCount === 1;
  }

  async finish(job: ChatJob, reply: Reply, failed = false, retryable = false, access?: Provenance) {
    await this.transactions.run(async session => {
      const now = new Date();
      const account = await this.accounts.findOne({ _id: job.userId, active: job._id }, { session });
      if (!account) return;
      const current = await this.jobs.findOne({ _id: job._id, state: { $nin: [...terminalChat] } }, { session });
      if (!current || current.leaseUntil <= now) return;
      const cancelled = current.state === "CANCELLING";
      const state: ChatState = cancelled ? "CANCELLED" : failed ? "FAILED" : "COMPLETED";
      const charge = !cancelled && !failed && reply.generated ? current.reservation : undefined;
      const retryAfter = failed && retryable && !cancelled
        ? new Date(+now + 1_000 * numberSetting("CHAT_ERROR_COOLDOWN_SECONDS", 15, 300)) : undefined;
      let update: Record<string, unknown> = {};
      const useBonus = (account.bonusCredits ?? 0) > 0 ? { $inc: { bonusCredits: -1 } } : {};
      if (charge && current.reservationBucket === "bonus") {
        update = useBonus;
      } else if (charge && current.reservationBucket === "paid") {
        const used = account.paidPeriod === charge ? account.paidUsed ?? 0 : 0;
        update = { $set: { paidPeriod: charge, paidUsed: used + 1 } };
      } else if (charge && current.reservationBucket === "trial") {
        update = { $inc: { trialUsed: 1 } };
      } else if (charge === "trial") {
        const trialBaseLeft = Math.max(0, (account.trial ?? 0) - (account.trialUsed ?? 0));
        update = trialBaseLeft > 0 ? { $inc: { trialUsed: 1 } } : useBonus;
      } else if (charge) {
        const active = activePaidPlan(account, now);
        const paidUsedInPeriod = account.paidPeriod === charge ? account.paidUsed ?? 0 : 0;
        const paidBaseLeft = active ? Math.max(0, active.limit - paidUsedInPeriod) : 0;
        update = paidBaseLeft > 0
          ? { $set: { paidPeriod: charge, paidUsed: paidUsedInPeriod + 1 } }
          : useBonus;
      } else if (retryAfter) {
        update = { $set: { errorUntil: retryAfter } };
      }
      await this.jobs.updateOne({ _id: job._id }, { $set: { state, ...(access ? { access } : {}),
        creditCharged: Boolean(charge && Object.keys(update).length), ...(job.localUsage ? { localUsage: job.localUsage } : {}),
        ...(!cancelled ? { reply } : {}), ...(retryAfter ? { retryAfter } : {}) }, $unset: { reservation: "" } }, { session });
      await this.accounts.updateOne({ _id: job.userId, active: job._id },
        { ...update, $unset: { active: "", leaseUntil: "", activeCreditBucket: "" } }, { session });
    });
  }

  async history(userId: string) {
    const now = new Date();
    const active = await this.accounts.findOne({ _id: userId }, { projection: { active: 1, leaseUntil: 1 } });
    if (active?.active && active.leaseUntil && active.leaseUntil <= now) await this.expire(active.active, now);
    return this.jobs.find({ userId, hidden: { $ne: true }, expiresAt: { $gt: now } })
      .sort({ startedAt: -1 }).limit(maxHistory).toArray();
  }

  async get(userId: string, requestId: string) {
    const _id = `${userId}:${requestId}`;
    await this.expire(_id, new Date());
    return this.jobs.findOne({ _id, hidden: { $ne: true }, expiresAt: { $gt: new Date() } });
  }

  async cancel(userId: string, requestId: string) {
    await this.jobs.updateOne({ _id: `${userId}:${requestId}`, hidden: { $ne: true },
      state: { $in: ["VALIDATING", "QUEUED", "THINKING"] }, leaseUntil: { $gt: new Date() } },
    { $set: { state: "CANCELLING" } });
  }

  async report(userId: string, requestId: string, reason: FeedbackReason) {
    const result = await this.jobs.updateOne({ _id: `${userId}:${requestId}`, state: "COMPLETED",
      hidden: { $ne: true }, expiresAt: { $gt: new Date() }, reply: { $exists: true } },
      { $set: { feedback: { reason, createdAt: new Date() } } });
    return result.matchedCount === 1;
  }

  async clear(userId: string) {
    await this.transactions.run(async session => {
      // Keep only the idempotency receipt until expiry. Clear data and prevent a late worker from restoring it.
      const account = await this.accounts.findOne({ _id: userId }, { session });
      if (account?.active && account.leaseUntil && account.leaseUntil > new Date()) {
        throw chatError(409, "ACTIVE_REQUEST", "Hãy dừng yêu cầu đang chạy trước khi xóa lịch sử.");
      }
      await this.accounts.updateOne({ _id: userId }, { $unset: { active: "", leaseUntil: "", activeCreditBucket: "" } }, { session });
      await this.jobs.updateMany({ userId }, { $set: { hidden: true },
        $unset: { input: "", reply: "", access: "", reservation: "", retryAfter: "", feedback: "" } }, { session });
    });
  }
}
