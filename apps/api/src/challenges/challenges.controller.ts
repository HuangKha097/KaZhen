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
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ChallengesService } from "./challenges.service.js";
import {
  CreateChallengeDto,
  LeaderboardQueryDto,
  LeaderboardResponseDto,
  SaveAnswersDto,
  SubmitChallengeDto,
  SubmitChallengeResponseDto,
  UpdateChallengeDto,
} from "./challenges.dto.js";

@ApiTags("Challenges")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("classes/:classId/challenges")
export class ChallengesController {
  constructor(private readonly challengesService: ChallengesService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên tạo thử thách tuần mới (Draft) cho lớp học" })
  @ApiResponse({ status: 201, description: "Tạo thử thách nháp thành công" })
  @ApiResponse({ status: 400, description: "Lịch tuần không hợp lệ hoặc dữ liệu sai" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền tạo" })
  @ApiResponse({ status: 409, description: "Thử thách cho tuần này trong lớp đã tồn tại" })
  async createChallenge(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Body() dto: CreateChallengeDto
  ) {
    return this.challengesService.createChallenge(
      req.user!.clerkUserId,
      classId,
      dto
    );
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên xem danh sách các thử thách trong lớp" })
  @ApiResponse({ status: 200, description: "Danh sách thử thách" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền xem" })
  async listChallenges(
    @Req() req: HttpRequest,
    @Param("classId") classId: string
  ) {
    return this.challengesService.listTeacherChallenges(
      req.user!.clerkUserId,
      classId
    );
  }

  @Get("current")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Lấy thử thách tuần hiện tại của lớp (học sinh chỉ thấy đề xuất bản không có đáp án)",
  })
  @ApiResponse({ status: 200, description: "Chi tiết thử thách tuần hiện tại hoặc null" })
  @ApiResponse({ status: 403, description: "Chưa được duyệt vào lớp" })
  async getCurrentChallenge(
    @Req() req: HttpRequest,
    @Param("classId") classId: string
  ) {
    return this.challengesService.getCurrentChallenge(
      req.user!.clerkUserId,
      classId
    );
  }

  @Get(":id")
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên xem chi tiết đề thi thử thách (bao gồm đáp án)" })
  @ApiResponse({ status: 200, description: "Chi tiết thử thách" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền xem" })
  @ApiResponse({ status: 404, description: "Không tìm thấy thử thách" })
  async getChallenge(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Param("id") id: string
  ) {
    return this.challengesService.getTeacherChallenge(
      req.user!.clerkUserId,
      classId,
      id
    );
  }

  @Patch(":id")
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên cập nhật thử thách tuần khi chưa bị khóa" })
  @ApiResponse({ status: 200, description: "Cập nhật thành công" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền sửa" })
  @ApiResponse({ status: 404, description: "Không tìm thấy thử thách" })
  @ApiResponse({
    status: 409,
    description: "Đề thi đã bị khóa do có học sinh bắt đầu làm bài",
  })
  async updateChallenge(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Param("id") id: string,
    @Body() dto: UpdateChallengeDto
  ) {
    return this.challengesService.updateChallenge(
      req.user!.clerkUserId,
      classId,
      id,
      dto
    );
  }

  @Post(":id/publish")
  @HttpCode(200)
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Giáo viên xuất bản đề thi thử thách (kiểm tra đầy đủ câu hỏi, đáp án, giải thích)",
  })
  @ApiResponse({ status: 200, description: "Xuất bản thử thách thành công" })
  @ApiResponse({
    status: 400,
    description: "Đề thi thiếu câu hỏi, giải thích hoặc lịch không hợp lệ",
  })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền xuất bản" })
  @ApiResponse({ status: 404, description: "Không tìm thấy thử thách" })
  @ApiResponse({
    status: 409,
    description: "Đề thi đã bị khóa",
  })
  async publishChallenge(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Param("id") id: string
  ) {
    return this.challengesService.publishChallenge(
      req.user!.clerkUserId,
      classId,
      id
    );
  }

  @Post(":id/start")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Học sinh bắt đầu hoặc resume lượt thi thử thách tuần" })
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

  @Get(":id/attempt")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Học sinh xem bài làm hiện tại" })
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

  @Get(":id/leaderboard")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Xem bảng xếp hạng thử thách tuần qua class route alias" })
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

  @Patch(":id/attempt")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Học sinh lưu tạm đáp án (Autosave)" })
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

  @Post(":id/submit")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Học sinh nộp bài thử thách tuần qua class route alias" })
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

