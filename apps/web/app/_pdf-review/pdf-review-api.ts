import { requestApiResponse, type ApiError } from "../api-response";
import type { ActivityKind, InteractiveKind } from "../activity-kinds";
import type { ActivityUnit } from "../lessons-api";

export interface PdfReviewQuestion {
  knowledgeId?: string;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  sourcePage: number;
  sourceFileIndex?: number;
  sourceQuote: string;
  sourceImage?: boolean;
}

type PdfCacheStatus = "miss" | "partial" | "knowledge" | "result";

export interface PdfReviewSources {
  credits?: { committed: number; released: number; unit: "milli-credit"; pricingVersion?: string; savings?: number; cacheStatus?: PdfCacheStatus };
  skippedPages: number[];
  ocrPages: number[];
  visualPages?: number[];
  unreadVisualPages?: number[];
  documents?: { fileIndex: number; skippedPages: number[]; ocrPages: number[]; visualPages: number[]; unreadVisualPages: number[] }[];
  interrupted?: boolean;
}

export type PdfPracticeUnit = ActivityUnit & { sourcePage: number; sourceFileIndex: number };
export type PdfPracticeDraft = { type: InteractiveKind; title: string; units: PdfPracticeUnit[] };
export type PdfReview = PdfReviewSources & ({ questions: PdfReviewQuestion[]; readingText: string } | { activity: PdfPracticeDraft });

export type PdfReviewProgress =
  | { type: "ready" }
  | { type: "reservation"; balance: PdfCreditEntitlement }
  | { type: "page"; page: number; processed: number; total: number; fileIndex?: number; stage: "read" | "ocr" | "image" | "image-skipped" | "skipped" }
  | { type: "batch"; batch: number; total: number; firstPage: number; lastPage: number; questions: number; sources?: { fileIndex: number; firstPage: number; lastPage: number }[] }
  | { type: "check"; batch: number; total: number; reviewed: number; accepted?: number }
  | { type: "question"; index: number; page: number; fileIndex?: number; prompt: string; explanation: string };

export type PdfCreditEntitlement = { enabled: boolean; limits: { maxFiles: number; maxPages: number; maxBytesPerFile: number };
  configured: boolean; granted: number; used: number; reserved: number; available: number; adjusted: number; period: string; frozen: boolean;
  total: number; remaining: number; frozenAmount: number; resetsAt: string | null; expiresAt: string | null; pricingVersion: string };
export type PdfEstimate = { enabled: boolean; limits: PdfCreditEntitlement["limits"]; totalPages: number; reusedDocuments: number;
  estimate: { minimum: number; maximum: number }; balance: PdfCreditEntitlement;
  pricingVersion: string; cacheStatus: PdfCacheStatus; savings: number; remainingAfterMaximum: number; canReserve: boolean };
type PdfTarget = { lessonId: string; draftVersionId: string } | { classId: string };
type PdfOptions = { language: "vi" | "en"; count: number; startPage?: string; endPage?: string; requirements?: string; activityType?: ActivityKind; operationKey?: string; maxCredits?: number;
  revision?: "review" | "question" };

function generationBody(target: PdfTarget, files: File[], options: PdfOptions) {
  const body = new FormData();
  for (const file of files) body.append("file", file);
  if ("lessonId" in target) {
    body.set("draftVersionId", target.draftVersionId);
    if (options.activityType) body.set("activityType", options.activityType);
  }
  body.set("language", options.language); body.set("count", String(options.count));
  if (options.requirements?.trim()) body.set("requirements", options.requirements.trim());
  if (options.startPage) body.set("startPage", options.startPage);
  if (options.endPage) body.set("endPage", options.endPage);
  if (options.operationKey) body.set("operationKey", options.operationKey);
  if (options.maxCredits !== undefined) body.set("maxCredits", String(options.maxCredits));
  if (options.revision) body.set("revision", options.revision);
  return body;
}
const generationEndpoint = (target: PdfTarget) => "lessonId" in target
  ? "/lessons/" + encodeURIComponent(target.lessonId) + "/pdf-review"
  : "/classes/" + encodeURIComponent(target.classId) + "/challenges/pdf-review";

export async function estimatePdfReview(token: string, target: PdfTarget, files: File[], options: PdfOptions, signal: AbortSignal): Promise<PdfEstimate> {
  return (await (await requestApiResponse(generationEndpoint(target) + "/estimate", token, { method: "POST", body: generationBody(target, files, options), signal })).json()).data;
}

export async function generatePdfReview(
  token: string,
  target: PdfTarget,
  files: File[],
  options: PdfOptions,
  signal: AbortSignal,
  onProgress: (event: PdfReviewProgress) => void,
): Promise<PdfReview> {
  const body = generationBody(target, files, options);
  const endpoint = generationEndpoint(target) + "/stream";
  const watchdog = new AbortController();
  const requestSignal = AbortSignal.any([signal, watchdog.signal]);
  let timer = setTimeout(() => watchdog.abort(), 120_000);
  try {
    const response = await requestApiResponse(endpoint, token, { method: "POST", body, signal: requestSignal });
    if (!response.body || !response.headers.get("Content-Type")?.includes("application/x-ndjson")) {
      throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    try {
      for (;;) {
        clearTimeout(timer);
        timer = setTimeout(() => watchdog.abort(), 40_000);
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        const lines = buffered.split("\n");
        buffered = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as PdfReviewProgress | { type: "heartbeat" } | { type: "result"; result: PdfReview } | ({ type: "error" } & ApiError);
          if (event.type === "result") return event.result;
          if (event.type === "error") throw event;
          if (event.type !== "heartbeat") onProgress(event);
        }
      }
      throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
    } finally {
      void reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  } catch (error) {
    if (watchdog.signal.aborted && !signal.aborted) throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 504 };
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderPdfReviewPage(token: string, lessonId: string, draftVersionId: string, file: File, page: number, signal: AbortSignal) {
  const body = new FormData();
  body.set("file", file);
  body.set("draftVersionId", draftVersionId);
  const response = await requestApiResponse(`/lessons/${lessonId}/pdf-review/pages/${page}`, token, { method: "POST", body, signal });
  return response.blob();
}
