import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { HybridStore, type KnowledgeChunk } from "./hybrid-store.js";
import { completion, createImageReaders, loadPdfReviewModels } from "./ai-service-client.js";
import { cleanSource, extractReviewPages, pdfReviewError, reviewPdfPageCount } from "./pdf-review-document.js";
import { assertHybridTrial, assertSafeText, emptyUsage, fingerprint, HYBRID_VERSION, hybridAvailableForUser, KNOWLEDGE_MODEL, pdfHash, usageCredits, type AiUsage } from "./hybrid-policy.js";
import { knowledgePrompt } from "./hybrid-prompts.js";
import { geminiCompletion, geminiConfiguration } from "./gemini-provider.js";
import type { PdfFile, PdfReviewOptions, PdfReviewProgress } from "./pdf-review-types.js";

export type PdfActor = { userId: string; scope: string };
export type PreparedSources = Awaited<ReturnType<typeof import("./read-sources.js").readSources>>;
export type HybridExecution = { prepared: PreparedSources; complete: (body: object) => Promise<string>; draft: (body: object) => Promise<string>; retry: () => void };

export function parseKnowledge(content: string, source: string) {
  try {
    const value = JSON.parse(content);
    if (value.complete !== true || !Array.isArray(value.items) || !value.items.length || value.items.length > 40) throw new Error();
    const points: KnowledgeChunk["points"] = value.items.map((item: { point?: unknown; quote?: unknown }) => {
      if (typeof item.point !== "string" || !item.point.trim() || item.point.length > 700 || typeof item.quote !== "string" ||
          cleanSource(item.quote).length < 2 || item.quote.length > 1200 || !cleanSource(source).includes(cleanSource(item.quote))) throw new Error();
      return { point: item.point.trim(), quote: item.quote.trim() };
    });
    return points;
  } catch { throw pdfReviewError("KNOWLEDGE_QUALITY", "Language knowledge could not be grounded completely in the source.", 422); }
}

@Injectable()
export class HybridEngine {
  constructor(readonly store: HybridStore) {}

  async inspect(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor, signal: AbortSignal, hashes = files.map(file => pdfHash(file.buffer))) {
    const access = await this.store.access(actor.userId);
    if (files.length > access.limits.maxFiles) throw pdfReviewError("FILES", "The selected PDFs exceed your plan's file limit.");
    if (new Set(hashes).size !== hashes.length) throw pdfReviewError("DUPLICATE_SELECTION", "Select each distinct PDF once.", 422);
    const documents = [];
    let totalPages = 0;
    for (const [index, file] of files.entries()) {
      const id = `${actor.userId}:${hashes[index]}:${HYBRID_VERSION}`;
      const cached = await this.store.documents.findById(id).lean();
      const pages = cached?.totalPages ?? await reviewPdfPageCount(file.buffer, signal);
      if ((options.startPage ?? 1) > (options.endPage ?? pages) || (options.endPage ?? pages) > pages) throw pdfReviewError("PAGE_RANGE", "Choose a valid range within the PDF.");
      totalPages += pages;
      documents.push({ id, hash: hashes[index]!, pages, chunks: cached?.chunkCount, cached: cached?.state === "ready" && !!cached.chunkCount });
    }
    if (totalPages > access.limits.maxPages) throw pdfReviewError("PAGES", "The combined PDF page count exceeds your plan's limit.", 422);
    if (options.count < files.length) throw pdfReviewError("FILE_COVERAGE", "Request at least one item per PDF.", 422);
    return { access, documents, totalPages };
  }

  async estimate(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor, signal: AbortSignal) {
    const hashes = files.map(file => pdfHash(file.buffer));
    if (hybridAvailableForUser(actor.userId)) assertHybridTrial(actor.userId, hashes);
    const inspection = await this.inspect(files, options, actor, signal, hashes);
    const reusable = await Promise.all(inspection.documents.map(async doc => doc.cached &&
      (await this.store.chunks.countDocuments({ documentId: doc.id, ownerId: actor.userId })) === doc.chunks));
    return { limits: inspection.access.limits, totalPages: inspection.totalPages,
      reusedDocuments: reusable.filter(Boolean).length, unit: "milli-credit", benchmark: true,
      // Conservative reservation; settlement uses measured tokens and never charges internal repair.
      estimate: { minimum: 0, maximum: inspection.documents.reduce((sum, doc, index) => sum + (reusable[index] ? 0 : doc.pages), 0) * 12_000 + options.count * 8_000 },
      balance: await this.store.entitlement(actor.userId) };
  }

  async run<Result extends object>(files: PdfFile[], options: PdfReviewOptions, actor: PdfActor, signal: AbortSignal,
      progress: ((event: PdfReviewProgress) => void) | undefined, generate: (execution: HybridExecution) => Promise<Result>) {
    if (!options.operationKey || !Number.isSafeInteger(options.maxCredits) || options.maxCredits! < 1 || options.maxCredits! > 100_000_000) throw pdfReviewError("CREDIT_APPROVAL", "Estimate and approve a credit ceiling before generation.", 422);
    signal.throwIfAborted();
    const hashes = files.map(file => pdfHash(file.buffer));
    const key = fingerprint({ scope: actor.scope, hashes, options: { ...options, operationKey: undefined } });
    const replay = await this.store.replay(actor.userId, options.operationKey, key);
    if (replay?.result) return replay.result as Result;
    assertHybridTrial(actor.userId, hashes);
    const inspection = await this.inspect(files, options, actor, signal, hashes);
    const providerConfig = geminiConfiguration();
    assertSafeText(options.requirements ?? "");
    const job = await this.store.reserve(actor.userId, options.operationKey, key, options.maxCredits!, inspection.documents.map(doc => doc.id), inspection.totalPages);
    if (job.state === "completed") return job.result! as Result;
    const usage = emptyUsage(); const billable = emptyUsage(); let chargeable = true;
    const started = Date.now();
    const metrics = { model: providerConfig.model, retries: 0, reusedDocuments: inspection.documents.filter(doc => doc.cached).length,
      processedDocuments: inspection.documents.filter(doc => !doc.cached).length, extractionMs: 0, generationMs: 0 };
    const meter = (delta: Partial<AiUsage>) => { for (const name of Object.keys(delta) as (keyof AiUsage)[]) {
      usage[name] += delta[name]!; if (chargeable) billable[name] += delta[name]!;
    } };
    try {
      const { model, ocr } = await loadPdfReviewModels(signal);
      const complete = (body: object) => completion(model, body, signal, undefined, tokens => meter({ localTokens: tokens }));
      const readers = createImageReaders(model, ocr, signal, tokens => meter({ localTokens: tokens }));
      const prepared: PreparedSources = { pages: [], documents: [] };
      const chunks: KnowledgeChunk[] = [];
      let offset = 0;
      for (const [fileIndex, file] of files.entries()) {
        const document = inspection.documents[fileIndex]!;
        let saved = await this.store.chunks.find({ documentId: document.id }).sort({ page: 1, _id: 1 }).lean<KnowledgeChunk[]>();
        if (document.cached && saved.length !== document.chunks) {
          await this.store.documents.updateOne({ _id: document.id, state: "ready" }, { $set: { state: "error" } });
          throw pdfReviewError("KNOWLEDGE_COVERAGE", "Cached knowledge is incomplete and needs reprocessing.", 422);
        }
        if (!document.cached) {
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
              for (const [index, text] of parts.entries()) {
                const id = `${document.id}:${page.page}:${index}`;
                const cached = saved.find(chunk => chunk._id === id && chunk.text === text);
                if (cached) { extracted.push(cached); continue; }
                const evidence = [text, page.visual].filter(Boolean).join("\n");
                const points = parseKnowledge(await complete({ max_tokens: 2500, chat_template_kwargs: { enable_thinking: false },
                  response_format: { type: "json_object" }, messages: [{ role: "system", content: knowledgePrompt },
                    { role: "user", content: JSON.stringify({ source: evidence }) }] }), evidence);
                const chunk: KnowledgeChunk = { _id: id, documentId: document.id, ownerId: actor.userId, page: page.page, text,
                  method: page.method, ...(page.visual ? { visual: page.visual } : {}), points };
                await this.store.chunks.replaceOne({ _id: id, ownerId: actor.userId }, chunk, { upsert: true, runValidators: true });
                extracted.push(chunk);
              }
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
        for (const chunk of saved) {
          if (chunk.page < (options.startPage ?? 1) || chunk.page > (options.endPage ?? document.pages)) continue;
          assertSafeText(chunk.text); assertSafeText(chunk.visual ?? "");
          for (const point of chunk.points) { assertSafeText(point.point); assertSafeText(point.quote); }
          prepared.pages.push({ page: chunk.page, text: [chunk.text, chunk.visual ? `Image observations: ${chunk.visual}` : ""].filter(Boolean).join("\n"),
            knowledge: chunk.points.map(point => point.point),
            fileIndex, sourceId: ++offset, method: chunk.method, ...(chunk.visual ? { visual: chunk.visual } : {}) });
          chunks.push(chunk);
        }
        prepared.documents.push({ fileIndex, skippedPages: [], ocrPages: saved.filter(chunk => chunk.method === "ocr").map(chunk => chunk.page),
          visualPages: saved.filter(chunk => chunk.visual).map(chunk => chunk.page), unreadVisualPages: [] });
      }
      metrics.extractionMs = Date.now() - started;
      const generationStarted = Date.now();
      const result = await generate({ prepared, complete,
        draft: body => geminiCompletion(body, signal, (model, tokens) => this.store.reserveQuota(model, tokens), meter), retry: () => { chargeable = false; metrics.retries++; } });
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
      signal.throwIfAborted();
      const committed = usageCredits(billable);
      const output = { ...result, credits: { committed, released: job.reserved - committed, unit: "milli-credit", benchmark: true } };
      if (!await this.store.settle(job._id, committed, usage, billable, output, metrics)) throw pdfReviewError("JOB_EXPIRED", "This generation reservation has expired.", 409);
      return output;
    } catch (error) {
      const detail = error && typeof error === "object" && "getResponse" in error ? (error as { getResponse: () => unknown }).getResponse() as { code?: string } : undefined;
      await this.store.settle(job._id, 0, usage, billable, undefined, metrics, signal.aborted ? "CANCELLED" : detail?.code ?? "INTERNAL_FAILURE");
      throw error;
    }
  }
}
