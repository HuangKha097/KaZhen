import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiData } from "../contract/openapi.js";
import { ApiBearerAuth, ApiConsumes, ApiResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import type { ServerResponse } from "node:http";
import { PdfReviewOptionsDto } from "../pdf-review/pdf-review.dto.js";
import { PdfReviewService } from "../pdf-review/pdf-review.service.js";
import { PdfFilesInterceptor, whileConnected, writePdfReviewStream } from "../pdf-review/pdf-review-stream.js";
import { ChallengesService } from "./challenges.service.js";

@ApiTags("Challenges")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Roles("teacher")
@Controller("classes/:classId/challenges/pdf-review")
export class ChallengePdfReviewController {
  constructor(private readonly challengesService: ChallengesService, private readonly pdfReviewService: PdfReviewService) {}

  @Post("stream")
  @UseInterceptors(PdfFilesInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiResponse({ status: 200, description: "Tiến độ và câu hỏi thử thách dưới dạng NDJSON" })
  async streamPdfReview(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Body() dto: PdfReviewOptionsDto,
    @UploadedFiles() files: { buffer: Buffer }[] | undefined,
    @Res() response: ServerResponse,
  ) {
    await this.challengesService.assertTeacherClass(req.user!.clerkUserId, classId);
    await writePdfReviewStream(response, (signal, send) => this.pdfReviewService.generate(files, dto, signal, send, { userId: req.user!.clerkUserId, scope: `challenge:${classId}`, requestId: req.requestId }));
  }

  @Get("jobs/:operationKey")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async pdfReviewJob(@Req() req: HttpRequest, @Param("classId") classId: string,
      @Param("operationKey", new ParseUUIDPipe({ version: "4" })) operationKey: string) {
    const userId = req.user!.clerkUserId;
    await this.challengesService.assertTeacherClass(userId, classId);
    return this.pdfReviewService.jobStatus({ userId, scope: `challenge:${classId}` }, operationKey);
  }

  @Delete("jobs/:operationKey")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async cancelPdfReviewJob(@Req() req: HttpRequest, @Param("classId") classId: string,
      @Param("operationKey", new ParseUUIDPipe({ version: "4" })) operationKey: string) {
    const userId = req.user!.clerkUserId;
    await this.challengesService.assertTeacherClass(userId, classId);
    return this.pdfReviewService.cancelJob({ userId, scope: `challenge:${classId}` }, operationKey);
  }

  @Post("estimate")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(PdfFilesInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiData(200)
  async estimate(@Req() req: HttpRequest, @Param("classId") classId: string, @Body() dto: PdfReviewOptionsDto,
      @UploadedFiles() files: { buffer: Buffer }[] | undefined, @Res({ passthrough: true }) response: ServerResponse) {
    await this.challengesService.assertTeacherClass(req.user!.clerkUserId, classId);
    return whileConnected(response, signal => this.pdfReviewService.estimate(files, dto, AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
      { userId: req.user!.clerkUserId, scope: `challenge:${classId}` }));
  }
}
