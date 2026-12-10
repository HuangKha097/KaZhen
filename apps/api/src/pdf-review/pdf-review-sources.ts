import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { v2 as cloudinary } from "cloudinary";
import { mongo, type Connection } from "mongoose";
import { PDF_REVIEW_MAX_BYTES, pdfReviewError, validateReviewPdf } from "./pdf-review-document.js";

const folder = "kazhen/pdf-review-sources";
const delivery = { resource_type: "raw", type: "authenticated" } as const;
const CLOUDINARY_MAX_BYTES = 10 * 1024 * 1024;

export type PdfSourceFile = { buffer: Buffer; originalname: string };
export type PdfSource = { publicId: string; name: string; storage?: "gridfs"; bytes?: number; sha256?: string };

function bucket(connection?: Connection) {
  if (!connection) throw new Error("PDF storage connection unavailable");
  return new mongo.GridFSBucket(connection.getClient().db(connection.name), { bucketName: "pdf_review_sources", timeoutMS: 60_000 });
}

function gridId(source: Omit<PdfSource, "name">) {
  if (!/^[a-f0-9]{24}$/u.test(source.publicId) || !Number.isSafeInteger(source.bytes) ||
      source.bytes! <= CLOUDINARY_MAX_BYTES || source.bytes! > PDF_REVIEW_MAX_BYTES || !/^[a-f0-9]{64}$/u.test(source.sha256 ?? "")) throw new Error("Invalid PDF storage metadata");
  return new mongo.ObjectId(source.publicId);
}

async function readBounded(stream: AsyncIterable<Uint8Array>, maximum: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const value of stream) {
    size += value.byteLength;
    if (size > maximum) throw new Error("PDF origin exceeds maximum size");
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, size);
}

export async function uploadPdfSource(file: PdfSourceFile, connection?: Connection): Promise<PdfSource> {
  validateReviewPdf(file);
  const decoded = /^[\u0000-\u00ff]*$/u.test(file.originalname)
    ? Buffer.from(file.originalname, "latin1").toString("utf8") : file.originalname;
  const name = (decoded.includes("\uFFFD") ? file.originalname : decoded)
    .split(/[\\/]/u).at(-1)?.replace(/[\u0000-\u001f\u007f]/gu, "").trim().slice(0, 200) || "PDF.pdf";
  if (file.buffer.length > CLOUDINARY_MAX_BYTES) {
    const source: PdfSource = { publicId: new mongo.ObjectId().toHexString(), name, storage: "gridfs", bytes: file.buffer.length,
      sha256: createHash("sha256").update(file.buffer).digest("hex") };
    try {
      const upload = bucket(connection).openUploadStreamWithId(gridId(source), `${source.publicId}.pdf`, {
        metadata: { sha256: source.sha256 },
      });
      try { await pipeline(Readable.from([file.buffer]), upload, { signal: AbortSignal.timeout(60_000) }); }
      catch (error) { await upload.abort().catch(() => undefined); throw error; }
      return source;
    } catch {
      await deletePdfSource(source, connection);
      throw pdfReviewError("SOURCE_STORAGE", "The original PDF could not be saved.", 502);
    }
  }
  const publicId = `${folder}/${randomUUID()}.pdf`;
  try {
    await new Promise<void>((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream({ ...delivery, public_id: publicId, overwrite: false, timeout: 60_000, disable_promise: true },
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

export async function deletePdfSource(input: PdfSource | string, connection?: Connection) {
  const source: Omit<PdfSource, "name"> = typeof input === "string" ? { publicId: input } : input;
  if (source.storage === "gridfs") {
    try { await bucket(connection).delete(gridId(source), { timeoutMS: 10_000 }); } catch { /* Best effort rollback, including incomplete GridFS chunks. */ }
  } else {
    const options = { ...delivery, timeout: 10_000 };
    await cloudinary.uploader.destroy(source.publicId, options).catch(() => undefined);
  }
}

export async function readPdfSource(input: PdfSource | string, connection?: Connection) {
  const source: Omit<PdfSource, "name"> = typeof input === "string" ? { publicId: input } : input;
  if (source.storage === undefined && !/^kazhen\/pdf-review-sources\/[a-f0-9-]{36}\.pdf$/u.test(source.publicId)) throw pdfReviewError("SOURCE_NOT_FOUND", "The original PDF was not found.", 404);
  try {
    if (source.storage === "gridfs") {
      const id = gridId(source);
      const storage = bucket(connection);
      const file = await storage.find({ _id: id }).next();
      if (!file || file.length !== source.bytes || file.metadata?.sha256 !== source.sha256) throw new Error("PDF storage metadata mismatch");
      const buffer = await readBounded(storage.openDownloadStream(id, { timeoutMS: 30_000 }), source.bytes!);
      if (buffer.length !== source.bytes || createHash("sha256").update(buffer).digest("hex") !== source.sha256) throw new Error("PDF integrity check failed");
      validateReviewPdf({ buffer });
      return buffer;
    }
    if (source.storage !== undefined) throw new Error("Unknown PDF storage provider");
    // The authenticated download API also works when this account blocks PDF CDN delivery.
    const url = cloudinary.utils.private_download_url(source.publicId, "", { ...delivery, expires_at: Math.floor(Date.now() / 1000) + 60 });
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: "error" });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error("PDF origin rejected the request");
    }
    const buffer = await readBounded(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>), PDF_REVIEW_MAX_BYTES);
    validateReviewPdf({ buffer });
    return buffer;
  } catch {
    throw pdfReviewError("SOURCE_STORAGE", "The original PDF is temporarily unavailable.", 502);
  }
}
