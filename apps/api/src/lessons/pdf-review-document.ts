import { HttpException } from "@nestjs/common";
import { fileURLToPath } from "node:url";

export const PDF_REVIEW_MAX_BYTES = 25 * 1024 * 1024;
export const PDF_REVIEW_MAX_QUESTIONS = 50;
export const PDF_REVIEW_MAX_READING_CHARS = 18_000;
const OCR_MAX_EDGE = 1_800;

export interface ReviewPage {
  page: number;
  text: string;
  method: "text" | "ocr";
  visual?: string;
}

export function pdfReviewError(code: string, message: string, status = 400) {
  return new HttpException({ code: `PDF_REVIEW_${code}`, message }, status);
}

export function cleanSource(value: string) {
  return value.normalize("NFC").replace(/\u00ad/gu, "").replace(/\s+/gu, " ").trim();
}

interface PdfCanvasFactory {
  create(width: number, height: number): {
    canvas: HTMLCanvasElement & { toBuffer(type: "image/jpeg", quality: number): Buffer };
  };
  destroy(target: { canvas: HTMLCanvasElement }): void;
}

export function validateReviewPdf(file: { buffer: Buffer } | undefined): asserts file is { buffer: Buffer } {
  if (!file?.buffer.length || !/^%PDF-[12]\.[0-9]/u.test(file.buffer.subarray(0, 8).toString("ascii"))) {
    throw pdfReviewError("INVALID", "Upload a valid PDF file.");
  }
  if (file.buffer.length > PDF_REVIEW_MAX_BYTES) throw pdfReviewError("SIZE", "The PDF exceeds 25 MiB.", 413);
}

type PdfDocument = import("pdfjs-dist/legacy/build/pdf.mjs").PDFDocumentProxy;
type PdfPage = import("pdfjs-dist/legacy/build/pdf.mjs").PDFPageProxy;

async function withReviewPdf<Result>(
  bytes: Buffer,
  signal: AbortSignal,
  read: (document: PdfDocument) => Promise<Result>,
) {
  signal.throwIfAborted();
  const { getDocument, VerbosityLevel } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  signal.throwIfAborted();
  const assets = new URL("../../", import.meta.resolve("pdfjs-dist/legacy/build/pdf.mjs"));
  const assetPath = (directory: string) => fileURLToPath(new URL(directory, assets)).replaceAll("\\", "/");
  const task = getDocument({
    data: new Uint8Array(bytes),
    cMapUrl: assetPath("cmaps/"),
    standardFontDataUrl: assetPath("standard_fonts/"),
    wasmUrl: assetPath("wasm/"),
    useWorkerFetch: false,
    enableXfa: false,
    stopAtErrors: false,
    maxImageSize: 16_000_000,
    canvasMaxAreaInBytes: 16_000_000,
    verbosity: VerbosityLevel.ERRORS,
  });
  const cancel = () => { void task.destroy().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const doc = await task.promise;
    signal.throwIfAborted();
    return await read(doc);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof HttpException) throw error;
    if (error instanceof Error && error.name === "PasswordException") {
      throw pdfReviewError("PASSWORD", "Upload a copy of the PDF without password protection.");
    }
    throw pdfReviewError("INVALID", "The PDF could not be read.");
  } finally {
    signal.removeEventListener("abort", cancel);
    await task.destroy().catch(() => undefined);
  }
}

async function rasterPage(doc: PdfDocument, page: PdfPage) {
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, OCR_MAX_EDGE / Math.max(original.width, original.height)) });
  const factory = doc.canvasFactory as PdfCanvasFactory;
  const target = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    await page.render({ canvas: target.canvas, viewport }).promise;
    return target.canvas.toBuffer("image/jpeg", 86);
  } finally {
    factory.destroy(target);
  }
}

export async function renderReviewPage(file: { buffer: Buffer } | undefined, number: number, signal: AbortSignal) {
  validateReviewPdf(file);
  return withReviewPdf(file.buffer, signal, async doc => {
    if (!Number.isSafeInteger(number) || number < 1 || number > doc.numPages) {
      throw pdfReviewError("PAGE_RANGE", "Choose a valid page within the PDF.");
    }
    return rasterPage(doc, await doc.getPage(number));
  });
}

export interface PdfPageProgress {
  page: number;
  processed: number;
  total: number;
  stage: "read" | "ocr" | "image" | "image-skipped" | "skipped";
}

export async function extractReviewPages(
  bytes: Buffer,
  range: { startPage?: number; endPage?: number },
  signal: AbortSignal,
  recognize?: (image: Buffer) => Promise<string>,
  onPage?: (progress: PdfPageProgress) => void,
  inspectImage?: (image: Buffer, signal: AbortSignal) => Promise<string>,
) {
  return withReviewPdf(bytes, signal, async doc => {
    const first = range.startPage ?? 1;
    const last = range.endPage ?? doc.numPages;
    if (first > last || last > doc.numPages) {
      throw pdfReviewError("PAGE_RANGE", "Choose a valid range within the PDF.");
    }
    const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pages: ReviewPage[] = [];
    const visualPages: number[] = [];
    const unreadVisualPages: number[] = [];
    const skippedPages: number[] = [];
    let ocrError: HttpException | undefined;
    for (let number = first; number <= last; number++) {
      signal.throwIfAborted();
      const page = await doc.getPage(number);
      const progress = (stage: PdfPageProgress["stage"]) => onPage?.({
        page: number, processed: number - first + (stage === "read" || stage === "skipped" ? 1 : 0), total: last - first + 1, stage,
      });
      try {
        const content = await page.getTextContent();
        signal.throwIfAborted();
        let text = content.items.flatMap(item => "str" in item ? [item.str + (item.hasEOL ? "\n" : " ")] : []).join("").trim();
        let method: ReviewPage["method"] = "text";
        const hasText = text.replace(/[^\p{L}\p{N}]/gu, "").length >= 12;
        const operators = (recognize || inspectImage) && hasText ? (await page.getOperatorList()).fnArray : [];
        signal.throwIfAborted();
        const hasImage = operators.some(op => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject ||
          op === OPS.paintImageXObjectRepeat || op === OPS.paintInlineImageXObjectGroup);
        const hasDrawing = operators.filter(op => op === OPS.constructPath).length >= 6;
        const needsOcr = Boolean(recognize && (!hasText || hasImage) && ocrError?.getStatus() !== 503);
        const needsVision = Boolean(inspectImage && (hasImage || hasDrawing || !hasText));
        const image = needsOcr || needsVision ? await rasterPage(doc, page) : null;
        if (needsOcr && recognize && image) {
          progress("ocr");
          try {
            const recognized = (await recognize(image)).trim();
            if (!hasText) { text = recognized; method = "ocr"; }
            else if (recognized && !cleanSource(text).includes(cleanSource(recognized))) {
              const existing = cleanSource(text);
              const extraLines = recognized.split(/\r?\n/u).map(line => line.trim()).filter(line => line && !existing.includes(cleanSource(line)));
              if (extraLines.length) { text += "\n" + extraLines.join("\n"); method = "ocr"; }
            }
          } catch (error) {
            signal.throwIfAborted();
            if (!(error instanceof HttpException)) throw error;
            ocrError = error;
          }
        }
        let visual: string | undefined;
        if (needsVision && image && inspectImage) {
          progress("image");
          try {
            const description = cleanSource(await inspectImage(image, signal)).slice(0, 1800);
            if (description && description !== "NONE") { visual = description; visualPages.push(number); }
          } catch (error) {
            signal.throwIfAborted();
            if (!(error instanceof HttpException)) throw error;
            unreadVisualPages.push(number);
            progress("image-skipped");
          }
        }
        if (!visual && text.replace(/[^\p{L}\p{N}]/gu, "").length < 12) {
          skippedPages.push(number);
          progress("skipped");
          continue;
        }
        pages.push({ page: number, text, method, ...(visual ? { visual } : {}) });
        progress("read");
      } finally {
        page.cleanup();
      }
    }
    if (pages.length === 0) {
      if (ocrError) throw ocrError;
      throw pdfReviewError(recognize ? "NO_TEXT" : "OCR_REQUIRED", "No readable text in this page range.", 422);
    }
    return { pages, skippedPages, visualPages, unreadVisualPages };
  });
}
