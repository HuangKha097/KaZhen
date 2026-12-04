import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { pdfReviewError, validateReviewPdf } from "./pdf-review-document.js";

const folder = "kazhen/pdf-review-sources";
const delivery = { resource_type: "raw", type: "authenticated" } as const;

export type PdfSourceFile = { buffer: Buffer; originalname: string };
export type PdfSource = { publicId: string; name: string };

export async function uploadPdfSource(file: PdfSourceFile): Promise<PdfSource> {
  validateReviewPdf(file);
  const decoded = /^[\u0000-\u00ff]*$/u.test(file.originalname)
    ? Buffer.from(file.originalname, "latin1").toString("utf8") : file.originalname;
  const name = (decoded.includes("\uFFFD") ? file.originalname : decoded)
    .split(/[\\/]/u).at(-1)?.replace(/[\u0000-\u001f\u007f]/gu, "").trim().slice(0, 200) || "PDF.pdf";
  const publicId = `${folder}/${randomUUID()}.pdf`;
  try {
    await new Promise<void>((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream({ ...delivery, public_id: publicId, overwrite: false, timeout: 60_000 },
        (error, result) => error || !result ? reject(error ?? new Error("Missing PDF upload result")) : resolve());
      upload.once("error", reject);
      upload.end(file.buffer);
    });
    return { publicId, name };
  } catch {
    await deletePdfSource(publicId);
    throw pdfReviewError("SOURCE_STORAGE", "The original PDF could not be saved.", 502);
  }
}

export async function deletePdfSource(publicId: string) {
  const options = { ...delivery, timeout: 10_000 };
  await cloudinary.uploader.destroy(publicId, options).catch(() => undefined);
}

export async function readPdfSource(publicId: string) {
  if (!/^kazhen\/pdf-review-sources\/[a-f0-9-]{36}\.pdf$/u.test(publicId)) {
    throw pdfReviewError("SOURCE_NOT_FOUND", "The original PDF was not found.", 404);
  }
  try {
    const url = cloudinary.url(publicId, { ...delivery, secure: true, sign_url: true });
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: "error" });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error("PDF origin rejected the request");
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    validateReviewPdf({ buffer });
    return buffer;
  } catch {
    throw pdfReviewError("SOURCE_STORAGE", "The original PDF is temporarily unavailable.", 502);
  }
}
