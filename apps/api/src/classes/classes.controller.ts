import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard, HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ApiData } from "../contract/openapi.js";
import { ClassesService } from "./classes.service.js";
import {
  CreateClassDto,
  JoinClassDto,
  MembershipDecisionDto,
} from "./classes.dto.js";

@ApiTags("Classes")
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("classes")
export class ClassesController {
  constructor(private readonly classesService: ClassesService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên tạo lớp học mới" })
  @ApiResponse({ status: 201, description: "Tạo lớp học thành công" })
  @ApiResponse({ status: 403, description: "Yêu cầu quyền giáo viên" })
  @ApiResponse({ status: 409, description: "Mã lớp đã tồn tại" })
  @ApiData()
  async createClass(@Req() req: HttpRequest, @Body() dto: CreateClassDto) {
    return this.classesService.createClass(req.user!.clerkUserId, dto);
  }

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Danh sách lớp học của giáo viên hoặc học sinh" })
  @ApiData()
  async listClasses(@Req() req: HttpRequest) {
    return this.classesService.listForUser(req.user!.clerkUserId);
  }

  @Post("join")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Học sinh yêu cầu tham gia lớp học bằng mã" })
  @ApiResponse({ status: 201, description: "Yêu cầu tham gia lớp học được ghi nhận (chờ duyệt)" })
  @ApiResponse({ status: 404, description: "Không tìm thấy lớp học với mã chỉ định" })
  @ApiResponse({ status: 409, description: "Đã là thành viên hoặc đang có yêu cầu chờ duyệt" })
  @ApiData()
  async joinClass(@Req() req: HttpRequest, @Body() dto: JoinClassDto) {
    return this.classesService.joinClass(req.user!.clerkUserId, dto.code);
  }

  @Get("memberships/me")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Danh sách các lớp học người dùng đã tham gia kèm trạng thái duyệt" })
  @ApiData()
  async getMyMemberships(@Req() req: HttpRequest) {
    return this.classesService.getUserMemberships(req.user!.clerkUserId);
  }

  @Get("quota")
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Hạn mức tạo lớp và sức chứa học viên theo gói hiện tại của giáo viên" })
  @ApiData()
  async getTeacherQuota(@Req() req: HttpRequest) {
    return this.classesService.getTeacherQuota(req.user!.clerkUserId);
  }

  @Get(":classId")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Chi tiết lớp học và trạng thái thành viên của người dùng" })
  @ApiResponse({ status: 404, description: "Không tìm thấy lớp học" })
  @ApiData()
  async getClass(@Req() req: HttpRequest, @Param("classId") classId: string) {
    return this.classesService.getClass(classId, req.user!.clerkUserId);
  }

  @Get(":classId/members")
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên xem danh sách thành viên trong lớp" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền xem" })
  @ApiData()
  async listClassMembers(
    @Req() req: HttpRequest,
    @Param("classId") classId: string
  ) {
    return this.classesService.listClassMembers(req.user!.clerkUserId, classId, true);
  }

  @Patch(":classId/members/:memberId")
  @UseGuards(RolesGuard)
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Giáo viên duyệt, từ chối hoặc thu hồi quyền thành viên" })
  @ApiResponse({ status: 200, description: "Cập nhật trạng thái thành viên thành công" })
  @ApiResponse({ status: 403, description: "Chỉ giáo viên sở hữu lớp mới có quyền duyệt" })
  @ApiResponse({ status: 404, description: "Không tìm thấy bản ghi thành viên" })
  @ApiData()
  async decideMembership(
    @Req() req: HttpRequest,
    @Param("classId") classId: string,
    @Param("memberId") memberId: string,
    @Body() dto: MembershipDecisionDto
  ) {
    return this.classesService.decideMembership(
      req.user!.clerkUserId,
      classId,
      memberId,
      dto.status
    );
  }

  @Post(":classId/leave")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Học sinh tự rời khỏi lớp học" })
  @ApiResponse({ status: 200, description: "Rời khỏi lớp học thành công" })
  @ApiResponse({ status: 404, description: "Không tìm thấy bản ghi thành viên" })
  @ApiData()
  async leaveClass(
    @Req() req: HttpRequest,
    @Param("classId") classId: string
  ) {
    return this.classesService.leaveClass(req.user!.clerkUserId, classId);
  }

  @Get(":classId/access")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Kiểm tra quyền truy cập nội dung lớp học của người dùng" })
  @ApiData()
  async checkAccess(
    @Req() req: HttpRequest,
    @Param("classId") classId: string
  ) {
    return this.classesService.checkAccess(req.user!.clerkUserId, classId);
  }
}
