import { Body, Controller, Header, HttpCode, Param, ParseIntPipe, Post, Req, Res, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { ServerResponse } from "node:http";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ApiData } from "../contract/openapi.js";
import { LessonsService } from "./lessons.service.js";
import { PDF_REVIEW_MAX_FILES, PDF_REVIEW_MAX_QUESTIONS, renderReviewPage } from "../pdf-review/pdf-review-document.js";
import { PdfReviewService } from "../pdf-review/pdf-review.service.js";
import { GeneratePdfReviewDto, PdfReviewDraftDto } from "./lessons.dto.js";

import { PdfFileInterceptor, PdfFilesInterceptor, whileConnected, writePdfReviewStream } from "../pdf-review/pdf-review-stream.js";

const pageNumbers = { type: "array", items: { type: "integer" } } as const;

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
  @UseInterceptors(PdfFilesInterceptor)
  @ApiOperation({ summary: "Tạo câu hỏi ôn đọc từ PDF bằng AI local cho giáo viên duyệt" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: {
    type: "object", required: ["file", "draftVersionId", "language", "count"], properties: {
      file: { type: "array", items: { type: "string", format: "binary" }, minItems: 1, maxItems: PDF_REVIEW_MAX_FILES }, draftVersionId: { type: "string" },
      language: { type: "string", enum: ["vi", "en"] }, count: { type: "integer", minimum: 1, maximum: PDF_REVIEW_MAX_QUESTIONS },
      startPage: { type: "integer", minimum: 1 }, endPage: { type: "integer", minimum: 1 },
    },
  } })
  @ApiResponse({ status: 422, description: "Không đọc được nội dung hoặc thiếu câu hỏi có trích đoạn hợp lệ" })
  @ApiData(200, { type: "object", required: ["questions", "readingText", "skippedPages", "ocrPages"], properties: {
    questions: { type: "array", items: { type: "object", required: ["prompt", "options", "correctAnswer", "explanation", "sourcePage", "sourceQuote"], properties: {
      prompt: { type: "string" }, options: { type: "array", items: { type: "string" } }, correctAnswer: { type: "string" },
      explanation: { type: "string" }, sourcePage: { type: "integer" }, sourceFileIndex: { type: "integer", minimum: 0, default: 0 }, sourceQuote: { type: "string" },
    } } },
    readingText: { type: "string" }, skippedPages: pageNumbers, ocrPages: pageNumbers,
    visualPages: pageNumbers, unreadVisualPages: pageNumbers, interrupted: { type: "boolean" },
    documents: { type: "array", items: { type: "object", properties: { fileIndex: { type: "integer", minimum: 0 },
      skippedPages: pageNumbers, ocrPages: pageNumbers, visualPages: pageNumbers, unreadVisualPages: pageNumbers } } },
  } })
  async generatePdfReview(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body() dto: GeneratePdfReviewDto,
    @UploadedFiles() files: { buffer: Buffer }[] | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
    return whileConnected(response, signal => this.pdfReviewService.generate(files, dto, signal));
  }

  @Post(":lessonId/pdf-review/stream")
  @UseInterceptors(PdfFilesInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiResponse({ status: 200, description: "Tiến độ và kết quả dưới dạng NDJSON" })
  async streamPdfReview(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body() dto: GeneratePdfReviewDto,
    @UploadedFiles() files: { buffer: Buffer }[] | undefined,
    @Res() response: ServerResponse,
  ) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
    await writePdfReviewStream(response, (signal, send) => this.pdfReviewService.generate(files, dto, signal, send));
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
