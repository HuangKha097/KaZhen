import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Schema, type Connection, type Model } from "mongoose";
import { TransactionService } from "../database/transaction.service.js";
import { chatEntitlement } from "../chat/chat-store.js";
import { pdfReviewError } from "./pdf-review-document.js";
import { CREDIT_PRICING_VERSION, HYBRID_VERSION, KNOWLEDGE_MODEL, KNOWLEDGE_RETENTION, emptyUsage, pdfHash, pdfLimits, positiveSetting, type AiUsage } from "./hybrid-policy.js";
import { geminiConfiguration } from "./gemini-provider.js";

export type KnowledgeChunk = { _id: string; documentId: string; ownerId: string; page: number; text: string; method: "text" | "ocr"; visual?: string; points: { point: string; quote: string }[] };
type KnowledgeDocument = { _id: string; ownerId: string; hash: string; version: string; model: string; totalPages: number; state: "processing" | "ready" | "error";
  lease?: string; leaseUntil?: Date; lastUsedAt: Date; createdAt: Date; everReferenced: boolean; orphanedAt?: Date; chunkCount?: number; coveredPages?: number[] };
type CreditAccount = { _id: string; ownerId: string; period: string; plan: string; granted: number; used: number; reserved: number; revision: number };
type HybridJob = { _id: string; ownerId: string; key: string; fingerprint: string; accountId: string; period: string; state: "reserved" | "completed" | "released";
  reserved: number; committed: number; released: number; pricingVersion: string; usage: AiUsage; billableUsage: AiUsage;
  documentIds: string[]; result?: object; createdAt: Date; leaseUntil: Date; finishedAt?: Date; failureCode?: string;
  metrics?: { model: string; retries: number; reusedDocuments: number; processedDocuments: number; extractionMs: number; generationMs: number } };
type LedgerRow = { _id: string; ownerId: string; jobId?: string; accountId: string; kind: "GRANT" | "RESERVE" | "COMMIT" | "RELEASE";
  amount: number; balance: number; pricingVersion: string; at: Date };

const options = { strict: "throw", autoIndex: false, versionKey: false } as const;
const usageSchema = new Schema(Object.fromEntries(Object.keys(emptyUsage()).map(key => [key, { type: Number, required: true, min: 0 }])), { ...options, _id: false });

@Injectable()
export class HybridStore implements OnModuleInit, OnModuleDestroy {
  readonly documents: Model<KnowledgeDocument>;
  readonly chunks: Model<KnowledgeChunk>;
  readonly accounts: Model<CreditAccount>;
  readonly jobs: Model<HybridJob>;
  readonly ledger: Model<LedgerRow>;
  private readonly db;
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
      _id: String, ownerId: String, period: String, plan: String, granted: { type: Number, min: 0 }, used: { type: Number, min: 0 }, reserved: { type: Number, min: 0 }, revision: Number,
    }, options), "ai_pdf_credit_accounts");
    this.jobs = connection.models.HybridJob ?? connection.model<HybridJob>("HybridJob", new Schema<HybridJob>({
      _id: String, ownerId: String, key: String, fingerprint: String, accountId: String, period: String,
      state: { type: String, enum: ["reserved", "completed", "released"] }, reserved: Number, committed: Number, released: Number,
      pricingVersion: String, usage: usageSchema, billableUsage: usageSchema, documentIds: [String], result: Schema.Types.Mixed, createdAt: Date, leaseUntil: Date,
      finishedAt: Date, failureCode: String, metrics: new Schema({ model: String, retries: Number, reusedDocuments: Number, processedDocuments: Number, extractionMs: Number, generationMs: Number }, { ...options, _id: false }),
    }, options), "ai_pdf_jobs");
    this.ledger = connection.models.HybridLedger ?? connection.model<LedgerRow>("HybridLedger", new Schema<LedgerRow>({
      _id: String, ownerId: String, jobId: String, accountId: String, kind: { type: String, enum: ["GRANT", "RESERVE", "COMMIT", "RELEASE"] },
      amount: Number, balance: Number, pricingVersion: String, at: Date,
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
    await this.ledger.collection.createIndex({ ownerId: 1, at: -1, _id: 1 });
    await this.accounts.collection.createIndex({ ownerId: 1, period: 1, plan: 1 }, { unique: true });
    await this.db.collection("ai_provider_quota").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    // Same bounded timer pattern as the existing outbox; all instances contend on DB leases.
    this.cleanupTimer = setInterval(() => { void this.cleanup().catch(() => undefined); }, 60_000);
    this.cleanupTimer.unref();
  }
  onModuleDestroy() { if (this.cleanupTimer) clearInterval(this.cleanupTimer); }

  async access(ownerId: string, session?: import("mongoose").ClientSession) {
    const account = await this.db.collection("ai_chat_accounts").findOne({ _id: ownerId as never }, { session });
    const entitlement = chatEntitlement(account as Parameters<typeof chatEntitlement>[0]);
    return { plan: entitlement.plan.id, frozen: entitlement.paidCreditFrozen, limits: pdfLimits(entitlement.plan.id) };
  }

  async reserve(ownerId: string, key: string, fingerprint: string, maximum: number, documentIds: string[]) {
    const id = `${ownerId}:${key}`;
    return this.transactions.run(async session => {
      const previous = await this.jobs.findById(id).session(session).lean<HybridJob>();
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw pdfReviewError("IDEMPOTENCY_CONFLICT", "Use a new request key for changed generation options.", 409);
        if (previous.state === "completed" && previous.result) return previous;
        if (previous.state === "completed") throw pdfReviewError("RESULT_EXPIRED", "This draft result has expired. Start a new generation request.", 409);
        throw pdfReviewError("JOB_EXISTS", "This request is active or already released. Use a new request key to try again.", 409);
      }
      const access = await this.access(ownerId, session);
      if (access.frozen) throw pdfReviewError("REFUND_HOLD", "Paid AI credits are temporarily frozen during refund review.", 403);
      // Serialize against refund holds and plan activation on their existing projection document.
      await this.db.collection("ai_chat_accounts").updateOne({ _id: ownerId as never }, { $inc: { creditReservationRevision: 1 } }, { upsert: true, session });
      const period = new Date().toISOString().slice(0, 7);
      const accountId = `${ownerId}:${period}:${access.plan === "teacher_pro" ? "teacher_pro" : "free"}`;
      const grant = positiveSetting(access.plan === "teacher_pro" ? "PDF_CREDITS_PRO_MILLI" : "PDF_CREDITS_FREE_MILLI", 100_000_000);
      let account = await this.accounts.findById(accountId).session(session).lean<CreditAccount>();
      if (!account) {
        account = { _id: accountId, ownerId, period, plan: access.plan === "teacher_pro" ? "teacher_pro" : "free", granted: grant, used: 0, reserved: 0, revision: 0 };
        await this.accounts.create([account], { session });
        await this.ledger.create([{ _id: `${accountId}:grant`, ownerId, accountId, kind: "GRANT", amount: grant, balance: grant, pricingVersion: CREDIT_PRICING_VERSION, at: new Date() }], { session });
      }
      // An upgrade preserves already used/reserved units and grants only the difference.
      if (grant > account.granted) {
        await this.accounts.updateOne({ _id: accountId }, { $set: { granted: grant } }, { session });
        await this.ledger.create([{ _id: `${accountId}:grant:${grant}`, ownerId, accountId, kind: "GRANT", amount: grant - account.granted,
          balance: grant - account.used - account.reserved, pricingVersion: CREDIT_PRICING_VERSION, at: new Date() }], { session });
        account.granted = grant;
      }
      const balance = account.granted - account.used - account.reserved;
      if (maximum > balance) throw pdfReviewError("CREDITS_INSUFFICIENT", "Not enough PDF AI Credits for this request.", 403);
      await this.accounts.updateOne({ _id: accountId, revision: account.revision }, { $inc: { reserved: maximum, revision: 1 } }, { session });
      const now = new Date();
      const job: HybridJob = { _id: id, ownerId, key, fingerprint, accountId, period, state: "reserved", reserved: maximum,
        committed: 0, released: 0, pricingVersion: CREDIT_PRICING_VERSION, usage: emptyUsage(), billableUsage: emptyUsage(), documentIds,
        createdAt: now, leaseUntil: new Date(+now + 50 * 60_000) };
      await this.jobs.create([job], { session });
      await this.ledger.create([{ _id: `${id}:reserve`, ownerId, jobId: id, accountId, kind: "RESERVE", amount: maximum,
        balance: balance - maximum, pricingVersion: CREDIT_PRICING_VERSION, at: now }], { session });
      return job;
    });
  }

  async settle(id: string, amount: number, usage: AiUsage, billableUsage: AiUsage, result?: object, metrics?: HybridJob["metrics"], failureCode?: string) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw pdfReviewError("METERING", "Invalid credit settlement.", 502);
    if (result && Buffer.byteLength(JSON.stringify(result)) > 2_000_000) throw pdfReviewError("RESULT_SIZE", "Generated material exceeds the result limit.", 422);
    return this.transactions.run(async session => {
      const job = await this.jobs.findById(id).session(session).lean<HybridJob>();
      if (!job || job.state !== "reserved") return job?.state === "completed";
      if (amount > job.reserved || (result && job.leaseUntil <= new Date())) throw pdfReviewError("CREDIT_ESTIMATE_EXCEEDED", "The approved credit ceiling was exceeded. No credits were charged.", 422);
      const account = await this.accounts.findById(job.accountId).session(session).lean<CreditAccount>();
      if (!account || account.reserved < job.reserved) throw pdfReviewError("CREDIT_INTEGRITY", "Credit reconciliation is required.", 409);
      const released = job.reserved - amount;
      const balance = account.granted - account.used - amount - account.reserved + job.reserved;
      await this.accounts.updateOne({ _id: job.accountId }, { $inc: { reserved: -job.reserved, used: amount, revision: 1 } }, { session });
      await this.jobs.updateOne({ _id: id, state: "reserved" }, { $set: { state: result ? "completed" : "released", committed: amount, released, usage, billableUsage,
        finishedAt: new Date(), ...(metrics ? { metrics } : {}), ...(!result ? { failureCode: failureCode ?? "JOB_EXPIRED" } : {}), ...(result ? { result } : {}) } }, { session });
      if (result) await this.documents.updateMany({ _id: { $in: job.documentIds }, ownerId: job.ownerId, state: "ready" },
        { $set: { lastUsedAt: new Date() }, $unset: { orphanedAt: 1 } }, { session });
      if (amount) await this.ledger.create([{ _id: `${id}:commit`, ownerId: job.ownerId, jobId: id, accountId: job.accountId, kind: "COMMIT", amount, balance, pricingVersion: job.pricingVersion, at: new Date() }], { session });
      if (released) await this.ledger.create([{ _id: `${id}:release`, ownerId: job.ownerId, jobId: id, accountId: job.accountId, kind: "RELEASE", amount: released, balance, pricingVersion: job.pricingVersion, at: new Date() }], { session });
      return true;
    });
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
    const access = await this.access(ownerId);
    const period = new Date().toISOString().slice(0, 7);
    const account = await this.accounts.findById(`${ownerId}:${period}:${access.plan === "teacher_pro" ? "teacher_pro" : "free"}`).lean<CreditAccount>();
    const configured = Number(process.env[access.plan === "teacher_pro" ? "PDF_CREDITS_PRO_MILLI" : "PDF_CREDITS_FREE_MILLI"] ?? 0);
    const granted = Math.max(account?.granted ?? 0, Number.isSafeInteger(configured) && configured > 0 ? configured : 0);
    return { ...access, period, unit: "milli-credit", pricingVersion: CREDIT_PRICING_VERSION, benchmark: true,
      granted, used: account?.used ?? 0, reserved: account?.reserved ?? 0,
      available: access.frozen ? 0 : Math.max(0, granted - (account?.used ?? 0) - (account?.reserved ?? 0)) };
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
    for (const job of expired) await this.settle(job._id, 0, job.usage, job.billableUsage);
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
    const states = await this.jobs.aggregate([{ $group: { _id: "$state", jobs: { $sum: 1 }, committed: { $sum: "$committed" }, reserved: { $sum: { $cond: [{ $eq: ["$state", "reserved"] }, "$reserved", 0] } }, inputTokens: { $sum: "$usage.inputTokens" }, outputTokens: { $sum: "$usage.outputTokens" }, reasoningTokens: { $sum: "$usage.reasoningTokens" }, localTokens: { $sum: "$usage.localTokens" }, requests: { $sum: "$usage.requests" } } }]);
    const knowledge = await this.documents.aggregate([{ $group: { _id: "$state", documents: { $sum: 1 }, pages: { $sum: "$totalPages" } } }]);
    const quality = await this.jobs.aggregate([{ $group: { _id: { reason: "$failureCode", model: "$metrics.model" }, jobs: { $sum: 1 }, retries: { $sum: "$metrics.retries" },
      reusedDocuments: { $sum: "$metrics.reusedDocuments" }, processedDocuments: { $sum: "$metrics.processedDocuments" },
      meanExtractionMs: { $avg: "$metrics.extractionMs" }, meanGenerationMs: { $avg: "$metrics.generationMs" },
      meanDurationMs: { $avg: { $subtract: ["$finishedAt", "$createdAt"] } } } }]);
    const credits = await this.accounts.aggregate([{ $group: { _id: "$period", granted: { $sum: "$granted" }, used: { $sum: "$used" }, reserved: { $sum: "$reserved" } } }]);
    const quota = await this.db.collection("ai_provider_quota").find({ expiresAt: { $gt: new Date() } }, { projection: { _id: 1, requests: 1, tokens: 1 } }).limit(100).toArray();
    return { version: HYBRID_VERSION, model: KNOWLEDGE_MODEL, pricingVersion: CREDIT_PRICING_VERSION, benchmark: true, states, knowledge, quality, credits,
      quota: { source: "KaZhen configured budget reservations", windows: quota, providerVerifiedRemaining: null },
      runtimeResources: null, providerCost: null, limits: { free: pdfLimits("free"), teacher_pro: pdfLimits("teacher_pro") } };
  }

  async adminLedger(page: number, limit: number, query: { ownerId?: string; from?: string; to?: string } = {}) {
    const filter = { ...(query.ownerId ? { ownerId: query.ownerId } : {}), ...((query.from || query.to) ? { at: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lte: new Date(query.to) } : {}) } } : {}) };
    const items = await this.ledger.find(filter).select("-_id -ownerId -accountId -jobId").sort({ at: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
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

  async adminJobs(page: number, limit: number, query: { ownerId?: string; from?: string; to?: string }) {
    const filter = { ...(query.ownerId ? { ownerId: query.ownerId } : {}), ...((query.from || query.to) ? { createdAt: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lte: new Date(query.to) } : {}) } } : {}) };
    const items = await this.jobs.find(filter).select("-_id state period reserved committed released pricingVersion usage billableUsage createdAt finishedAt failureCode metrics")
      .sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
    return { items, page, limit, total: await this.jobs.countDocuments(filter) };
  }
}
