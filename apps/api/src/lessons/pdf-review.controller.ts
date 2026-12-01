import { Body, Controller, Header, HttpCode, HttpException, Param, ParseIntPipe, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { ServerResponse } from "node:http";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ApiData } from "../contract/openapi.js";
import { LessonsService } from "./lessons.service.js";
import { PDF_REVIEW_MAX_BYTES, PDF_REVIEW_MAX_QUESTIONS, renderReviewPage } from "./pdf-review-document.js";
import { PdfReviewService } from "./pdf-review.service.js";
import { GeneratePdfReviewDto, PdfReviewDraftDto } from "./lessons.dto.js";

const PdfFileInterceptor = FileInterceptor("file", { limits: { fileSize: PDF_REVIEW_MAX_BYTES + 1, files: 1, fields: 5, fieldSize: 256 } });

async function whileConnected<T>(response: ServerResponse, perform: (signal: AbortSignal) => Promise<T>) {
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

@ApiTags("Lessons")
@Controller("lessons")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Roles("teacher")
export class PdfReviewController {
  constructor(private readonly lessonsService: LessonsService, private readonly pdfReviewService: PdfReviewService) {}

  @Post(":lessonId/pdf-review")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(PdfFileInterceptor)
  @ApiOperation({ summary: "Tạo câu hỏi ôn đọc từ PDF bằng AI local cho giáo viên duyệt" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: {
    type: "object", required: ["file", "draftVersionId", "language", "count"], properties: {
      file: { type: "string", format: "binary" }, draftVersionId: { type: "string" },
      language: { type: "string", enum: ["vi", "en"] }, count: { type: "integer", minimum: 1, maximum: PDF_REVIEW_MAX_QUESTIONS },
      startPage: { type: "integer", minimum: 1 }, endPage: { type: "integer", minimum: 1 },
    },
  } })
  @ApiResponse({ status: 422, description: "Không đọc được nội dung hoặc thiếu câu hỏi có trích đoạn hợp lệ" })
  @ApiData(200, { type: "object", required: ["questions", "readingText", "skippedPages", "ocrPages"], properties: {
    questions: { type: "array", items: { type: "object", required: ["prompt", "options", "correctAnswer", "explanation", "sourcePage", "sourceQuote"], properties: {
      prompt: { type: "string" }, options: { type: "array", items: { type: "string" } }, correctAnswer: { type: "string" },
      explanation: { type: "string" }, sourcePage: { type: "integer" }, sourceQuote: { type: "string" },
    } } },
    readingText: { type: "string" }, skippedPages: { type: "array", items: { type: "integer" } }, ocrPages: { type: "array", items: { type: "integer" } }, interrupted: { type: "boolean" },
  } })
  async generatePdfReview(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body() dto: GeneratePdfReviewDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
    return whileConnected(response, signal => this.pdfReviewService.generate(file, dto, signal));
  }

  @Post(":lessonId/pdf-review/stream")
  @UseInterceptors(PdfFileInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiResponse({ status: 200, description: "Tiến độ và kết quả dưới dạng NDJSON" })
  async streamPdfReview(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body() dto: GeneratePdfReviewDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Res() response: ServerResponse,
  ) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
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
        const result = await this.pdfReviewService.generate(file, dto, signal, send);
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

  @Post(":lessonId/pdf-review/pages/:page")
  @UseInterceptors(PdfFileInterceptor)
  @ApiConsumes("multipart/form-data")
  async renderPdfReviewPage(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Param("page", ParseIntPipe) page: number,
    @Body() dto: PdfReviewDraftDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Res() response: ServerResponse,
  ) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
    const image = await whileConnected(response, signal => renderReviewPage(file, page, AbortSignal.any([signal, AbortSignal.timeout(30_000)])));
    response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "Content-Length": image.length });
    response.end(image);
  }
}
