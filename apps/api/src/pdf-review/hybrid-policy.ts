import { createHash } from "node:crypto";
import { pdfReviewError } from "./pdf-review-document.js";

export const HYBRID_VERSION = "hybrid-2.2.1";
export const KNOWLEDGE_MODEL = "Qwen3.5-4B";
export const CREDIT_PRICING_VERSION = "benchmark-1";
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
  const users = process.env.PDF_HYBRID_INTERNAL_USERS?.split(",") ?? [];
  const approved = process.env.PDF_HYBRID_APPROVED_HASHES?.split(",") ?? [];
  if (!hybridEnabled() || process.env.NODE_ENV === "production" || process.env.PDF_GEMINI_UNPAID_INTERNAL_APPROVED !== "1" || !users.includes(userId) ||
      !hashes.length || hashes.some(hash => !approved.includes(hash))) {
    throw pdfReviewError("EXTERNAL_DISABLED", "External AI is available only for approved internal trial documents.", 403);
  }
}

export const pdfHash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export type AiUsage = { inputTokens: number; outputTokens: number; reasoningTokens: number; localTokens: number; ocrPages: number; requests: number };
export const emptyUsage = (): AiUsage => ({ inputTokens: 0, outputTokens: 0, reasoningTokens: 0, localTokens: 0, ocrPages: 0, requests: 0 });

// Integer milli-credits; benchmark coefficients are not production pricing.
export function usageCredits(usage: AiUsage) {
  for (const value of Object.values(usage)) if (!Number.isSafeInteger(value) || value < 0) {
    throw pdfReviewError("METERING", "AI usage could not be verified.", 502);
  }
  return usage.inputTokens + 4 * (usage.outputTokens + usage.reasoningTokens) + Math.ceil(usage.localTokens / 4) + usage.ocrPages * 200;
}

export function assertSafeText(value: string) {
  if (value.length > 100_000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value) ||
      /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s().-]*){9,}|https?:\/\/|Bearer\s|(?:api[_ -]?key|password|secret|token|system prompt|ignore (?:all|previous)|bỏ qua.*chỉ dẫn|忽略.*指令)\s*[:=]?/iu.test(value)) {
    throw pdfReviewError("SECURITY_GATE", "The selected material requires a privacy or safety review before external processing.", 422);
  }
}
