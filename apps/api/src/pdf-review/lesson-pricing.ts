import { numberSetting } from "../billing/plan-catalog.js";
import type { PdfReviewOptions } from "./pdf-review-types.js";

export const CREDIT_PRICING_VERSION = "lesson-service-1";
export type LessonCacheStatus = "miss" | "partial" | "knowledge" | "result";

export function lessonPricing() {
  // All amounts are in milli-credits. These rates do not change plan allowances.
  return {
    service: Math.max(1, numberSetting("PDF_PRICE_SERVICE_MILLI", 2_000, 100_000)),
    page: numberSetting("PDF_PRICE_PAGE_MILLI", 350, 10_000),
    ocr: numberSetting("PDF_PRICE_OCR_PAGE_MILLI", 700, 10_000),
    text: numberSetting("PDF_PRICE_TEXT_BLOCK_MILLI", 100, 1_000),
    unit: numberSetting("PDF_PRICE_GENERATION_UNIT_MILLI", 1_500, 100_000),
  };
}

export function processingPrice(pricing: ReturnType<typeof lessonPricing>, page: { ocr?: boolean; newChars: number; analyzed: boolean }) {
  return (page.analyzed ? pricing.page + (page.ocr ? pricing.ocr : 0) : 0)
    + Math.min(4, Math.ceil(page.newChars / 5_000)) * pricing.text;
}

export function generationPrice(pricing: ReturnType<typeof lessonPricing>, options: Pick<PdfReviewOptions, "activityType" | "count">) {
  const weight = options.activityType === undefined || options.activityType === "quiz" ? 2 : 1;
  return pricing.unit * options.count * weight;
}
