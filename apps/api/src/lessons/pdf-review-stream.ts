import { HttpException } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { ServerResponse } from "node:http";
import { PDF_REVIEW_MAX_BYTES } from "./pdf-review-document.js";
import type { PdfReviewOptionsDto } from "./lessons.dto.js";
import type { PdfReviewService } from "./pdf-review.service.js";

export const PdfFileInterceptor = FileInterceptor("file", { limits: { fileSize: PDF_REVIEW_MAX_BYTES + 1, files: 1, fields: 6, fieldSize: 4_000 } });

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

export async function writePdfReviewStream(response: ServerResponse, service: PdfReviewService, file: { buffer: Buffer } | undefined, dto: PdfReviewOptionsDto) {
  await whileConnected(response, async signal => {
    response.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    const send = (event: object) => {
      if (!signal.aborted) response.write(`${JSON.stringify(event)}\n`);
    };
    send({ type: "ready" });
    const heartbeat = setInterval(() => send({ type: "heartbeat" }), 10_000);
    try {
      const result = await service.generate(file, dto, signal, send);
      send({ type: "result", result });
    } catch (cause) {
      if (!signal.aborted) {
        const detail = cause instanceof HttpException ? cause.getResponse() : undefined;
        const error = detail && typeof detail === "object" ? detail as { code?: string; message?: string } : {};
        send({ type: "error", code: error.code ?? "ERROR", message: error.message ?? "PDF processing failed.",
          statusCode: cause instanceof HttpException ? cause.getStatus() : 500 });
      }
    } finally {
      clearInterval(heartbeat);
      if (!signal.aborted) response.end();
    }
  });
}
