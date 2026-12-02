import { Body, Controller, Param, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiBearerAuth, ApiConsumes, ApiResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import type { ServerResponse } from "node:http";
import { PdfReviewOptionsDto } from "../lessons/lessons.dto.js";
import { PdfReviewService } from "../lessons/pdf-review.service.js";
import { PdfFileInterceptor, writePdfReviewStream } from "../lessons/pdf-review-stream.js";
import { ChallengesService } from "./challenges.service.js";

@ApiTags("Challenges")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Roles("teacher")
@Controller("classes/:classId/challenges/pdf-review")
export class ChallengePdfReviewController {
  constructor(private readonly challengesService: ChallengesService, private readonly pdfReviewService: PdfReviewService) {}

  @Post("stream")
  @UseInterceptors(PdfFileInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiResponse({ status: 200, description: "Tiến độ và câu hỏi thử thách dưới dạng NDJSON" })
  async streamPdfReview(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Body() dto: PdfReviewOptionsDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Res() response: ServerResponse,
  ) {
    await this.challengesService.assertTeacherClass(req.user!.clerkUserId, classId);
    await writePdfReviewStream(response, this.pdfReviewService, file, dto);
  }
}
