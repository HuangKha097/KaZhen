import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Schema, type ClientSession, type Connection, type Model } from "mongoose";
import { TransactionService } from "../database/transaction.service.js";
import { chatEntitlement } from "../chat/chat-store.js";
import { creditRenewalDate, pdfCreditAllowance } from "../billing/plan-catalog.js";
import { currentPeriod } from "../billing/refund-policy.js";
import { PDF_REVIEW_JOB_TIMEOUT_MS, pdfReviewError } from "./pdf-review-document.js";
import { CREDIT_PRICING_VERSION, HYBRID_VERSION, KNOWLEDGE_MODEL, KNOWLEDGE_RETENTION, emptyUsage, pdfHash, pdfLimits, type AiUsage, type ProviderCall } from "./hybrid-policy.js";
import { geminiConfiguration } from "./gemini-provider.js";
import type { LessonCacheStatus } from "./lesson-pricing.js";
import { estimatePdfOperatingCost } from "./operational-cost.js";

export type KnowledgeChunk = { _id: string; documentId: string; ownerId: string; page: number; text: string; method: "text" | "ocr"; visual?: string; points: { point: string; quote: string }[] };
type KnowledgeDocument = { _id: string; ownerId: string; hash: string; version: string; model: string; totalPages: number; state: "processing" | "ready" | "error";
  lease?: string; leaseUntil?: Date; lastUsedAt: Date; createdAt: Date; everReferenced: boolean; orphanedAt?: Date; chunkCount?: number; coveredPages?: number[] };
type CreditAccount = { _id: string; ownerId: string; period: string; plan: string; granted: number; used: number; reserved: number; revision: number; adjusted?: number };
export type LessonCharge = { cacheStatus: LessonCacheStatus; estimate: number; service: number; processing: number; generation: number; savings: number };
type JobContext = { requestId?: string; scope?: string; resultKey: string; plan: string; feature: "lesson_pdf" | "challenge_pdf" | "pdf_regenerate" | "pdf_edit_question"; pricing: LessonCharge };
type HybridJob = { _id: string; ownerId: string; key: string; fingerprint: string; accountId: string; period: string; state: "reserved" | "completed" | "released";
  reserved: number; committed: number; released: number; pricingVersion: string; usage: AiUsage; billableUsage: AiUsage;
  documentIds: string[]; result?: object; createdAt: Date; leaseUntil: Date; finishedAt?: Date; failureCode?: string; entitlementOrderId?: string | null;
  requestId?: string; scope?: string; cancelExpiresAt?: Date; resultKey?: string; plan?: string; feature?: JobContext["feature"]; pricing?: LessonCharge;
  operatingCost?: ReturnType<typeof estimatePdfOperatingCost>;
  metrics?: { model: string; retries: number; reusedDocuments: number; processedDocuments: number; extractionMs: number; generationMs: number;
    calls?: ProviderCall[]; callsOmitted?: number; fallbackReason?: string; route?: string; sourcePages?: number; requested?: number; verified?: number } };
export const pdfCreditTransactions = ["GRANT", "RESERVE", "COMMIT", "RELEASE", "ADJUST"] as const;
type LedgerRow = { _id: string; ownerId: string; jobId?: string; accountId: string; kind: typeof pdfCreditTransactions[number];
  amount: number; balance: number; pricingVersion: string; at: Date; before?: number; actorId?: string; reason?: string };

function availableCredit(account: CreditAccount) {
  return account.granted + (account.adjusted ?? 0) - account.used - account.reserved;
}

function pdfAccess(ownerId: string, account: Parameters<typeof chatEntitlement>[0], now: Date) {
  const entitlement = chatEntitlement(account, now);
  const windows = account?.paidWindows;
  const plan = entitlement.plan.id;
  const frozen = entitlement.paidCreditFrozen && account?.plan === "teacher_pro" && !currentPeriod(windows ?? [], now, true);
  const bucketPlan = frozen || plan === "teacher_pro" ? "teacher_pro" : "free";
  const period = now.toISOString().slice(0, 7);
  return { plan, frozen, limits: pdfLimits(plan), period, bucketPlan, planExpiresAt: bucketPlan === "teacher_pro" ? account?.planUntil : null, accountId: `${ownerId}:${period}:${bucketPlan}`,
    entitlementOrderId: bucketPlan === "teacher_pro" && windows ? currentPeriod(windows, now, true)?.orderId : undefined };
}

const options = { strict: "throw", autoIndex: false, versionKey: false } as const;
const cancelledCode = "PDF_REVIEW_CANCELLED";
const cancelledError = () => pdfReviewError("CANCELLED", "PDF generation was cancelled.", 409);
const usageSchema = new Schema(Object.fromEntries(Object.keys(emptyUsage()).map(key => [key, { type: Number, required: true, min: 0 }])), { ...options, _id: false });
const providerCallSchema = new Schema({ provider: String, stage: String, method: String, model: String, latencyMs: Number,
  result: String, httpStatus: Number, usageSource: String, inputTokens: Number, outputTokens: Number, thinkingTokens: Number, cachedTokens: Number, totalTokens: Number }, { ...options, _id: false });
const pricingSchema = new Schema({ cacheStatus: String, estimate: Number, service: Number, processing: Number, generation: Number, savings: Number }, { ...options, _id: false });
const operatingCostSchema = new Schema({ infrastructureEstimateVnd: Number, localInferenceEstimateVnd: Number, externalEstimateVnd: Number }, { ...options, _id: false });

@Injectable()
export class HybridStore implements OnModuleInit, OnModuleDestroy {
  readonly documents: Model<KnowledgeDocument>;
  readonly chunks: Model<KnowledgeChunk>;
  readonly accounts: Model<CreditAccount>;
  readonly jobs: Model<HybridJob>;
  readonly ledger: Model<LedgerRow>;
  private readonly db;
  private readonly logger = new Logger(HybridStore.name);
  private cleanupTimer?: ReturnType<typeof setInterval>;
  constructor(@InjectConnection() connection: Connection, private readonly transactions: TransactionService) {
    this.db = connection.getClient().db(connection.name);
    this.documents = connection.models.HybridDocument ?? connection.model<KnowledgeDocument>("HybridDocument", new Schema<KnowledgeDocument>({
      _id: String, ownerId: { type: String, required: true }, hash: { type: String, required: true }, version: String, model: String, totalPages: Number,
      state: { type: String, enum: ["processing", "ready", "error"] }, lease: String, leaseUntil: Date, lastUsedAt: Date, createdAt: Date,
      everReferenced: { type: Boolean, default: false }, orphanedAt: Date,
      chunkCount: { type: Number, min: 1 }, coveredPages: [Number],
    }, options), "ai_learning_documents");
    this.chunks = connection.models.HybridChunk ?? connection.model<KnowledgeChunk>("HybridChunk", new Schema<KnowledgeChunk>({
      _id: String, documentId: { type: String, required: true }, ownerId: { type: String, required: true }, page: Number,
      text: { type: String, maxlength: 6000 }, method: { type: String, enum: ["text", "ocr"] }, visual: { type: String, maxlength: 950 },
      points: [{ _id: false, point: { type: String, maxlength: 700 }, quote: { type: String, maxlength: 1200 } }],
    }, options), "ai_learning_chunks");
    this.accounts = connection.models.HybridCreditAccount ?? connection.model<CreditAccount>("HybridCreditAccount", new Schema<CreditAccount>({
      _id: String, ownerId: String, period: String, plan: String, granted: { type: Number, min: 0 }, used: { type: Number, min: 0 }, reserved: { type: Number, min: 0 }, revision: Number, adjusted: Number,
    }, options), "ai_pdf_credit_accounts");
    this.jobs = connection.models.HybridJob ?? connection.model<HybridJob>("HybridJob", new Schema<HybridJob>({
      _id: String, ownerId: String, key: String, fingerprint: String, accountId: String, period: String,
      state: { type: String, enum: ["reserved", "completed", "released"] }, reserved: Number, committed: Number, released: Number,
      pricingVersion: String, usage: usageSchema, billableUsage: usageSchema, documentIds: [String], result: Schema.Types.Mixed, createdAt: Date, leaseUntil: Date,
      finishedAt: Date, failureCode: String, cancelExpiresAt: Date, entitlementOrderId: String, requestId: String, scope: String, resultKey: String, plan: String, feature: String, pricing: pricingSchema,
      operatingCost: operatingCostSchema,
      metrics: new Schema({ model: String, retries: Number, reusedDocuments: Number, processedDocuments: Number, extractionMs: Number, generationMs: Number,
        calls: { type: [providerCallSchema], default: undefined }, callsOmitted: Number, fallbackReason: String, route: String,
        sourcePages: Number, requested: Number, verified: Number }, { ...options, _id: false }),
    }, options), "ai_pdf_jobs");
    this.ledger = connection.models.HybridLedger ?? connection.model<LedgerRow>("HybridLedger", new Schema<LedgerRow>({
      _id: String, ownerId: String, jobId: String, accountId: String, kind: { type: String, enum: pdfCreditTransactions },
      amount: Number, balance: Number, pricingVersion: String, at: Date, before: Number, actorId: String, reason: String,
    }, options), "ai_pdf_credit_ledger");
  }

  async onModuleInit() {
    await this.documents.collection.createIndex({ ownerId: 1, hash: 1, version: 1 }, { unique: true });
    await this.documents.collection.createIndex({ lastUsedAt: 1 });
    await this.documents.collection.createIndex({ ownerId: 1, lastUsedAt: -1 });
    await this.chunks.collection.createIndex({ documentId: 1, page: 1 });
    await this.jobs.collection.createIndex({ ownerId: 1, key: 1 }, { unique: true });
    await this.jobs.collection.createIndex({ state: 1, leaseUntil: 1 });
    await this.jobs.collection.createIndex({ ownerId: 1, createdAt: -1 });
    await this.jobs.collection.createIndex({ cancelExpiresAt: 1 }, { expireAfterSeconds: 0 });
    await this.jobs.collection.createIndex({ ownerId: 1, resultKey: 1, finishedAt: -1 }, { partialFilterExpression: { state: "completed", resultKey: { $exists: true } } });
    await this.ledger.collection.createIndex({ ownerId: 1, at: -1, _id: 1 });
    await this.accounts.collection.createIndex({ ownerId: 1, period: 1, plan: 1 }, { unique: true });
    await this.db.collection("ai_provider_quota").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    // Same bounded timer pattern as the existing outbox; all instances contend on DB leases.
    this.cleanupTimer = setInterval(() => { void this.cleanup().catch(() => undefined); }, 60_000);
    this.cleanupTimer.unref();
  }
  onModuleDestroy() { if (this.cleanupTimer) clearInterval(this.cleanupTimer); }

  async access(ownerId: string, session?: ClientSession, now = new Date()) {
    const account = await this.db.collection("ai_chat_accounts").findOne({ _id: ownerId as never }, { session });
    return pdfAccess(ownerId, account as Parameters<typeof chatEntitlement>[0], now);
  }

  private async provision(ownerId: string, access: Awaited<ReturnType<HybridStore["access"]>>, session: ClientSession, now: Date) {
    const { accountId, bucketPlan: plan, period } = access;
    let account = await this.accounts.findById(accountId).session(session).lean<CreditAccount>();
    const grant = pdfCreditAllowance(plan);
    if (!account) {
      if (grant === null) throw pdfReviewError("CONFIGURATION", "Hybrid AI configuration requires operator review.", 503);
      account = { _id: accountId, ownerId, period, plan, granted: grant, used: 0, reserved: 0, revision: 0 };
      await this.accounts.create([account], { session });
      await this.ledger.create([{ _id: `${accountId}:grant`, ownerId, accountId, kind: "GRANT", amount: grant, balance: grant, pricingVersion: CREDIT_PRICING_VERSION, at: now }], { session });
    } else if (grant !== null && grant > account.granted) {
      const amount = grant - account.granted;
      account.granted = grant;
      await this.accounts.updateOne({ _id: accountId }, { $set: { granted: grant } }, { session });
      await this.ledger.create([{ _id: `${accountId}:grant:${grant}`, ownerId, accountId, kind: "GRANT", amount,
        balance: availableCredit(account), pricingVersion: CREDIT_PRICING_VERSION, at: now }], { session });
    }
    return account;
  }

  async replay(ownerId: string, key: string, fingerprint: string, session?: ClientSession) {
    const previous = await this.jobs.findById(`${ownerId}:${key}`).session(session ?? null).lean<HybridJob>();
    if (!previous) return null;
    if (previous.failureCode === cancelledCode) throw cancelledError();
    if (previous.fingerprint !== fingerprint) throw pdfReviewError("IDEMPOTENCY_CONFLICT", "Use a new request key for changed generation options.", 409);
    if (previous.state === "completed" && previous.result) return previous;
    if (previous.state === "completed") throw pdfReviewError("RESULT_EXPIRED", "This draft result has expired. Start a new generation request.", 409);
    if (previous.state === "released") throw pdfReviewError("JOB_RELEASED", "This request was released. Estimate again before retrying.", 409);
    throw pdfReviewError("JOB_EXISTS", "This request is already active.", 409);
  }

  async jobStatus(ownerId: string, scope: string, key: string) {
    const job = await this.jobs.findOne({ _id: `${ownerId}:${key}`, ownerId, scope })
      .select("state result failureCode").lean<HybridJob>();
    return this.describeJob(job);
  }

  private describeJob(job: Pick<HybridJob, "state" | "result" | "failureCode"> | null) {
    if (!job) return { state: "missing" as const };
    if (job.state === "completed" && job.result) return { state: "completed" as const, result: job.result };
    if (job.state === "reserved") return { state: "running" as const };
    return { state: "failed" as const, code: job.state === "completed" ? "PDF_REVIEW_RESULT_EXPIRED" : job.failureCode ?? "PDF_REVIEW_JOB_RELEASED" };
  }

  async isCancelled(ownerId: string, scope: string, key: string) {
    return !!await this.jobs.exists({ _id: `${ownerId}:${key}`, ownerId, scope, failureCode: cancelledCode });
  }

  async cancelJob(ownerId: string, scope: string, key: string) {
    const id = `${ownerId}:${key}`;
    const cancel = () => this.transactions.run(async session => {
      const job = await this.jobs.findById(id).session(session).lean<HybridJob>();
      if (job && job.scope !== scope) throw pdfReviewError("JOB_NOT_FOUND", "PDF generation was not found for this draft.", 404);
      if (job?.state === "reserved") {
        await this.settleReserved(session, job, 0, job.usage, job.billableUsage, undefined, undefined, cancelledCode);
      } else if (job) return this.describeJob(job);
      else {
        // Remember cancellation if it reaches the API before the upload reserves credit.
        const now = new Date();
        await this.jobs.create([{ _id: id, ownerId, scope, key, state: "released", failureCode: cancelledCode, createdAt: now, finishedAt: now,
          cancelExpiresAt: new Date(+now + KNOWLEDGE_RETENTION.abandonedDays * 86400_000),
          reserved: 0, committed: 0, released: 0, usage: emptyUsage(), billableUsage: emptyUsage(),
        }], { session });
      }
      return this.describeJob({ state: "released", failureCode: cancelledCode });
    });
    try { return await cancel(); }
    catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      return cancel();
    }
  }

  async cachedResult(ownerId: string, resultKey: string) {
    return this.jobs.findOne({ ownerId, resultKey, state: "completed", "pricing.cacheStatus": { $ne: "result" }, "result.credits": { $exists: true },
      finishedAt: { $gte: new Date(Date.now() - KNOWLEDGE_RETENTION.abandonedDays * 86400_000) } }).sort({ finishedAt: -1 }).select("result").lean();
  }

  async reserve(ownerId: string, key: string, fingerprint: string, maximum: number, documentIds: string[], totalPages?: number, context?: JobContext) {
    if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 100_000_000) throw pdfReviewError("CREDIT_APPROVAL", "A valid credit ceiling is required.", 422);
    const id = `${ownerId}:${key}`;
    return this.transactions.run(async session => {
      const previous = await this.replay(ownerId, key, fingerprint, session);
      if (previous) return previous;
      const now = new Date();
      const access = await this.access(ownerId, session, now);
      if (access.frozen) throw pdfReviewError("REFUND_HOLD", "Paid AI credits are temporarily frozen during refund review.", 403);
      if (documentIds.length > access.limits.maxFiles || (totalPages ?? 0) > access.limits.maxPages) {
        throw pdfReviewError("PLAN_LIMIT_CHANGED", "The selected PDFs exceed your current plan limit.", 422);
      }
      if (context?.pricing.cacheStatus === "result") {
        for (const documentId of documentIds) {
          const document = await this.documents.findOneAndUpdate({ _id: documentId, ownerId, state: "ready",
            $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }] },
          { $set: { lastUsedAt: now }, $unset: { orphanedAt: 1 } }, { session, returnDocument: "after" });
          if (!document?.chunkCount || document.chunkCount !== await this.chunks.countDocuments({ documentId, ownerId }).session(session)) {
            throw pdfReviewError("CREDIT_ESTIMATE_EXCEEDED", "Cached material changed. Review a new credit estimate.", 409);
          }
        }
      }
      // Serialize against refund holds and plan activation on their existing projection document.
      await this.db.collection("ai_chat_accounts").updateOne({ _id: ownerId as never }, { $inc: { creditReservationRevision: 1 } }, { upsert: true, session });
      const { accountId, period, entitlementOrderId } = access;
      const account = await this.provision(ownerId, access, session, now);
      const balance = availableCredit(account);
      if (maximum > balance) throw pdfReviewError("CREDITS_INSUFFICIENT", "Not enough PDF AI Credits for this request.", 403);
      const reserved = await this.accounts.updateOne({ _id: accountId, revision: account.revision }, { $inc: { reserved: maximum, revision: 1 } }, { session });
      if (!reserved.modifiedCount) throw pdfReviewError("CREDIT_INTEGRITY", "Credit reconciliation is required.", 409);
      const job: HybridJob = { _id: id, ownerId, key, fingerprint, accountId, period, state: "reserved", reserved: maximum,
        committed: 0, released: 0, pricingVersion: CREDIT_PRICING_VERSION, usage: emptyUsage(), billableUsage: emptyUsage(), documentIds,
        createdAt: now, leaseUntil: new Date(+now + PDF_REVIEW_JOB_TIMEOUT_MS + 5 * 60_000), entitlementOrderId,
        ...(context ? { ...context, plan: access.plan } : {}) };
      await this.jobs.create([job], { session });
      await this.ledger.create([{ _id: `${id}:reserve`, ownerId, jobId: id, accountId, kind: "RESERVE", amount: maximum,
        balance: balance - maximum, pricingVersion: CREDIT_PRICING_VERSION, at: now }], { session });
      return job;
    }).catch(async error => {
      if (error?.code === 11000 && context?.scope && await this.isCancelled(ownerId, context.scope, key)) throw cancelledError();
      throw error;
    });
  }

  async settle(id: string, amount: number, usage: AiUsage, billableUsage: AiUsage, result?: object, metrics?: HybridJob["metrics"], failureCode?: string,
      pricing?: LessonCharge) {
    if (!Number.isSafeInteger(amount) || amount < 0 || (!result && amount !== 0)) throw pdfReviewError("METERING", "Invalid credit settlement.", 502);
    if (result && Buffer.byteLength(JSON.stringify(result)) > 2_000_000) throw pdfReviewError("RESULT_SIZE", "Generated material exceeds the result limit.", 422);
    return this.transactions.run(async session => {
      const job = await this.jobs.findById(id).session(session).lean<HybridJob>();
      if (result && job?.failureCode === cancelledCode) throw cancelledError();
      if (job?.failureCode === cancelledCode && metrics) {
        const operatingCost = metrics.calls && estimatePdfOperatingCost(metrics.calls, Math.max(0, Date.now() - +job.createdAt), metrics.callsOmitted ?? 0);
        await this.jobs.updateOne({ _id: id, state: "released" },
          { $set: { usage, billableUsage, metrics, ...(operatingCost ? { operatingCost } : {}) } }, { session });
        return false;
      }
      if (!job || job.state !== "reserved") return job?.state === "completed";
      await this.settleReserved(session, job, amount, usage, billableUsage, result, metrics, failureCode, pricing);
      return true;
    });
  }

  private async settleReserved(session: ClientSession, job: HybridJob, amount: number, usage: AiUsage, billableUsage: AiUsage,
      result?: object, metrics?: HybridJob["metrics"], failureCode?: string, pricing?: LessonCharge) {
    const id = job._id;
    if (amount > job.reserved || (result && job.leaseUntil <= new Date())) throw pdfReviewError("CREDIT_ESTIMATE_EXCEEDED", "The approved credit ceiling was exceeded. No credits were charged.", 422);
    const account = await this.accounts.findById(job.accountId).session(session).lean<CreditAccount>();
    if (!account || account.reserved < job.reserved) throw pdfReviewError("CREDIT_INTEGRITY", "Credit reconciliation is required.", 409);
    const released = job.reserved - amount;
    const balance = availableCredit(account) + released;
    const finishedAt = new Date();
    const operatingCost = metrics?.calls && estimatePdfOperatingCost(metrics.calls, Math.max(0, +finishedAt - +job.createdAt), metrics.callsOmitted ?? 0);
    await this.accounts.updateOne({ _id: job.accountId }, { $inc: { reserved: -job.reserved, used: amount, revision: 1 } }, { session });
    await this.jobs.updateOne({ _id: id, state: "reserved" }, { $set: { state: result ? "completed" : "released", committed: amount, released, usage, billableUsage,
      finishedAt, ...(metrics ? { metrics } : {}), ...(pricing ? { pricing } : {}), ...(operatingCost ? { operatingCost } : {}),
      ...(!result ? { failureCode: failureCode ?? "JOB_EXPIRED" } : {}), ...(result ? { result } : {}) } }, { session });
    if (result) await this.documents.updateMany({ _id: { $in: job.documentIds }, ownerId: job.ownerId, state: "ready" },
      { $set: { lastUsedAt: new Date() }, $unset: { orphanedAt: 1 } }, { session });
    if (amount) await this.ledger.create([{ _id: `${id}:commit`, ownerId: job.ownerId, jobId: id, accountId: job.accountId, kind: "COMMIT", amount, balance, pricingVersion: job.pricingVersion, at: new Date() }], { session });
    if (released) await this.ledger.create([{ _id: `${id}:release`, ownerId: job.ownerId, jobId: id, accountId: job.accountId, kind: "RELEASE", amount: released, balance, pricingVersion: job.pricingVersion, at: new Date() }], { session });
  }

  async reserveQuota(model: string, tokens: number) {
    const config = geminiConfiguration();
    const now = new Date();
    await this.transactions.run(async session => {
      for (const [window, maxRequests, maxTokens] of [[now.toISOString().slice(0, 16), config.rpm, config.tpm], [now.toISOString().slice(0, 10), config.rpd, Number.MAX_SAFE_INTEGER]] as const) {
        const _id = `${model}:${window}`;
        const quota = this.db.collection("ai_provider_quota");
        const row = await quota.findOne({ _id: _id as never }, { session });
        if ((row?.requests ?? 0) >= maxRequests || (row?.tokens ?? 0) + tokens > maxTokens) throw pdfReviewError("PROVIDER_QUOTA", "The configured provider quota is temporarily exhausted.", 429);
        await quota.updateOne({ _id: _id as never }, { $inc: { requests: 1, tokens }, $set: { expiresAt: new Date(+now + 2 * 86400_000) } }, { upsert: true, session });
      }
    });
  }

  async balance(ownerId: string) {
    const now = new Date();
    const access = await this.access(ownerId, undefined, now);
    const account = await this.accounts.findById(access.accountId).lean<CreditAccount>();
    return this.currentBalance(access, account, now);
  }

  async balances(rows: NonNullable<Parameters<typeof chatEntitlement>[0]>[]) {
    const now = new Date();
    const access = rows.map(row => pdfAccess(row._id, row, now));
    const accounts = await this.accounts.find({ _id: { $in: access.map(item => item.accountId) } }).lean<CreditAccount[]>();
    const byId = new Map(accounts.map(account => [account._id, account]));
    return new Map(rows.map((row, index) => [row._id, this.currentBalance(access[index]!, byId.get(access[index]!.accountId) ?? null, now)]));
  }

  private currentBalance({ plan, frozen, limits, period, bucketPlan, planExpiresAt }: ReturnType<typeof pdfAccess>, account: CreditAccount | null, now: Date) {
    const configured = pdfCreditAllowance(bucketPlan);
    const granted = Math.max(account?.granted ?? 0, configured ?? 0);
    const { used = 0, reserved = 0, adjusted = 0 } = account ?? {};
    const total = Math.max(0, granted + adjusted);
    const remaining = Math.max(0, total - used);
    const balance = Math.max(0, remaining - reserved);
    const renewal = creditRenewalDate(now);
    return { plan, frozen, limits, period, resetsAt: planExpiresAt && planExpiresAt <= renewal ? null : renewal, expiresAt: planExpiresAt ?? null,
      unit: "milli-credit", pricingVersion: CREDIT_PRICING_VERSION,
      configured: configured !== null || account !== null, total, remaining, granted, used, reserved, adjusted, frozenAmount: frozen ? balance : 0, available: frozen ? 0 : balance };
  }

  async entitlement(ownerId: string) {
    const balance = await this.balance(ownerId);
    return { enabled: balance.configured, ...balance };
  }

  async adjust(ownerId: string, operationId: string, actorId: string, reason: string, delta: number, session: ClientSession) {
    if (!Number.isSafeInteger(delta) || !delta || !reason.trim()) throw pdfReviewError("ADJUSTMENT_INVALID", "Enter a non-zero credit adjustment and a reason.", 422);
    const teacher = await this.db.collection("users").findOne({ clerkUserId: ownerId, role: "teacher", status: "active" }, { session, projection: { _id: 1 } });
    if (!teacher) throw pdfReviewError("ACCOUNT_UNAVAILABLE", "The active teacher account could not be found.", 404);
    const now = new Date();
    const access = await this.access(ownerId, session, now);
    if (access.frozen) throw pdfReviewError("REFUND_HOLD", "Paid AI credits are temporarily frozen during refund review.", 403);
    await this.db.collection("ai_chat_accounts").updateOne({ _id: ownerId as never }, { $inc: { creditReservationRevision: 1 } }, { upsert: true, session });
    const account = await this.provision(ownerId, access, session, now);
    const before = availableCredit(account);
    const after = before + delta;
    if (!Number.isSafeInteger(after) || after < 0) throw pdfReviewError("CREDITS_INSUFFICIENT", "The adjustment would reduce credits below the reserved or used amount.", 409);
    await this.accounts.updateOne({ _id: account._id }, { $inc: { adjusted: delta, revision: 1 } }, { session });
    await this.ledger.create([{ _id: operationId, ownerId, accountId: account._id, kind: "ADJUST", amount: delta, before, balance: after,
      actorId, reason, pricingVersion: CREDIT_PRICING_VERSION, at: now }], { session });
    return { ownerId, plan: access.bucketPlan, period: access.period, delta, before, after };
  }

  async withReferences<T>(ownerId: string, units: { knowledgeId?: string }[], files: { buffer: Buffer }[], work: (session: import("mongoose").ClientSession) => Promise<T>) {
    return this.transactions.run(async session => {
      const ids = [...new Set(units.flatMap(unit => unit.knowledgeId ? [unit.knowledgeId] : []))];
      const chunks = await this.chunks.find({ _id: { $in: ids }, ownerId }).session(session).lean<KnowledgeChunk[]>();
      if (chunks.length !== ids.length) throw pdfReviewError("KNOWLEDGE_REFERENCE", "This knowledge reference is unavailable to your account.", 403);
      const hashes = files.map(file => pdfHash(file.buffer));
      for (const documentId of new Set(chunks.map(chunk => chunk.documentId))) {
        const doc = await this.documents.findOneAndUpdate({ _id: documentId, ownerId, state: "ready", ...(hashes.length ? { hash: { $in: hashes } } : {}),
          $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: new Date() } }] },
          { $set: { lastUsedAt: new Date(), everReferenced: true }, $unset: { orphanedAt: 1 } }, { session, returnDocument: "after" });
        if (!doc) throw pdfReviewError("KNOWLEDGE_REFERENCE", "Knowledge and source files must match before saving.", 409);
      }
      return work(session);
    });
  }

  async cleanup() {
    const now = new Date();
    await this.jobs.updateMany({ state: "completed", finishedAt: { $lt: new Date(+now - KNOWLEDGE_RETENTION.abandonedDays * 86400_000) }, result: { $exists: true } }, { $unset: { result: 1 } });
    const expired = await this.jobs.find({ state: "reserved", leaseUntil: { $lte: now } }).limit(20).lean<HybridJob[]>();
    for (const job of expired) {
      try { await this.settle(job._id, 0, job.usage, job.billableUsage); }
      catch { this.logger.warn("Could not release an expired PDF reservation. Reconciliation will retry."); }
    }
    const candidates = await this.documents.find({ lastUsedAt: { $lt: new Date(+now - KNOWLEDGE_RETENTION.abandonedDays * 86400_000) } }).limit(20).lean<KnowledgeDocument[]>();
    for (const doc of candidates) await this.transactions.run(async session => {
      const locked = await this.documents.findOneAndUpdate({ _id: doc._id, lastUsedAt: doc.lastUsedAt,
        $or: [{ leaseUntil: { $lte: now } }, { leaseUntil: { $exists: false } }] }, { $set: { lease: "cleanup", leaseUntil: new Date(+now + 60_000) } }, { session, returnDocument: "after" }).lean<KnowledgeDocument>();
      if (!locked) return;
      const chunks = await this.chunks.find({ documentId: doc._id }).select("_id").session(session).lean<{ _id: string }[]>();
      const ids = chunks.map(chunk => chunk._id);
      const reference = await this.db.collection("activities").findOne({ "units.knowledgeId": { $in: ids } }, { session, projection: { _id: 1 } });
      const active = await this.jobs.exists({ documentIds: doc._id, state: "reserved", leaseUntil: { $gt: now } }).session(session);
      if (reference || active) {
        await this.documents.updateOne({ _id: doc._id }, { $set: { ...(reference ? { everReferenced: true } : {}), lastUsedAt: now }, $unset: { orphanedAt: 1, lease: 1, leaseUntil: 1 } }, { session });
        return;
      }
      if (doc.everReferenced && (!doc.orphanedAt || +now - +doc.orphanedAt < KNOWLEDGE_RETENTION.unreferencedDays * 86400_000)) {
        await this.documents.updateOne({ _id: doc._id }, { $set: { orphanedAt: doc.orphanedAt ?? now }, $unset: { lease: 1, leaseUntil: 1 } }, { session }); return;
      }
      await this.chunks.deleteMany({ documentId: doc._id }, { session });
      await this.documents.deleteOne({ _id: doc._id, lease: "cleanup" }, { session });
    });
  }

  async adminOverview() {
    const now = new Date();
    const period = now.toISOString().slice(0, 7);
    const states = await this.jobs.aggregate([{ $group: { _id: "$state", jobs: { $sum: 1 }, committed: { $sum: "$committed" }, reserved: { $sum: { $cond: [{ $eq: ["$state", "reserved"] }, "$reserved", 0] } },
      inputTokens: { $sum: "$usage.inputTokens" }, outputTokens: { $sum: "$usage.outputTokens" }, reasoningTokens: { $sum: "$usage.reasoningTokens" }, localTokens: { $sum: "$usage.localTokens" }, requests: { $sum: "$usage.requests" }, ocrPages: { $sum: "$usage.ocrPages" },
      internalRequests: { $sum: { $cond: [{ $eq: ["$state", "released"] }, "$usage.requests", { $subtract: ["$usage.requests", "$billableUsage.requests"] }] } },
      internalLocalTokens: { $sum: { $cond: [{ $eq: ["$state", "released"] }, "$usage.localTokens", { $subtract: ["$usage.localTokens", "$billableUsage.localTokens"] }] } },
      released: { $sum: "$released" } } }]);
    const knowledge = await this.documents.aggregate([{ $group: { _id: "$state", documents: { $sum: 1 }, pages: { $sum: "$totalPages" } } }]);
    const quality = await this.jobs.aggregate([{ $group: { _id: { reason: "$failureCode", model: "$metrics.model" }, jobs: { $sum: 1 }, retries: { $sum: "$metrics.retries" },
      reusedDocuments: { $sum: "$metrics.reusedDocuments" }, processedDocuments: { $sum: "$metrics.processedDocuments" },
      meanExtractionMs: { $avg: "$metrics.extractionMs" }, meanGenerationMs: { $avg: "$metrics.generationMs" },
      meanDurationMs: { $avg: { $subtract: ["$finishedAt", "$createdAt"] } } } }]);
    const elapsedBalance = { $subtract: [{ $add: ["$granted", { $ifNull: ["$adjusted", 0] }] }, { $add: ["$used", "$reserved"] }] };
    const credits = await this.accounts.aggregate([
      { $lookup: { from: "ai_chat_accounts", localField: "ownerId", foreignField: "_id", as: "projection" } },
      { $set: { projection: { $first: "$projection" }, balance: elapsedBalance } },
      { $set: { windows: { $filter: { input: { $ifNull: ["$projection.paidWindows", []] }, as: "window", cond: {
        $and: [{ $lte: ["$$window.start", now] }, { $gt: ["$$window.end", now] }, { $not: [{ $ifNull: ["$$window.refundedAt", false] }] }],
      } } } } },
      { $set: { status: { $switch: { branches: [
        { case: { $ne: ["$period", period] }, then: "expired" },
        { case: { $and: [{ $eq: ["$plan", "teacher_pro"] }, { $gt: ["$projection.planUntil", now] }, { $gt: [{ $size: "$windows" }, 0] },
          { $eq: [{ $size: { $filter: { input: "$windows", cond: { $not: [{ $ifNull: ["$$this.holdId", false] }] } } } }, 0] }] }, then: "frozen" },
        { case: { $ne: [{ $and: [
          { $eq: ["$projection.plan", "teacher_pro"] }, { $gt: ["$projection.planUntil", now] },
          { $or: [{ $eq: [{ $type: "$projection.paidWindows" }, "missing"] }, { $gt: [{ $size: "$windows" }, 0] }] },
        ] }, { $eq: ["$plan", "teacher_pro"] }] }, then: "inactive" },
      ], default: "available" } } } },
      { $group: { _id: { period: "$period", plan: "$plan", status: "$status" }, granted: { $sum: "$granted" }, used: { $sum: "$used" },
        reserved: { $sum: "$reserved" }, balance: { $sum: "$balance" }, adjusted: { $sum: "$adjusted" } } },
      { $sort: { "_id.period": -1, "_id.plan": 1, "_id.status": 1 } },
    ]).option({ maxTimeMS: 5000 });
    const reconciliation = await this.accounts.aggregate([
      { $project: { accountId: "$_id", granted: 1, used: 1, reserved: 1, adjusted: { $ifNull: ["$adjusted", 0] } } },
      { $unionWith: { coll: this.ledger.collection.name, pipeline: [{ $project: {
        accountId: 1, granted: { $cond: [{ $eq: ["$kind", "GRANT"] }, { $multiply: [-1, "$amount"] }, 0] },
        used: { $cond: [{ $eq: ["$kind", "COMMIT"] }, { $multiply: [-1, "$amount"] }, 0] },
        adjusted: { $cond: [{ $eq: ["$kind", "ADJUST"] }, { $multiply: [-1, "$amount"] }, 0] },
        reserved: { $switch: { branches: [{ case: { $eq: ["$kind", "RESERVE"] }, then: { $multiply: [-1, "$amount"] } },
          { case: { $in: ["$kind", ["COMMIT", "RELEASE"]] }, then: "$amount" }], default: 0 } },
      } }] } },
      { $group: { _id: "$accountId", granted: { $sum: "$granted" }, used: { $sum: "$used" }, reserved: { $sum: "$reserved" }, adjusted: { $sum: "$adjusted" } } },
      { $group: { _id: null, accounts: { $sum: 1 }, mismatches: { $sum: { $cond: [
        { $or: ["$granted", "$used", "$reserved", "$adjusted"] }, 1, 0,
      ] } } } },
    ]).option({ maxTimeMS: 5000 });
    const tutorUsage = await this.db.collection("ai_chat_requests").aggregate([
      { $group: { _id: "$state", retained: { $sum: 1 }, charged: { $sum: { $cond: ["$creditCharged", 1, 0] } },
        attempts: { $sum: "$localUsage.attempts" }, measured: { $sum: "$localUsage.measured" },
        inputTokens: { $sum: "$localUsage.inputTokens" }, outputTokens: { $sum: "$localUsage.outputTokens" },
        knownCharges: { $sum: { $cond: [{ $eq: [{ $type: "$creditCharged" }, "bool"] }, 1, 0] } },
        internalAttempts: { $sum: { $cond: [{ $in: ["$state", ["FAILED", "CANCELLED"]] }, "$localUsage.attempts", 0] } },
      } },
    ], { maxTimeMS: 5000 }).toArray();
    const tutorCredits = new Map<string, { plan: string; accounts: number; granted: number; used: number; reserved: number; available: number; frozen: number; bonus: number }>();
    const activeUsers = this.db.collection("users").aggregate<{ projection?: NonNullable<Parameters<typeof chatEntitlement>[0]> }>([
      { $match: { status: "active" } }, { $project: { _id: 0, clerkUserId: 1 } },
      { $lookup: { from: "ai_chat_accounts", localField: "clerkUserId", foreignField: "_id", as: "projection" } },
      { $project: { projection: { $first: "$projection" } } },
    ], { maxTimeMS: 5000 });
    for await (const { projection: account } of activeUsers) {
      const entitlement = chatEntitlement(account ?? null, now);
      const plan = entitlement.plan.id;
      const row = tutorCredits.get(plan) ?? { plan, accounts: 0, granted: 0, used: 0, reserved: 0, available: 0, frozen: 0, bonus: 0 };
      row.accounts++;
      const { credits } = entitlement;
      row.granted += credits.granted;
      row.used += credits.used;
      row.reserved += credits.reserved;
      row.available += credits.available;
      row.frozen += credits.frozen;
      row.bonus += credits.bonus;
      tutorCredits.set(plan, row);
    }
    const quota = await this.db.collection("ai_provider_quota").find({ expiresAt: { $gt: now } }, { projection: { _id: 1, requests: 1, tokens: 1 } }).limit(100).toArray();
    const tracked = await this.jobs.aggregate([{ $match: { "pricing.cacheStatus": { $exists: true } } },
      { $group: { _id: null, attempts: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ["$state", "completed"] }, 1, 0] } },
        cacheHits: { $sum: { $cond: [{ $and: [{ $eq: ["$state", "completed"] }, { $ne: ["$pricing.cacheStatus", "miss"] }] }, 1, 0] } },
        savings: { $sum: { $cond: [{ $eq: ["$state", "completed"] }, "$pricing.savings", 0] } },
        geminiRouted: { $sum: { $cond: [{ $in: ["$metrics.route", ["gemini_then_qwen_validation", "qwen_fallback"]] }, 1, 0] } },
        fallbacks: { $sum: { $cond: [{ $eq: ["$metrics.route", "qwen_fallback"] }, 1, 0] } },
        telemetryOmitted: { $sum: "$metrics.callsOmitted" } } }]).option({ maxTimeMS: 5000 });
    const providerUsage = await this.jobs.aggregate([{ $unwind: "$metrics.calls" }, { $match: { "metrics.calls.stage": { $ne: "catalog" } } },
      { $group: { _id: "$metrics.calls.provider", requests: { $sum: 1 },
        withUsage: { $sum: { $cond: [{ $eq: ["$metrics.calls.usageSource", "actual"] }, 1, 0] } },
        ...Object.fromEntries(["inputTokens", "outputTokens", "thinkingTokens", "cachedTokens", "totalTokens"].flatMap(field => [
          [field, { $sum: `$metrics.calls.${field}` }],
          [`${field}Reported`, { $sum: { $cond: [{ $isNumber: `$metrics.calls.${field}` }, 1, 0] } }],
        ])) } }]).option({ maxTimeMS: 5000 });
    const cost = await this.jobs.aggregate([{ $match: { state: { $in: ["completed", "released"] } } }, { $group: {
      _id: null, operations: { $sum: 1 }, infrastructureEstimateVnd: { $sum: "$operatingCost.infrastructureEstimateVnd" },
      infrastructureEstimated: { $sum: { $cond: [{ $isNumber: "$operatingCost.infrastructureEstimateVnd" }, 1, 0] } },
      externalEstimateVnd: { $sum: "$operatingCost.externalEstimateVnd" },
      externalEstimated: { $sum: { $cond: [{ $isNumber: "$operatingCost.externalEstimateVnd" }, 1, 0] } },
    } }]).option({ maxTimeMS: 5000 });
    return { version: HYBRID_VERSION, model: KNOWLEDGE_MODEL, pricingVersion: CREDIT_PRICING_VERSION, states, knowledge, quality, credits, tutorUsage,
      tracked: tracked[0] ?? null, providerUsage,
      tutorCredits: { period, plans: [...tutorCredits.values()], expired: null },
      quota: { source: "KaZhen configured budget reservations", windows: quota, providerVerifiedRemaining: null },
      reconciliation: reconciliation[0] ?? { accounts: 0, mismatches: 0 }, runtimeResources: null, providerCost: null, costEstimate: cost[0] ?? null,
      limits: { free: { ...pdfLimits("free"), monthlyAllowance: pdfCreditAllowance("free") },
        teacher_pro: { ...pdfLimits("teacher_pro"), monthlyAllowance: pdfCreditAllowance("teacher_pro") } } };
  }

  async adminLedger(page: number, limit: number, query: { ownerId?: string; from?: string; to?: string; kind?: LedgerRow["kind"] } = {}) {
    const filter = { ...(query.ownerId ? { ownerId: query.ownerId } : {}), ...(query.kind ? { kind: query.kind } : {}),
      ...((query.from || query.to) ? { at: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lte: new Date(query.to) } : {}) } } : {}) };
    const items = await this.ledger.find(filter).sort({ at: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
    return { items, page, limit, total: await this.ledger.countDocuments(filter) };
  }

  async creditHistory(ownerId: string, page: number, limit: number) {
    const filter = { ownerId };
    const items = await this.ledger.find(filter).select("-_id kind amount balance at").sort({ at: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
    return { items, page, limit, total: await this.ledger.countDocuments(filter) };
  }

  async adminKnowledge(page: number, limit: number, state?: KnowledgeDocument["state"]) {
    const filter = state ? { state } : {};
    const items = await this.documents.aggregate([{ $match: filter }, { $sort: { lastUsedAt: -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit },
      { $lookup: { from: "ai_learning_chunks", localField: "_id", foreignField: "documentId", as: "chunks" } },
      { $lookup: { from: "activities", localField: "chunks._id", foreignField: "units.knowledgeId", as: "references" } },
      { $project: { _id: 0, version: 1, model: 1, totalPages: 1, state: 1, createdAt: 1, lastUsedAt: 1, orphanedAt: 1, everReferenced: 1,
        bytes: { $sum: { $map: { input: "$chunks", as: "chunk", in: { $bsonSize: "$$chunk" } } } }, referenceCount: { $size: "$references" } } }]).option({ maxTimeMS: 5000 });
    return { items, page, limit, total: await this.documents.countDocuments(filter) };
  }

  async adminJobs(page: number, limit: number, query: { ownerId?: string; from?: string; to?: string; provider?: ProviderCall["provider"];
    state?: HybridJob["state"]; feature?: JobContext["feature"]; plan?: string; cacheStatus?: LessonCacheStatus }) {
    const filter = { ...(query.ownerId ? { ownerId: query.ownerId } : {}), ...(query.provider ? { "metrics.calls.provider": query.provider } : {}),
      ...(query.state ? { state: query.state } : {}), ...(query.plan ? { plan: query.plan } : {}), ...(query.feature ? { feature: query.feature } : {}),
      ...(query.cacheStatus ? { "pricing.cacheStatus": query.cacheStatus } : {}),
      ...((query.from || query.to) ? { createdAt: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lte: new Date(query.to) } : {}) } } : {}) };
    const items = await this.jobs.find(filter).select("ownerId state period reserved committed released pricingVersion usage billableUsage createdAt finishedAt failureCode metrics requestId plan feature pricing operatingCost")
      .sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
    return { items, page, limit, total: await this.jobs.countDocuments(filter) };
  }

  async adminTutorUsage(page: number, limit: number, query: { ownerId?: string; from?: string; to?: string }) {
    const filter = { ...(query.ownerId ? { userId: query.ownerId } : {}), ...((query.from || query.to) ? { startedAt: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lte: new Date(query.to) } : {}) } } : {}) };
    const requests = this.db.collection("ai_chat_requests");
    const items = await requests.find(filter, { projection: { userId: 1, startedAt: 1, state: 1, localUsage: 1, reservationBucket: 1, creditCharged: 1, retryCount: 1 } })
      .sort({ startedAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).toArray();
    return { items, page, limit, total: await requests.countDocuments(filter) };
  }
}
