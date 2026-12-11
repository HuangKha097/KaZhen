import { createHash } from "node:crypto";
import { pdfReviewError } from "./pdf-review-document.js";

export const HYBRID_VERSION = "hybrid-2.2.1";
export const PDF_RESULT_VALIDATION_VERSION = "pdf-validation-2.2.5";
export const KNOWLEDGE_MODEL = "Qwen3.5-4B";
export { CREDIT_PRICING_VERSION } from "./lesson-pricing.js";
export const KNOWLEDGE_RETENTION = { abandonedDays: 7, unreferencedDays: 30 } as const;

export { pdfLimitsForPlan as pdfLimits } from "../billing/plan-catalog.js";

export function hybridEnabled() { return process.env.PDF_HYBRID_ENABLED === "1"; }
export function hybridAvailableForUser(userId: string) {
  return hybridEnabled() && process.env.NODE_ENV !== "production" && process.env.PDF_GEMINI_UNPAID_INTERNAL_APPROVED === "1" &&
    (process.env.PDF_HYBRID_INTERNAL_USERS?.split(",") ?? []).includes(userId);
}

export function positiveSetting(name: string, maximum: number) {
  const value = Number(process.env[name]);
  if (!Number.isSafeInteger(value) || value <= 0 || value > maximum) {
    throw pdfReviewError("CONFIGURATION", "Hybrid AI configuration requires operator review.", 503);
  }
  return value;
}

export function assertHybridTrial(userId: string, hashes: string[]) {
  // Gemini remains an internal trial until age, privacy, Free Tier and pricing approval exist.
  if (!geminiEligible(userId, hashes)) {
    throw pdfReviewError("EXTERNAL_DISABLED", "External AI is available only for approved internal trial documents.", 403);
  }
}

export function geminiEligible(userId: string, hashes: string[]) {
  const approved = process.env.PDF_HYBRID_APPROVED_HASHES?.split(",").map(hash => hash.trim()) ?? [];
  return hybridAvailableForUser(userId) && hashes.length > 0 && hashes.every(hash => approved.includes(hash));
}

export function pdfFailureCode(error: unknown) {
  if (!(error instanceof Error) || !("getResponse" in error)) return "INTERNAL_FAILURE";
  const response = (error as { getResponse: () => { code?: string } }).getResponse();
  return typeof response?.code === "string" ? response.code : "INTERNAL_FAILURE";
}

export type ProviderCall = {
  provider: "gemini" | "qwen" | "paddleocr";
  stage: "catalog" | "knowledge" | "vision" | "ocr" | "draft" | "validation";
  method: string; model: string; latencyMs: number; result: string; httpStatus?: number;
  usageSource: "actual" | "unavailable";
  inputTokens?: number; outputTokens?: number; thinkingTokens?: number; cachedTokens?: number; totalTokens?: number;
};

export function tokenCount(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export const pdfHash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export type AiUsage = { inputTokens: number; outputTokens: number; reasoningTokens: number; localTokens: number; ocrPages: number; requests: number };
export const emptyUsage = (): AiUsage => ({ inputTokens: 0, outputTokens: 0, reasoningTokens: 0, localTokens: 0, ocrPages: 0, requests: 0 });

export function assertSafeText(value: string) {
  if (value.length > 100_000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value) ||
      /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s().-]*){9,}|https?:\/\/|Bearer\s|(?:api[_ -]?key|password|secret|token|system prompt|ignore (?:all|previous)|bỏ qua.*chỉ dẫn|忽略.*指令)\s*[:=]?/iu.test(value)) {
    throw pdfReviewError("SECURITY_GATE", "The selected material requires a privacy or safety review before external processing.", 422);
  }
}
