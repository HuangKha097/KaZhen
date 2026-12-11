import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { HybridStore, type KnowledgeChunk, type LessonCharge } from "./hybrid-store.js";
import { completion, createImageReaders, loadPdfReviewModels } from "./ai-service-client.js";
import { cleanSource, extractReviewPages, pdfReviewError, reviewPdfPageCount } from "./pdf-review-document.js";
import { assertHybridTrial, emptyUsage, fingerprint, geminiEligible, HYBRID_VERSION, KNOWLEDGE_MODEL, PDF_RESULT_VALIDATION_VERSION,
  pdfFailureCode, pdfHash, type AiUsage, type ProviderCall } from "./hybrid-policy.js";
import { knowledgePrompt } from "./hybrid-prompts.js";
import { geminiCompletion } from "./gemini-provider.js";
import type { PdfFile, PdfReviewOptions, PdfReviewProgress } from "./pdf-review-types.js";
import { CREDIT_PRICING_VERSION, generationPrice, lessonPricing, processingPrice, type LessonCacheStatus } from "./lesson-pricing.js";

export type PdfActor = { userId: string; scope: string; requestId?: string };
export type PreparedSources = Awaited<ReturnType<typeof import("./read-sources.js").readSources>>;
export type HybridExecution = { prepared: PreparedSources; complete: (body: object) => Promise<string>; draft: (body: object) => Promise<string>; retry: () => void };

const knowledgeExcerpts = (source: string) => (cleanSource(source).match(/.{1,600}/gsu) ?? []).map(excerpt => excerpt.trim());

export function knowledgeRequest(source: string) {
  const excerpts = knowledgeExcerpts(source).map((text, index) => ({ index, text }));
  return { max_tokens: 2500, thinking_budget_tokens: 0, chat_template_kwargs: { enable_thinking: false },
    response_format: { type: "json_schema", json_schema: { name: "pdf_knowledge", schema: {
      type: "object", additionalProperties: false, required: ["complete", "items"],
      properties: { complete: { type: "boolean" }, noLearningContent: { type: "boolean" }, items: { type: "array", maxItems: 40, items: {
        type: "object", additionalProperties: false, required: ["point", "evidenceIndex"],
        properties: { point: { type: "string" }, evidenceIndex: { type: "integer", enum: excerpts.map(excerpt => excerpt.index) } },
      } } },
    } } },
    messages: [{ role: "system", content: knowledgePrompt }, { role: "user", content: JSON.stringify({ excerpts }) }],
  };
}

export function parseKnowledge(content: string, source: string) {
  try {
    const value = JSON.parse(content);
    if (value.complete !== true || !Array.isArray(value.items) || value.items.length > 40 ||
        (value.items.length === 0) !== (value.noLearningContent === true)) throw new Error();
    const normalizedSource = cleanSource(source);
    const excerpts = knowledgeExcerpts(normalizedSource);
    const points: KnowledgeChunk["points"] = value.items.map((item: { point?: unknown; quote?: unknown; evidenceIndex?: unknown }) => {
      const quote = item.evidenceIndex === undefined ? item.quote
        : typeof item.evidenceIndex === "number" && Number.isSafeInteger(item.evidenceIndex) ? excerpts[item.evidenceIndex] : undefined;
      const evidence = typeof quote === "string" ? cleanSource(quote) : "";
      if (typeof item.point !== "string" || !item.point.trim() || item.point.length > 700 || typeof quote !== "string" ||
          (evidence.length < 2 && !/^\p{Script=Han}$/u.test(evidence)) || quote.length > 1200 || !normalizedSource.includes(evidence)) throw new Error();
      return { point: item.point.trim(), quote: quote.trim() };
    });
    return points;
  } catch { throw pdfReviewError("KNOWLEDGE_QUALITY", "Language knowledge could not be grounded completely in the source.", 422); }
}

export async function extractKnowledge(source: string, complete: (body: object) => Promise<string>, signal: AbortSignal) {
  const read = async (text: string) => {
    signal.throwIfAborted();
    const content = await complete(knowledgeRequest(text));
    signal.throwIfAborted();
    return parseKnowledge(content, text);
  };
  try {
    return await read(source);
  } catch (error) {
    signal.throwIfAborted();
    if (!["PDF_REVIEW_KNOWLEDGE_QUALITY", "PDF_REVIEW_MODEL_LENGTH", "PDF_REVIEW_MODEL_EMPTY"].includes(pdfFailureCode(error))) throw error;
  }

  // Retry every part of the failed region so no unread source is silently discarded.
  const parts = cleanSource(source).match(/.{1,1800}/gsu) ?? [];
  const points: KnowledgeChunk["points"] = [];
  for (const part of parts) points.push(...await read(part));
  return points;
}

@Injectable()
export class HybridEngine {
  constructor(readonly store: HybridStore) {}

  private operationFingerprint(hashes: string[], options: PdfReviewOptions, actor: PdfActor) {
    return fingerprint({ scope: actor.scope, hashes, options: { ...options, operationKey: undefined } });
  }

  async replay(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor) {
    if (!options.operationKey) return undefined;
    const key = this.operationFingerprint(files.map(file => pdfHash(file.buffer)), options, actor);
    return (await this.store.replay(actor.userId, options.operationKey, key))?.result;
  }

  jobStatus(actor: PdfActor, key: string) {
    return this.store.jobStatus(actor.userId, actor.scope, key);
  }

  cancelJob(actor: PdfActor, key: string) {
    return this.store.cancelJob(actor.userId, actor.scope, key);
  }

  isCancelled(actor: PdfActor, key: string) {
    return this.store.isCancelled(actor.userId, actor.scope, key);
  }

  async inspect(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor, signal: AbortSignal, hashes = files.map(file => pdfHash(file.buffer))) {
    const access = await this.store.access(actor.userId);
    if (files.length > access.limits.maxFiles) throw pdfReviewError("FILES", "The selected PDFs exceed your plan's file limit.");
    if (new Set(hashes).size !== hashes.length) throw pdfReviewError("DUPLICATE_SELECTION", "Select each distinct PDF once.", 422);
    const documents = [];
    let totalPages = 0;
    for (const [index, file] of files.entries()) {
      const id = `${actor.userId}:${hashes[index]}:${HYBRID_VERSION}`;
      const cached = await this.store.documents.findOne({ _id: id, ownerId: actor.userId }).lean();
      const pages = cached?.totalPages ?? await reviewPdfPageCount(file.buffer, signal);
      if ((options.startPage ?? 1) > (options.endPage ?? pages) || (options.endPage ?? pages) > pages) throw pdfReviewError("PAGE_RANGE", "Choose a valid range within the PDF.");
      totalPages += pages;
      documents.push({ id, hash: hashes[index]!, pages, chunks: cached?.chunkCount, coveredPages: cached?.coveredPages?.length ?? 0,
        cached: cached?.state === "ready" && !!cached.chunkCount });
    }
    if (totalPages > access.limits.maxPages) throw pdfReviewError("PAGES", "The combined PDF page count exceeds your plan's limit.", 422);
    if (options.count < files.length) throw pdfReviewError("FILE_COVERAGE", "Request at least one item per PDF.", 422);
    return { access, documents, totalPages };
  }

  private async quote(inspection: Awaited<ReturnType<HybridEngine["inspect"]>>, options: PdfReviewOptions, actor: PdfActor) {
    const pricing = lessonPricing();
    const { language, count, startPage, endPage, requirements, activityType } = options;
    const resultKey = fingerprint({ scope: actor.scope, hashes: inspection.documents.map(doc => doc.hash), knowledge: HYBRID_VERSION,
      validation: PDF_RESULT_VALIDATION_VERSION, pricing, vision: process.env.PDF_REVIEW_AI_VISION === "1",
      options: { language, count, startPage: startPage ?? 1, endPage, requirements: requirements?.trim() ?? "", activityType: activityType ?? "quiz" } });
    const reusable = await Promise.all(inspection.documents.map(async doc => doc.cached &&
      (await this.store.chunks.countDocuments({ documentId: doc.id, ownerId: actor.userId })) === doc.chunks));
    const result = !options.revision && reusable.every(Boolean) ? (await this.store.cachedResult(actor.userId, resultKey))?.result as
      { credits?: { uncached?: number } } | undefined : undefined;
    const reusedDocuments = reusable.filter(Boolean).length;
    const cacheStatus: LessonCacheStatus = result ? "result" : reusedDocuments === inspection.documents.length ? "knowledge" : reusedDocuments ? "partial" : "miss";
    const processing = inspection.documents.reduce((sum, doc, index) => sum + (reusable[index] ? 0 : doc.pages), 0)
      * processingPrice(pricing, { analyzed: true, ocr: true, newChars: 20_000 });
    const generation = result ? 0 : generationPrice(pricing, options);
    const savings = result ? Math.max(0, (result.credits?.uncached ?? pricing.service) - pricing.service)
      : inspection.documents.reduce((sum, doc, index) => sum + (reusable[index] ? doc.coveredPages * pricing.page : 0), 0);
    return { resultKey, result, pricing, reusedDocuments, charge: { cacheStatus, estimate: pricing.service + processing + generation,
      service: pricing.service, processing, generation, savings } satisfies LessonCharge };
  }

  async estimate(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor, signal: AbortSignal) {
    const inspection = await this.inspect(files, options, actor, signal);
    const { charge, reusedDocuments } = await this.quote(inspection, options, actor);
    const balance = await this.store.entitlement(actor.userId);
    return { enabled: balance.enabled, limits: inspection.access.limits, totalPages: inspection.totalPages, reusedDocuments, unit: "milli-credit",
      pricingVersion: CREDIT_PRICING_VERSION, cacheStatus: charge.cacheStatus, savings: charge.savings,
      estimate: { minimum: charge.service + charge.generation, maximum: charge.estimate },
      remainingAfterMaximum: Math.max(0, balance.available - charge.estimate),
      canReserve: balance.enabled && !balance.frozen && balance.available >= charge.estimate, balance };
  }

  async run<Result extends object>(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor, signal: AbortSignal,
      progress: ((event: PdfReviewProgress) => void) | undefined, generate: (execution: HybridExecution) => Promise<Result>) {
    if (!options.operationKey || !Number.isSafeInteger(options.maxCredits) || options.maxCredits! < 1 || options.maxCredits! > 100_000_000) throw pdfReviewError("CREDIT_APPROVAL", "Estimate and approve a credit ceiling before generation.", 422);
    signal.throwIfAborted();
    const hashes = files.map(file => pdfHash(file.buffer));
    const key = this.operationFingerprint(hashes, options, actor);
    const replay = await this.store.replay(actor.userId, options.operationKey, key);
    if (replay?.result) return replay.result as Result;
    const inspection = await this.inspect(files, options, actor, signal, hashes);
    const quote = await this.quote(inspection, options, actor);
    const charge = quote.charge;
    if (charge.estimate > options.maxCredits!) throw pdfReviewError("CREDIT_ESTIMATE_EXCEEDED", "The estimate changed. Review the new credit ceiling.", 409);
    const job = await this.store.reserve(actor.userId, options.operationKey, key, charge.estimate, inspection.documents.map(doc => doc.id), inspection.totalPages,
      { requestId: actor.requestId, scope: actor.scope, resultKey: quote.resultKey, plan: inspection.access.plan,
        feature: options.revision === "question" ? "pdf_edit_question" : options.revision === "review" ? "pdf_regenerate"
          : actor.scope.startsWith("challenge:") ? "challenge_pdf" : "lesson_pdf", pricing: charge });
    if (job.state === "completed") return job.result! as Result;
    const usage = emptyUsage(); const billable = emptyUsage(); let chargeable = true;
    const started = Date.now();
    const calls: ProviderCall[] = [];
    const metrics = { model: KNOWLEDGE_MODEL, retries: 0, reusedDocuments: quote.reusedDocuments,
      processedDocuments: 0, extractionMs: 0, generationMs: 0, calls, callsOmitted: 0,
      sourcePages: 0, requested: options.count, verified: 0,
      route: quote.result ? "result_cache" : "qwen", fallbackReason: undefined as string | undefined };
    const record = (call: ProviderCall) => { if (calls.length < 200) calls.push(call); else metrics.callsOmitted++; };
    const meter = (delta: Partial<AiUsage>) => { for (const name of Object.keys(delta) as (keyof AiUsage)[]) {
      usage[name] += delta[name]!; if (chargeable) billable[name] += delta[name]!;
    } };
    const sendSettledBalance = async () => {
      if (!progress) return;
      try { progress({ type: "balance", balance: await this.store.entitlement(actor.userId) }); }
      catch { /* Entitlement refresh must not change an already settled outcome. */ }
    };
    try {
      if (progress) progress({ type: "reservation", balance: await this.store.entitlement(actor.userId) });
      if (quote.result) {
        metrics.verified = options.count;
        const output = { ...quote.result, credits: { committed: charge.service, released: 0, ...charge,
          uncached: charge.service + charge.savings, unit: "milli-credit", pricingVersion: CREDIT_PRICING_VERSION } };
        signal.throwIfAborted();
        if (!await this.store.settle(job._id, charge.service, usage, billable, output, metrics, undefined, charge)) throw pdfReviewError("JOB_EXPIRED", "This generation reservation has expired.", 409);
        await sendSettledBalance();
        return output as unknown as Result;
      }
      const { model, ocr } = await loadPdfReviewModels(signal, record);
      metrics.model = model.upstreamModel ?? model.model;
      const local = (body: object, stage: ProviderCall["stage"]) => completion(model, body, signal, undefined,
        tokens => meter({ localTokens: tokens }), { stage, record });
      const complete = (body: object) => local(body, "validation");
      const readers = createImageReaders(model, ocr, signal, tokens => meter({ localTokens: tokens }), record);
      const prepared: PreparedSources = { pages: [], documents: [] };
      const chunks: KnowledgeChunk[] = [];
      let offset = 0;
      let actualProcessing = 0;
      let uncachedProcessing = 0;
      let reusedChunks = 0;
      for (const [fileIndex, file] of files.entries()) {
        const document = inspection.documents[fileIndex]!;
        let saved = await this.store.chunks.find({ documentId: document.id, ownerId: actor.userId }).sort({ page: 1, _id: 1 }).lean<KnowledgeChunk[]>();
        if (document.cached && saved.length !== document.chunks) {
          await this.store.documents.updateOne({ _id: document.id, state: "ready" }, { $set: { state: "error" } });
          throw pdfReviewError("KNOWLEDGE_COVERAGE", "Cached knowledge is incomplete and needs reprocessing.", 422);
        }
        if (!document.cached) {
          metrics.processedDocuments++;
          const lease = randomUUID();
          const now = new Date();
          try {
            await this.store.documents.updateOne({ _id: document.id }, { $setOnInsert: { ownerId: actor.userId, hash: document.hash,
              version: HYBRID_VERSION, model: KNOWLEDGE_MODEL, totalPages: document.pages, state: "error", createdAt: now, lastUsedAt: now, everReferenced: false } }, { upsert: true });
          } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
          const lock = await this.store.documents.findOneAndUpdate({ _id: document.id, state: { $ne: "ready" },
            $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }] },
            { $set: { state: "processing", lease, leaseUntil: job.leaseUntil, lastUsedAt: now }, $unset: { orphanedAt: 1 } }, { returnDocument: "after" });
          if (!lock) throw pdfReviewError("KNOWLEDGE_BUSY", "This document is already being processed. Retry after it finishes.", 409);
          try {
            const source = await extractReviewPages(file.buffer, {}, signal, { ...readers, requireCoverage: true, ocrLimit: document.pages, visualLimit: document.pages,
              onPage: event => progress?.({ type: "page", fileIndex, ...event }) });
            if (!source.pages.length || source.unreadVisualPages.length) throw pdfReviewError("KNOWLEDGE_COVERAGE", "Some PDF regions need review before complete knowledge extraction.", 422);
            const extracted: KnowledgeChunk[] = [];
            for (const page of source.pages) {
              if (page.method === "ocr") meter({ ocrPages: 1 });
              // Preserve every source region in bounded chunks instead of truncating the PDF.
              const parts = page.text.match(/[\s\S]{1,5000}/gu) ?? [""];
              let newChars = 0;
              for (const [index, text] of parts.entries()) {
                const id = `${document.id}:${page.page}:${index}`;
                const cached = saved.find(chunk => chunk._id === id && chunk.text === text);
                if (cached && cached.visual === page.visual) { extracted.push(cached); reusedChunks++; continue; }
                const evidence = [text, page.visual].filter(Boolean).join("\n");
                newChars += Math.max(1, text.length);
                const points = await extractKnowledge(evidence, body => local(body, "knowledge"), signal);
                const chunk: KnowledgeChunk = { _id: id, documentId: document.id, ownerId: actor.userId, page: page.page, text,
                  method: page.method, ...(page.visual ? { visual: page.visual } : {}), points };
                await this.store.chunks.replaceOne({ _id: id, ownerId: actor.userId }, chunk, { upsert: true, runValidators: true });
                extracted.push(chunk);
              }
              actualProcessing += processingPrice(quote.pricing, { analyzed: true, ocr: page.method === "ocr", newChars });
            }
            signal.throwIfAborted();
            const accepted = await this.store.documents.updateOne({ _id: document.id, lease, leaseUntil: { $gt: new Date() } },
              { $set: { state: "ready", lastUsedAt: new Date(), chunkCount: extracted.length, coveredPages: [...new Set(extracted.map(chunk => chunk.page))] }, $unset: { lease: 1, leaseUntil: 1, orphanedAt: 1 } });
            if (!accepted.modifiedCount) throw pdfReviewError("KNOWLEDGE_LEASE", "Knowledge processing expired safely.", 409);
            saved = extracted;
          } catch (error) {
            await this.store.documents.updateOne({ _id: document.id, lease }, { $set: { state: "error" }, $unset: { lease: 1, leaseUntil: 1 } });
            throw error;
          }
        }
        if (!saved.length) throw pdfReviewError("KNOWLEDGE_MISSING", "Cached language knowledge is unavailable.", 422);
        await this.store.documents.updateOne({ _id: document.id, state: "ready" }, { $set: { lastUsedAt: new Date() }, $unset: { orphanedAt: 1 } });
        const measuredPages = new Map<number, { ocr: boolean; newChars: number; analyzed: true }>();
        const firstSource = prepared.pages.length;
        for (const chunk of saved) {
          const measured = measuredPages.get(chunk.page) ?? { ocr: false, newChars: 0, analyzed: true };
          measured.ocr ||= chunk.method === "ocr";
          measured.newChars += Math.max(1, chunk.text.length);
          measuredPages.set(chunk.page, measured);
          if (!chunk.points.length || chunk.page < (options.startPage ?? 1) || chunk.page > (options.endPage ?? document.pages)) continue;
          prepared.pages.push({ page: chunk.page, text: chunk.visual ? `Image observations: ${chunk.visual}\nPage text: ${chunk.text}` : chunk.text,
            knowledge: chunk.points.map(point => point.point),
            fileIndex, sourceId: ++offset, method: chunk.method, ...(chunk.visual ? { visual: chunk.visual } : {}) });
          chunks.push(chunk);
        }
        if (prepared.pages.length === firstSource) throw pdfReviewError("NO_ACTIVITY_SOURCE", "Each PDF needs language learning content in the selected page range.", 422);
        for (const page of measuredPages.values()) uncachedProcessing += processingPrice(quote.pricing, page);
        prepared.documents.push({ fileIndex, skippedPages: [], ocrPages: saved.filter(chunk => chunk.method === "ocr").map(chunk => chunk.page),
          visualPages: saved.filter(chunk => chunk.visual).map(chunk => chunk.page), unreadVisualPages: [] });
      }
      metrics.extractionMs = Date.now() - started;
      metrics.sourcePages = new Set(prepared.pages.map(page => `${page.fileIndex}:${page.page}`)).size;
      const generationStarted = Date.now();
      let useGemini = geminiEligible(actor.userId, hashes);
      if (useGemini) metrics.route = "gemini_then_qwen_validation";
      const result = await generate({ prepared, complete,
        draft: async body => {
          if (useGemini) try {
            assertHybridTrial(actor.userId, hashes);
            return await geminiCompletion(body, signal, (model, tokens) => this.store.reserveQuota(model, tokens), meter, record);
          } catch (error) {
            signal.throwIfAborted();
            const reason = pdfFailureCode(error);
            if (!/^PDF_REVIEW_(?:PROVIDER_|CONFIGURATION|TOKEN_BUDGET|SECURITY_GATE|EXTERNAL_DISABLED)/u.test(reason)) throw error;
            useGemini = false;
            metrics.route = "qwen_fallback";
            metrics.fallbackReason = reason;
          }
          return local(body, "draft");
        },
        retry: () => { chargeable = false; metrics.retries++; } });
      metrics.generationMs = Date.now() - generationStarted;
      // Bind model source references to server-owned knowledge IDs, never accept IDs from a model.
      const data = result as Result & { questions?: { sourcePage: number; sourceFileIndex?: number; sourceQuote?: string; knowledgeId?: string }[]; activity?: { units: { sourcePage: number; sourceFileIndex: number; knowledgeId?: string; sourceQuote?: string }[] } };
      for (const unit of data.questions ?? data.activity?.units ?? []) {
        const document = inspection.documents[unit.sourceFileIndex ?? 0];
        const chunk = chunks.find(chunk => chunk.documentId === document?.id && chunk.page === unit.sourcePage &&
          (!unit.sourceQuote || cleanSource([chunk.text, chunk.visual].filter(Boolean).join("\n")).includes(cleanSource(unit.sourceQuote))));
        if (!chunk) throw pdfReviewError("KNOWLEDGE_REFERENCE", "The generated material has an invalid source reference.", 422);
        unit.knowledgeId = chunk._id;
      }
      metrics.verified = (data.questions ?? data.activity?.units ?? []).length;
      signal.throwIfAborted();
      const pricing: LessonCharge = { ...charge, processing: actualProcessing, savings: Math.max(0, uncachedProcessing - actualProcessing),
        cacheStatus: charge.cacheStatus === "miss" && reusedChunks > 0 ? "partial" : charge.cacheStatus };
      const committed = pricing.service + pricing.processing + pricing.generation;
      const output = { ...result, credits: { committed, released: job.reserved - committed, ...pricing,
        uncached: committed + pricing.savings, unit: "milli-credit", pricingVersion: CREDIT_PRICING_VERSION } };
      if (!await this.store.settle(job._id, committed, usage, billable, output, metrics, undefined, pricing)) throw pdfReviewError("JOB_EXPIRED", "This generation reservation has expired.", 409);
      await sendSettledBalance();
      return output;
    } catch (error) {
      await this.store.settle(job._id, 0, usage, billable, undefined, metrics, signal.aborted ? "CANCELLED" : pdfFailureCode(error));
      await sendSettledBalance();
      throw error;
    }
  }
}
