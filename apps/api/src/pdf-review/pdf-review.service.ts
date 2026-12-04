import { Injectable } from "@nestjs/common";
import { cleanSource, PDF_REVIEW_MAX_FILES, PDF_REVIEW_MAX_READING_CHARS, pdfReviewError, validateReviewPdf } from "./pdf-review-document.js";
import { completion, createImageReaders, loadPdfReviewModels } from "./ai-service-client.js";
import { planSourceBatches, QUESTIONS_PER_CALL } from "./source-batches.js";
import { verifyDraft, writeDraft, type VerifiedQuestion } from "./review-questions.js";
import { readSources } from "./read-sources.js";
import { generatePdfPractice } from "./pdf-practice.js";
import type { PdfFile, PdfReviewOptions, PdfReviewProgress } from "./pdf-review-types.js";

const MAX_REFILL_ROUNDS = 2;
@Injectable()
export class PdfReviewService {
  private busy = false;

  async generate(input: PdfFile | PdfFile[] | undefined, options: PdfReviewOptions, requestSignal: AbortSignal, onProgress?: (progress: PdfReviewProgress) => void) {
    const files = Array.isArray(input) ? input : input ? [input] : [];
    if (!files.length) throw pdfReviewError("INVALID", "Upload a valid PDF file.");
    if (files.length > PDF_REVIEW_MAX_FILES) throw pdfReviewError("FILES", "Upload at most three PDF files.");
    if (options.activityType === "matching" && options.count < 2) throw pdfReviewError("MATCH_COUNT", "Word matching needs at least two pairs.");
    if (options.count < files.length) throw pdfReviewError("FILE_COVERAGE", "Request at least one question for each PDF.", 422);
    if (files.length > 1 && (options.startPage !== undefined || options.endPage !== undefined)) {
      throw pdfReviewError("PAGE_RANGE", "Choose one PDF to specify a page range.");
    }
    for (const file of files) validateReviewPdf(file);
    if (this.busy) throw pdfReviewError("BUSY", "The local model is already processing a PDF.", 429);

    this.busy = true;
    const deadline = AbortSignal.timeout(45 * 60_000);
    const signal = AbortSignal.any([requestSignal, deadline]);
    try {
      const { model, ocr } = await loadPdfReviewModels(signal);
      const complete = (prompt: object) => completion(model, prompt, signal);
      const { pages: preparedPages, documents } = await readSources(files, options, signal, createImageReaders(model, ocr, signal), onProgress);
      const remainingByFile = files.map((_, index) => Math.floor(options.count / files.length) + Number(index < options.count % files.length));
      const { skippedPages, ocrPages, visualPages, unreadVisualPages } = documents[0]!;
      const sourceDetails = { skippedPages, ocrPages, visualPages, unreadVisualPages, ...(documents.length > 1 ? { documents } : {}) };
      if (options.activityType && options.activityType !== "quiz") {
        const activity = await generatePdfPractice(complete, preparedPages, remainingByFile, options, options.activityType, onProgress);
        return { activity, ...sourceDetails };
      }
      const batches = planSourceBatches(preparedPages, remainingByFile, options.requirements);
      const usedPages = new Set<number>();
      const questions: VerifiedQuestion[] = [];
      const seen = new Set<string>();
      const summaries: string[] = [];
      const requirements = options.requirements?.trim() || null;
      const language = options.language === "vi" ? "Vietnamese" : "English";
      let refillRounds = 0;
      for (let index = 0; questions.length < options.count; index++) {
        if (index === batches.length) {
          if (refillRounds >= MAX_REFILL_ROUNDS) break;
          batches.push(...planSourceBatches(preparedPages, remainingByFile, options.requirements, usedPages));
          refillRounds++;
        }
        const { pages, quotas } = batches[index]!;
        const questionsPerBatch = quotas.reduce((sum, quota) => sum + quota, 0);
        const totalBatches = batches.length;
        const spans = new Map<number, { fileIndex: number; firstPage: number; lastPage: number }>();
        for (const page of pages) {
          usedPages.add(page.sourceId);
          const span = spans.get(page.fileIndex);
          if (span) span.lastPage = page.page;
          else spans.set(page.fileIndex, { fileIndex: page.fileIndex, firstPage: page.page, lastPage: page.page });
        }
        onProgress?.({ type: "batch", batch: index + 1, total: totalBatches,
          firstPage: pages[0]!.page, lastPage: pages.at(-1)!.page, questions: questionsPerBatch, sources: [...spans.values()] });
        const source = pages.map(({ sourceId, text, fileIndex, page }) => ({ page: sourceId, text, document: fileIndex + 1,
          ...(files.length > 1 ? { physicalPage: page } : {}) }));
        const documentQuotas = quotas.flatMap((count, index) => count ? [{ document: index + 1, count }] : []);
        const backupDocuments = !refillRounds && documentQuotas.length > 1 && questionsPerBatch < QUESTIONS_PER_CALL
          ? [documentQuotas.reduce((smallest, target) => target.count < smallest.count ? target : smallest).document]
          : [];
        const draftLimit = questionsPerBatch + backupDocuments.length;
        const context = { pages, source, requirements, language };
        const existingQuestions = refillRounds ? questions.filter(question => quotas[question.sourceFileIndex ?? 0])
          .slice(-8).map(question => question.prompt.slice(0, 140)) : undefined;
        const draft = (await writeDraft(complete, context, { documentQuotas, backupDocuments, draftLimit, existingQuestions }))
          .filter(question => !seen.has(cleanSource(question.prompt).toLowerCase()));
        const stage = { type: "check" as const, batch: index + 1, total: totalBatches, reviewed: draft.length };
        onProgress?.(stage);
        if (!draft.length) { onProgress?.({ ...stage, accepted: 0 }); continue; }
        const { checked, summary } = await verifyDraft(complete, context, draft);
        let accepted = 0;
        const batchRemaining = quotas.slice();
        for (const question of checked) {
          const key = cleanSource(question.prompt).toLowerCase();
          const fileIndex = question.sourceFileIndex ?? 0;
          if (seen.has(key) || !batchRemaining[fileIndex] || !remainingByFile[fileIndex]) continue;
          seen.add(key);
          batchRemaining[fileIndex] = batchRemaining[fileIndex]! - 1;
          remainingByFile[fileIndex] = remainingByFile[fileIndex]! - 1;
          accepted++;
          questions.push(question);
          onProgress?.({ type: "question", index: questions.length, page: question.sourcePage, fileIndex,
            prompt: question.prompt, explanation: question.explanation });
        }
        onProgress?.({ ...stage, accepted });
        if (accepted && typeof summary === "string") {
          const passage = summary.trim().slice(0, 1600);
          const revealsAnswer = /\b(?:the question|correct (?:answer|choice)|answer key|the answer|the solution|option [a-d])\b|câu hỏi|đáp án|lời giải/iu.test(passage);
          if (passage && !revealsAnswer && !source.some(page => cleanSource(page.text).includes(cleanSource(passage)))) summaries.push(passage);
        }
      }
      if (!questions.length) throw pdfReviewError("NO_QUESTIONS", "No draft questions passed source and answer checks.", 422);
      if (questions.length !== options.count) throw pdfReviewError("INCOMPLETE", "Could not verify the requested number of questions for every PDF.", 422);
      const readingText = [...new Set(summaries)].join("\n\n").slice(0, PDF_REVIEW_MAX_READING_CHARS);
      return { questions, readingText, ...sourceDetails };
    } catch (error) {
      if (signal.aborted) throw pdfReviewError("TIMEOUT", "PDF processing did not complete in time.", 504);
      throw error;
    } finally {
      this.busy = false;
    }
  }
}
