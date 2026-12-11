import type { PdfPageProgress, ReviewPage } from "./pdf-review-document.js";
import type { ActivityType } from "../lessons/schemas/activity.schema.js";
import type { HybridStore } from "./hybrid-store.js";

export interface PdfReviewOptions {
  language: "vi" | "en";
  count: number;
  startPage?: number;
  endPage?: number;
  requirements?: string;
  activityType?: ActivityType;
  operationKey?: string;
  maxCredits?: number;
  revision?: "review" | "question";
}

export type PdfFile = { buffer: Buffer };
export type SourcePage = ReviewPage & { fileIndex: number; sourceId: number; knowledge?: string[] };

export type PdfReviewProgress =
  | { type: "reservation"; balance: Awaited<ReturnType<HybridStore["entitlement"]>> }
  | { type: "balance"; balance: Awaited<ReturnType<HybridStore["entitlement"]>> }
  | ({ type: "page"; fileIndex: number } & PdfPageProgress)
  | { type: "batch"; batch: number; total: number; firstPage: number; lastPage: number; questions: number; sources: { fileIndex: number; firstPage: number; lastPage: number }[] }
  | { type: "check"; batch: number; total: number; reviewed: number; accepted?: number }
  | { type: "question"; index: number; page: number; fileIndex: number; prompt: string; explanation: string };
