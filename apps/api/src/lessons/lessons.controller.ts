import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { OptionalAuthGuard } from "../auth/optional-auth.guard.js";
import { ApiData } from "../contract/openapi.js";
import { LessonsService } from "./lessons.service.js";
import {
  CreateActivityDto,
  CreateLessonDto,
  UpdateActivityDto,
  UpdateLessonDto,
} from "./lessons.dto.js";

@ApiTags("Lessons")
@Controller("lessons")
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên tạo bài học mới (phiên bản nháp 1)" })
  @ApiResponse({ status: 201, description: "Tạo bài học nháp thành công" })
  @ApiResponse({ status: 403, description: "Yêu cầu quyền giáo viên" })
  @ApiData()
  async createLesson(@Req() req: HttpRequest, @Body() dto: CreateLessonDto) {
    return this.lessonsService.createLesson(req.user!.clerkUserId, dto);
  }

  @Get()
  @UseGuards(OptionalAuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Danh sách bài học (học sinh/khách xem bài đã xuất bản, giáo viên xem bài của mình)" })
  @ApiData()
  async listLessons(
    @Req() req: HttpRequest,
    @Query("classId") classId?: string,
    @Query("review") review?: string
  ) {
    const userId = req.user?.clerkUserId ?? null;
    const role = req.dbUser?.role ?? null;
    return this.lessonsService.listLessons(userId, role, classId, review === "1");
  }

  @Get(":lessonId")
  @UseGuards(OptionalAuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Chi tiết bài học và các hoạt động" })
  @ApiResponse({ status: 403, description: "Không có quyền xem bài học lớp riêng" })
  @ApiResponse({ status: 404, description: "Không tìm thấy bài học hoặc bài chưa xuất bản" })
  @ApiData()
  async getLesson(@Req() req: HttpRequest, @Param("lessonId") lessonId: string) {
    const userId = req.user?.clerkUserId ?? null;
    const role = req.dbUser?.role ?? null;
    return this.lessonsService.getLesson(userId, role, lessonId);
  }

  @Patch(":lessonId")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên cập nhật thông tin bài học và phiên bản nháp hiện tại" })
  @ApiResponse({ status: 200, description: "Cập nhật bài học thành công" })
  @ApiResponse({ status: 400, description: "Bài đã xuất bản không được sửa trực tiếp; cần tạo version nháp mới" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu bài mới có quyền sửa" })
  @ApiData()
  async updateLesson(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body() dto: UpdateLessonDto
  ) {
    return this.lessonsService.updateLesson(req.user!.clerkUserId, lessonId, dto);
  }

  @Post(":lessonId/activities")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên thêm hoạt động (trắc nghiệm / ghép cặp) vào phiên bản nháp" })
  @ApiResponse({ status: 201, description: "Thêm hoạt động thành công" })
  @ApiResponse({ status: 403, description: "Yêu cầu quyền giáo viên sở hữu bài" })
  @ApiData()
  async addActivity(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Body() dto: CreateActivityDto
  ) {
    return this.lessonsService.addActivity(req.user!.clerkUserId, lessonId, dto);
  }

  @Patch(":lessonId/activities/:activityId")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên cập nhật hoạt động trong phiên bản nháp" })
  @ApiResponse({ status: 200, description: "Cập nhật hoạt động thành công" })
  @ApiResponse({ status: 400, description: "Không được sửa hoạt động của phiên bản đã xuất bản" })
  @ApiData()
  async updateActivity(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Param("activityId") activityId: string,
    @Body() dto: UpdateActivityDto
  ) {
    return this.lessonsService.updateActivity(
      req.user!.clerkUserId,
      lessonId,
      activityId,
      dto
    );
  }

  @Delete(":lessonId/activities/:activityId")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên xóa hoạt động trong phiên bản nháp" })
  @ApiResponse({ status: 200, description: "Xóa hoạt động thành công" })
  @ApiData()
  async deleteActivity(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string,
    @Param("activityId") activityId: string
  ) {
    return this.lessonsService.deleteActivity(
      req.user!.clerkUserId,
      lessonId,
      activityId
    );
  }

  @Post(":lessonId/publish")
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên xuất bản bài học (kiểm tra đầy đủ đáp án, giải thích, audio bắt buộc theo BR-05)" })
  @ApiResponse({ status: 200, description: "Xuất bản bài học thành công" })
  @ApiResponse({ status: 400, description: "Lỗi kiểm tra tính đầy đủ trước khi xuất bản (thiếu đáp án, giải thích hoặc audio)" })
  @ApiData()
  async publishLesson(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string
  ) {
    return this.lessonsService.publishLesson(req.user!.clerkUserId, lessonId);
  }

  @Post(":lessonId/new-version")
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Tạo phiên bản nháp mới cho bài học đã xuất bản (version cũ giữ nguyên bất biến)" })
  @ApiResponse({ status: 201, description: "Tạo phiên bản nháp mới thành công" })
  @ApiData()
  async createDraftVersion(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string
  ) {
    return this.lessonsService.createDraftVersion(req.user!.clerkUserId, lessonId);
  }

  @Post(":lessonId/archive")
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên lưu trữ bài học (không mở lượt luyện tập mới)" })
  @ApiResponse({ status: 200, description: "Lưu trữ bài học thành công" })
  @ApiData()
  async archiveLesson(
    @Req() req: HttpRequest,
    @Param("lessonId") lessonId: string
  ) {
    return this.lessonsService.archiveLesson(req.user!.clerkUserId, lessonId);
  }
}
