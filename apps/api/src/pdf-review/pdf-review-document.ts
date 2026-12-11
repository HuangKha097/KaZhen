import { HttpException } from "@nestjs/common";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

export const PDF_REVIEW_MAX_BYTES = 25 * 1024 * 1024;
export const PDF_REVIEW_MAX_FILES = 3;
export const PDF_UPLOAD_MAX_FILES = 4;
export const PDF_REVIEW_MAX_QUESTIONS = 50;
export const PDF_REVIEW_MAX_READING_CHARS = 18_000;
export const PDF_REVIEW_JOB_TIMEOUT_MS = 4 * 60 * 60_000;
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

async function rasterPage(doc: PdfDocument, page: PdfPage, maxEdge = OCR_MAX_EDGE, withoutText = false) {
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, maxEdge / Math.max(original.width, original.height)) });
  const factory = doc.canvasFactory as PdfCanvasFactory;
  const target = factory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  try {
    const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const textPaint = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
    await page.render({ canvas: target.canvas, viewport,
      ...(withoutText ? { operationsFilter: (index: number, operators: { fnArray: number[] }) => !textPaint.has(operators.fnArray[index]!) } : {}),
    }).promise;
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

export async function reviewPdfPageCount(bytes: Buffer, signal: AbortSignal) {
  return withReviewPdf(bytes, signal, async doc => doc.numPages);
}

export interface PdfPageProgress {
  page: number;
  processed: number;
  total: number;
  stage: "read" | "ocr" | "image" | "image-skipped" | "skipped";
}

function spreadPages<T>(pages: T[], limit: number) {
  if (pages.length <= limit) return pages;
  if (limit === 1) return [pages[Math.floor(pages.length / 2)]!];
  return Array.from({ length: limit }, (_, index) => pages[Math.round(index * (pages.length - 1) / (limit - 1))]!);
}

const hasText = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").length >= 12;
const visualCue = /图表|图中|看图|如图|插图|图片|biểu đồ|sơ đồ|hình minh họa|bảng số liệu|diagram|chart|illustration|figure/iu;

export async function extractReviewPages(
  bytes: Buffer,
  range: { startPage?: number; endPage?: number },
  signal: AbortSignal,
  { recognize, onPage, inspectImage, ocrLimit, visualLimit, sufficientTextPages, requireCoverage }: {
    recognize?: (image: Buffer) => Promise<string>;
    onPage?: (progress: PdfPageProgress) => void;
    inspectImage?: (image: Buffer, signal: AbortSignal, mode?: "visual" | "labels") => Promise<string>;
    ocrLimit: number;
    visualLimit: number;
    sufficientTextPages?: number;
    requireCoverage?: boolean;
  },
) {
  return withReviewPdf(bytes, signal, async doc => {
    const first = range.startPage ?? 1;
    const last = range.endPage ?? doc.numPages;
    if (first > last || last > doc.numPages) {
      throw pdfReviewError("PAGE_RANGE", "Choose a valid range within the PDF.");
    }
    const pages: ReviewPage[] = [];
    const visualPages: number[] = [];
    const unreadVisualPages: number[] = [];
    const meaningfulVisualPages = new Set<number>();
    const inspectedVisualPages = new Set<number>();
    let extractedChars = 0;
    let ocrError: HttpException | undefined;
    const report = (page: number, stage: PdfPageProgress["stage"]) => onPage?.({
      page, processed: page - first + 1, total: last - first + 1, stage,
    });
    for (let number = first; number <= last; number++) {
      signal.throwIfAborted();
      const page = await doc.getPage(number);
      try {
        const content = await page.getTextContent();
        signal.throwIfAborted();
        const text = content.items.flatMap(item => "str" in item ? [item.str + (item.hasEOL ? "\n" : " ")] : []).join("").trim();
        extractedChars += text.length;
        if (text.length > 1_000_000 || extractedChars > 4_000_000) throw pdfReviewError("RESOURCE_LIMIT", "The PDF text exceeds safe processing limits.", 422);
        if (requireCoverage) {
          const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
          const operators = (await page.getOperatorList()).fnArray;
          if (operators.some(op => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject || op === OPS.paintImageXObjectRepeat || op === OPS.paintInlineImageXObjectGroup) ||
              operators.filter(op => op === OPS.constructPath).length >= 6) meaningfulVisualPages.add(number);
        }
        pages.push({ page: number, text, method: "text" });
        report(number, "read");
      } finally {
        page.cleanup();
      }
    }

    if (requireCoverage && meaningfulVisualPages.size && !inspectImage) {
      for (const page of meaningfulVisualPages) report(page, "image-skipped");
      throw pdfReviewError("VISION_REQUIRED", "Complete PDF analysis requires a configured local vision model for the illustrated pages.", 503);
    }
    const substantialText = sufficientTextPages === undefined ? 0 : new Set(pages.flatMap(page => {
      const text = cleanSource(page.text);
      return text.length >= 48 || (text.match(/\p{Script=Han}/gu)?.length ?? 0) >= 15 ? [text] : [];
    })).size;
    if (recognize && (sufficientTextPages === undefined || substantialText < sufficientTextPages)) {
      for (const source of spreadPages(pages.filter(page => !hasText(page.text)), ocrLimit)) {
        signal.throwIfAborted();
        const page = await doc.getPage(source.page);
        try {
          report(source.page, "ocr");
          const text = (await recognize(await rasterPage(doc, page, 1_500))).trim();
          if (hasText(text)) { source.text = text; source.method = "ocr"; }
        } catch (error) {
          signal.throwIfAborted();
          if (!(error instanceof HttpException)) throw error;
          ocrError = error;
          if (error.getStatus() === 503 || error.getStatus() === 504) break;
        } finally {
          page.cleanup();
        }
      }
    }

    if (inspectImage) {
      const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const eligible = pages.filter(page => requireCoverage || page.method !== "ocr");
      const preferred = spreadPages(eligible.filter(page => visualCue.test(page.text)), visualLimit);
      const preferredPages = new Set(preferred.map(page => page.page));
      const sampled = spreadPages(eligible.filter(page => !preferredPages.has(page.page)), visualLimit * 3);
      const decorativeLayers = new Set<string>();
      let attempts = 0;
      for (const source of [...preferred, ...sampled]) {
        if (attempts >= visualLimit) break;
        signal.throwIfAborted();
        const page = await doc.getPage(source.page);
        try {
          const operators = (await page.getOperatorList()).fnArray;
          signal.throwIfAborted();
          const hasImage = operators.some(op => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject ||
            op === OPS.paintImageXObjectRepeat || op === OPS.paintInlineImageXObjectGroup);
          if (!hasImage && operators.filter(op => op === OPS.constructPath).length < 6) continue;
          attempts++;
          report(source.page, "image");
          // Classify the visual layer separately so native lesson text cannot turn repeated decoration into a figure.
          const visualLayer = await rasterPage(doc, page, 960, true);
          const layer = createHash("sha256").update(visualLayer).digest("hex");
          let description = decorativeLayers.has(layer) ? "NONE"
            : cleanSource(await inspectImage(requireCoverage ? visualLayer : await rasterPage(doc, page, 960), signal)).slice(0, 950);
          if (requireCoverage && description && !/^NONE[.!]?$/iu.test(description)) {
            const labelled = await rasterPage(doc, page, 960);
            if (!labelled.equals(visualLayer)) {
              const labels = cleanSource(await inspectImage(labelled, signal, "labels"));
              if (!labels) throw pdfReviewError("VISION_OUTPUT", "The local vision model did not return a label assessment.", 502);
              // A page with useful visual evidence may have no additional native labels.
              if (!/^NONE[.!]?$/iu.test(labels) && !description.includes(labels)) {
                description = `${description.slice(0, 550)} ${labels}`.slice(0, 950);
              }
            }
          }
          if (!description) throw pdfReviewError("VISION_OUTPUT", "The local vision model did not return an assessment.", 502);
          if (/^NONE[.!]?$/iu.test(description)) decorativeLayers.add(layer);
          inspectedVisualPages.add(source.page);
          if (description && !/^NONE[.!]?$/iu.test(description)) { source.visual = description; visualPages.push(source.page); }
        } catch (error) {
          signal.throwIfAborted();
          if (!(error instanceof HttpException)) throw error;
          unreadVisualPages.push(source.page);
          report(source.page, "image-skipped");
          if (requireCoverage) throw error;
          if (error.getStatus() === 503 || error.getStatus() === 504) break;
        } finally {
          page.cleanup();
        }
      }
    }

    const skippedPages = pages.filter(page => !page.visual && !hasText(page.text)).map(page => page.page);
    if (requireCoverage) {
      for (const page of meaningfulVisualPages) if (!inspectedVisualPages.has(page)) {
        if (!unreadVisualPages.includes(page)) unreadVisualPages.push(page);
      }
    }
    for (const number of skippedPages) report(number, "skipped");
    return { pages: pages.filter(page => page.visual || hasText(page.text)), totalPages: doc.numPages,
      skippedPages, visualPages, unreadVisualPages, ocrError };
  });
}
