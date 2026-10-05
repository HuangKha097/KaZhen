import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";

interface ControllerResponse {
  status(code: number): unknown;
}
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { ChallengesService } from "./challenges.service.js";
import {
  LeaderboardQueryDto,
  LeaderboardResponseDto,
  SaveAnswersDto,
  SubmitChallengeDto,
  SubmitChallengeResponseDto,
} from "./challenges.dto.js";

@ApiTags("Challenge Attempts")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("challenges/:id")
export class ChallengeAttemptsController {
  constructor(private readonly challengesService: ChallengesService) {}

  @Post("start")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Học sinh bắt đầu hoặc resume lượt làm bài thử thách tuần duy nhất (Atomic find-or-create)",
  })
  @ApiResponse({ status: 200, description: "Resume lượt làm bài đã có thành công" })
  @ApiResponse({ status: 201, description: "Bắt đầu lượt làm bài mới thành công" })
  @ApiResponse({ status: 400, description: "Thử thách chưa mở, đã hết hạn hoặc chưa xuất bản" })
  @ApiResponse({ status: 403, description: "Chưa được duyệt vào lớp hoặc là giáo viên" })
  @ApiResponse({ status: 404, description: "Không tìm thấy thử thách" })
  async startChallenge(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: ControllerResponse,
    @Param("id") id: string
  ) {
    const result = await this.challengesService.startChallenge(
      req.user!.clerkUserId,
      id
    );
    res.status(result.isNew ? 201 : 200);
    return result.attempt;
  }

  @Get("attempt")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Học sinh đọc thông tin lượt làm bài hiện tại (Không trả đáp án đúng hoặc giải thích trước hạn)",
  })
  @ApiResponse({ status: 200, description: "Chi tiết bài làm hiện tại" })
  @ApiResponse({ status: 403, description: "Chưa được duyệt vào lớp" })
  @ApiResponse({ status: 404, description: "Không tìm thấy bài làm hoặc thử thách" })
  async getAttempt(
    @Req() req: HttpRequest,
    @Param("id") id: string
  ) {
    const asOfHeader = req.headers["x-test-as-of-date"];
    const asOfDate =
      process.env.NODE_ENV === "test" && process.env.ENABLE_TEST_CLOCK === "true" &&
      typeof asOfHeader === "string" &&
      !isNaN(Date.parse(asOfHeader))
        ? new Date(asOfHeader)
        : undefined;
    return this.challengesService.getAttempt(
      req.user!.clerkUserId,
      id,
      asOfDate
    );
  }

  @Get("leaderboard")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Bảng xếp hạng lớp và kết quả thử thách tuần (Chỉ công bố sau hạn chót deadline)",
  })
  @ApiResponse({ status: 200, description: "Bảng xếp hạng lớp hoặc trạng thái chờ công bố" })
  @ApiResponse({ status: 403, description: "Chưa được duyệt vào lớp hoặc không có quyền" })
  @ApiResponse({ status: 404, description: "Không tìm thấy thử thách hoặc lớp học" })
  async getLeaderboard(
    @Req() req: HttpRequest,
    @Param("id") id: string,
    @Query() query: LeaderboardQueryDto
  ): Promise<LeaderboardResponseDto> {
    const asOfHeader = req.headers["x-test-as-of-date"];
    const asOfDate =
      process.env.NODE_ENV === "test" && process.env.ENABLE_TEST_CLOCK === "true" &&
      typeof asOfHeader === "string" &&
      !isNaN(Date.parse(asOfHeader))
        ? new Date(asOfHeader)
        : undefined;
    return this.challengesService.getLeaderboard(
      req.user!.clerkUserId,
      id,
      query,
      asOfDate
    );
  }

  @Patch("attempt")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Học sinh lưu tạm lựa chọn câu trả lời trước khi nộp (Kiểm soát OCC qua revision)",
  })
  @ApiResponse({ status: 200, description: "Lưu tạm câu trả lời thành công" })
  @ApiResponse({ status: 400, description: "Đã quá hạn deadline hoặc câu hỏi không hợp lệ" })
  @ApiResponse({ status: 403, description: "Chưa được duyệt vào lớp" })
  @ApiResponse({ status: 404, description: "Không tìm thấy bài làm" })
  @ApiResponse({
    status: 409,
    description: "Xung đột revision (OCC) hoặc bài làm đã được nộp",
  })
  async saveAnswers(
    @Req() req: HttpRequest,
    @Param("id") id: string,
    @Body() dto: SaveAnswersDto
  ) {
    return this.challengesService.saveAnswers(
      req.user!.clerkUserId,
      id,
      dto
    );
  }

  @Post("submit")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Học sinh nộp bài thi thử thách tuần hoàn tất (Chấm điểm nguyên tử, thưởng 10 XP & streak)",
  })
  @ApiResponse({ status: 200, description: "Nộp bài thử thách thành công" })
  @ApiResponse({
    status: 400,
    description: "Chưa trả lời đủ 100% câu hỏi hoặc đã quá hạn deadline",
  })
  @ApiResponse({ status: 403, description: "Chưa được duyệt vào lớp hoặc là giáo viên" })
  @ApiResponse({ status: 404, description: "Không tìm thấy bài làm hoặc thử thách" })
  @ApiResponse({ status: 409, description: "Bài làm đã được nộp với operationKey khác" })
  async submitChallenge(
    @Req() req: HttpRequest,
    @Param("id") id: string,
    @Body() dto: SubmitChallengeDto
  ): Promise<SubmitChallengeResponseDto> {
    return this.challengesService.submitChallenge(
      req.user!.clerkUserId,
      id,
      dto
    );
  }
}
