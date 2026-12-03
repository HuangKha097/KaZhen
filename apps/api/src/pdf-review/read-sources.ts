import type { HttpException } from "@nestjs/common";
import { extractReviewPages, pdfReviewError } from "./pdf-review-document.js";
import type { PdfFile, PdfReviewOptions, PdfReviewProgress, SourcePage } from "./pdf-review-types.js";

const OCR_PAGES_PER_REQUEST = 9;
const VISUAL_PAGES_PER_REQUEST = 6;

type ImageReaders = Pick<Parameters<typeof extractReviewPages>[3], "recognize" | "inspectImage">;

export async function readSources(files: PdfFile[], options: PdfReviewOptions, signal: AbortSignal,
    { recognize, inspectImage }: ImageReaders, onPage?: (progress: Extract<PdfReviewProgress, { type: "page" }>) => void) {
  const sourcePages: SourcePage[] = [];
  const documents: { fileIndex: number; skippedPages: number[]; ocrPages: number[]; visualPages: number[]; unreadVisualPages: number[] }[] = [];
  const asksForImages = /(?:^|[^\p{L}])(?:ocr|scan|ảnh|hình minh họa|sơ đồ|biểu đồ)(?=$|[^\p{L}])|看图|图片|图表/iu.test(options.requirements ?? "");
  const sufficientTextPages = !asksForImages && options.count <= 10 && options.startPage === undefined && options.endPage === undefined
    ? Math.max(24, options.count * 3) : undefined;
  let pageOffset = 0;
  let ocrError: HttpException | undefined;
  for (const [fileIndex, file] of files.entries()) {
    const document = await extractReviewPages(file.buffer, options, signal, {
      recognize: ocrError?.getStatus() === 503 || ocrError?.getStatus() === 504 ? undefined : recognize,
      inspectImage, onPage: page => onPage?.({ type: "page", ...page, fileIndex }),
      ocrLimit: Math.floor(OCR_PAGES_PER_REQUEST / files.length), visualLimit: Math.floor(VISUAL_PAGES_PER_REQUEST / files.length),
      sufficientTextPages,
    });
    ocrError = document.ocrError ?? ocrError;
    for (const page of document.pages) sourcePages.push({ ...page, fileIndex, sourceId: pageOffset + page.page });
    pageOffset += document.totalPages;
    documents.push({ fileIndex, skippedPages: document.skippedPages,
      ocrPages: document.pages.filter(page => page.method === "ocr").map(page => page.page),
      visualPages: document.visualPages, unreadVisualPages: document.unreadVisualPages });
  }
  if (!sourcePages.length) {
    throw ocrError ?? pdfReviewError(recognize ? "NO_TEXT" : "OCR_REQUIRED", "No readable text in the selected PDFs.", 422);
  }
  if (documents.some(document => !sourcePages.some(page => page.fileIndex === document.fileIndex))) {
    throw pdfReviewError("FILE_COVERAGE", "Each PDF must have usable source text or visual evidence.", 422);
  }
  const preparedPages = sourcePages.map(page => page.visual ? { ...page, text: "Image observations: " + page.visual + "\nPage text: " + page.text } : page);
  return { pages: preparedPages, documents };
}
