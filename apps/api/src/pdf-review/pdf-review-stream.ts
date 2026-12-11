import { HttpException } from "@nestjs/common";
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express";
import type { ServerResponse } from "node:http";
import { PDF_REVIEW_MAX_BYTES, PDF_UPLOAD_MAX_FILES } from "./pdf-review-document.js";
import type { PdfReviewProgress } from "./pdf-review-types.js";

const uploadLimits = { fileSize: PDF_REVIEW_MAX_BYTES + 1, fields: 9, fieldSize: 4_000 };
export const PdfFileInterceptor = FileInterceptor("file", { limits: { ...uploadLimits, files: 1 } });
export const PdfFilesInterceptor = FilesInterceptor("file", PDF_UPLOAD_MAX_FILES, {
  limits: { ...uploadLimits, files: PDF_UPLOAD_MAX_FILES },
});
export const PdfActivityFilesInterceptor = FilesInterceptor("file", PDF_UPLOAD_MAX_FILES, {
  limits: { ...uploadLimits, files: PDF_UPLOAD_MAX_FILES, fields: 1, fieldSize: 30 * 1024 * 1024 },
});

export async function whileConnected<T>(response: ServerResponse, perform: (signal: AbortSignal) => Promise<T>) {
  const request = new AbortController();
  const cancel = () => request.abort();
  response.once("close", cancel);
  if (response.destroyed) cancel();
  try {
    request.signal.throwIfAborted();
    return await perform(request.signal);
  } finally {
    response.off("close", cancel);
  }
}

export async function writePdfReviewStream(response: ServerResponse, generate: (signal: AbortSignal, send: (progress: PdfReviewProgress) => void) => Promise<unknown>) {
  await whileConnected(response, async connection => {
    response.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    const send = (event: object) => {
      if (!connection.aborted) response.write(`${JSON.stringify(event)}\n`);
    };
    send({ type: "ready" });
    const heartbeat = setInterval(() => send({ type: "heartbeat" }), 10_000);
    const stopHeartbeat = () => clearInterval(heartbeat);
    connection.addEventListener("abort", stopHeartbeat, { once: true });
    try {
      // The upload was accepted. The service deadline and credit lease bound the job independently of the viewer.
      const result = await generate(new AbortController().signal, send);
      send({ type: "result", result });
    } catch (cause) {
      if (!connection.aborted) {
        const detail = cause instanceof HttpException ? cause.getResponse() : undefined;
        const error = detail && typeof detail === "object" ? detail as { code?: string; message?: string } : {};
        send({ type: "error", code: error.code ?? "ERROR", message: error.message ?? "PDF processing failed.",
          statusCode: cause instanceof HttpException ? cause.getStatus() : 500 });
      }
    } finally {
      stopHeartbeat();
      connection.removeEventListener("abort", stopHeartbeat);
      if (!connection.aborted) response.end();
    }
  });
}
