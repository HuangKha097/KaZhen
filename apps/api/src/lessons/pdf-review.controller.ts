import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Req, Res, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { ServerResponse } from "node:http";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ApiData } from "../contract/openapi.js";
import { contractValidationPipe } from "../contract/http-contract.js";
import { LessonsService } from "./lessons.service.js";
import { PDF_UPLOAD_MAX_FILES, PDF_REVIEW_MAX_QUESTIONS, pdfReviewError, renderReviewPage, validateReviewPdf } from "../pdf-review/pdf-review-document.js";
import { PdfReviewService } from "../pdf-review/pdf-review.service.js";
import type { PdfSourceFile } from "../pdf-review/pdf-review-sources.js";
import { CreateActivityDto, GeneratePdfReviewDto, LessonDraftDto } from "./lessons.dto.js";
import { ACTIVITY_TYPES } from "./schemas/activity.schema.js";

import { PdfActivityFilesInterceptor, PdfFileInterceptor, PdfFilesInterceptor, whileConnected, writePdfReviewStream } from "../pdf-review/pdf-review-stream.js";

const pageNumbers = { type: "array", items: { type: "integer" } } as const;

@ApiTags("Lessons")
@Controller("lessons")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Roles("teacher")
export class PdfReviewController {
  constructor(private readonly lessonsService: LessonsService, private readonly pdfReviewService: PdfReviewService) {}

  @Post(":lessonId/pdf-review/activity")
  @UseInterceptors(PdfActivityFilesInterceptor)
  @Header("Cache-Control", "no-store")
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Lưu bài ôn và các PDF nguồn trong bản nháp" })
  @ApiBody({ schema: { type: "object", required: ["activity", "file"], properties: {
    activity: { type: "string", description: "JSON CreateActivityDto" },
    file: { type: "array", items: { type: "string", format: "binary" }, minItems: 1, maxItems: PDF_UPLOAD_MAX_FILES },
  } } })
  @ApiData()
  async savePdfActivity(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body("activity") payload: string,
    @UploadedFiles() files: PdfSourceFile[] = [],
  ) {
    let raw: unknown;
    try { raw = JSON.parse(payload); } catch { throw pdfReviewError("ACTIVITY_INVALID", "Invalid PDF activity data."); }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw pdfReviewError("ACTIVITY_INVALID", "Invalid PDF activity data.");
    const dto: CreateActivityDto = await contractValidationPipe().transform(raw, { type: "body", metatype: CreateActivityDto });
    if (!dto.expectedDraftVersionId) throw pdfReviewError("ACTIVITY_INVALID", "Choose the current lesson draft.");
    if (!files.length) throw pdfReviewError("FILES", "Attach the original PDF files.");
    for (const file of files) validateReviewPdf(file);
    return this.lessonsService.addActivity(req.user!.clerkUserId, lessonId, dto, files);
  }

  @Post(":lessonId/pdf-review")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(PdfFilesInterceptor)
  @ApiOperation({ summary: "Tạo bài ôn theo dạng đã chọn từ PDF bằng AI local" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: {
    type: "object", required: ["file", "draftVersionId", "language", "count"], properties: {
      file: { type: "array", items: { type: "string", format: "binary" }, minItems: 1, maxItems: PDF_UPLOAD_MAX_FILES }, draftVersionId: { type: "string" },
      language: { type: "string", enum: ["vi", "en"] }, count: { type: "integer", minimum: 1, maximum: PDF_REVIEW_MAX_QUESTIONS },
      activityType: { type: "string", enum: [...ACTIVITY_TYPES], default: "quiz" }, requirements: { type: "string", maxLength: 1_000 },
      startPage: { type: "integer", minimum: 1 }, endPage: { type: "integer", minimum: 1 },
      operationKey: { type: "string", format: "uuid" }, maxCredits: { type: "integer", minimum: 1, maximum: 100_000_000, description: "Approved maximum in milli-credits" },
      revision: { type: "string", enum: ["review", "question"] },
    },
  } })
  @ApiResponse({ status: 422, description: "Không đọc được nội dung hoặc thiếu câu hỏi có trích đoạn hợp lệ" })
  @ApiData(200, { type: "object", required: ["skippedPages", "ocrPages"], properties: {
    questions: { type: "array", items: { type: "object", required: ["prompt", "options", "correctAnswer", "explanation", "sourcePage", "sourceQuote"], properties: {
      prompt: { type: "string" }, options: { type: "array", items: { type: "string" } }, correctAnswer: { type: "string" },
      explanation: { type: "string" }, sourcePage: { type: "integer" }, sourceFileIndex: { type: "integer", minimum: 0, default: 0 }, sourceQuote: { type: "string" },
    } } },
    activity: { type: "object", required: ["type", "title", "units"], properties: {
      type: { type: "string", enum: ACTIVITY_TYPES.filter(type => type !== "quiz") }, title: { type: "string" },
      units: { type: "array", items: { type: "object", additionalProperties: true } },
    } },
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
    return whileConnected(response, signal => this.pdfReviewService.generate(files, dto, signal, undefined, { userId: req.user!.clerkUserId, scope: `lesson:${lessonId}:${dto.draftVersionId}`, requestId: req.requestId }));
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
    await writePdfReviewStream(response, (signal, send) => this.pdfReviewService.generate(files, dto, signal, send, { userId: req.user!.clerkUserId, scope: `lesson:${lessonId}:${dto.draftVersionId}`, requestId: req.requestId }));
  }

  @Post(":lessonId/pdf-review/estimate")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(PdfFilesInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiData(200)
  async estimatePdfReview(@Req() req: HttpRequest, @Param("lessonId") lessonId: string, @Body() dto: GeneratePdfReviewDto,
      @UploadedFiles() files: { buffer: Buffer }[] | undefined, @Res({ passthrough: true }) response: ServerResponse) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
    return whileConnected(response, signal => this.pdfReviewService.estimate(files, dto, AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
      { userId: req.user!.clerkUserId, scope: `lesson:${lessonId}:${dto.draftVersionId}` }));
  }

  @Get(":lessonId/pdf-review/drafts/:draftVersionId/jobs/:operationKey")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async pdfReviewJob(@Req() req: HttpRequest, @Param("lessonId") lessonId: string, @Param("draftVersionId") draftVersionId: string,
      @Param("operationKey", new ParseUUIDPipe({ version: "4" })) operationKey: string) {
    const userId = req.user!.clerkUserId;
    await this.lessonsService.getActivityDraft(userId, lessonId, draftVersionId);
    return this.pdfReviewService.jobStatus({ userId, scope: `lesson:${lessonId}:${draftVersionId}` }, operationKey);
  }

  @Delete(":lessonId/pdf-review/drafts/:draftVersionId/jobs/:operationKey")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async cancelPdfReviewJob(@Req() req: HttpRequest, @Param("lessonId") lessonId: string, @Param("draftVersionId") draftVersionId: string,
      @Param("operationKey", new ParseUUIDPipe({ version: "4" })) operationKey: string) {
    const userId = req.user!.clerkUserId;
    await this.lessonsService.getActivityDraft(userId, lessonId, draftVersionId);
    return this.pdfReviewService.cancelJob({ userId, scope: `lesson:${lessonId}:${draftVersionId}` }, operationKey);
  }

  @Post(":lessonId/pdf-review/pages/:page")
  @UseInterceptors(PdfFileInterceptor)
  @ApiConsumes("multipart/form-data")
  async renderPdfReviewPage(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Param("page", ParseIntPipe) page: number,
    @Body() dto: LessonDraftDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Res() response: ServerResponse,
  ) {
    await this.lessonsService.getActivityDraft(req.user!.clerkUserId, lessonId, dto.draftVersionId);
    const image = await whileConnected(response, signal => renderReviewPage(file, page, AbortSignal.any([signal, AbortSignal.timeout(30_000)])));
    response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "Content-Length": image.length });
    response.end(image);
  }
}
