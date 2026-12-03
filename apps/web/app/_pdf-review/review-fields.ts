import type { PdfReviewQuestion } from "./pdf-review-api";

export const fieldClass = "block min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-base font-normal text-ink disabled:bg-lavender/60 disabled:text-ink-muted";
export const labelClass = "grid min-w-0 gap-1.5 text-sm font-semibold";

export type ReviewQuestion = Omit<PdfReviewQuestion, "correctAnswer"> & { answerIndex: number; keep: boolean; pdfImage?: string };

export function hasDistinctOptions(options: string[]) {
  return options.every(Boolean) && new Set(options.map(option => option.normalize("NFC").toLowerCase())).size === options.length;
}
