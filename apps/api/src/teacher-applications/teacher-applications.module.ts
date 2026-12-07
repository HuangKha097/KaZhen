import { BadRequestException, Body, Controller, Get, Header, Module, Param, Post, Query, Req, Res, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { AuthModule } from "../auth/auth.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { MailModule } from "../mail/mail.module.js";
import { UsersModule } from "../users/users.module.js";
import { TeacherApplications, proofCountLimit, proofFileLimit, type ProofUpload, type Review } from "./teacher-applications.service.js";

@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller("teacher-applications")
class TeacherApplicationsController {
  constructor(private readonly applications: TeacherApplications) {}

  @Get("me")
  @Header("Cache-Control", "no-store")
  own(@Req() req: HttpRequest) { return this.applications.own(req.user!.clerkUserId); }

  @Post("me")
  @Header("Cache-Control", "no-store")
  @UseInterceptors(FilesInterceptor("proofs", proofCountLimit, { limits: {
    files: proofCountLimit, fileSize: proofFileLimit, fields: 1, fieldSize: 64 * 1024,
  } }))
  save(@Req() req: HttpRequest, @Body("application") application: unknown, @UploadedFiles() files?: ProofUpload[]) {
    return this.applications.save(req.user!.clerkUserId, application, files ?? []);
  }

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Req() req: HttpRequest, @Query("status") status?: string, @Query("after") after?: string) {
    return this.applications.list(req.user!.clerkUserId, status, after);
  }

  @Get(":userId")
  @Header("Cache-Control", "no-store")
  detail(@Req() req: HttpRequest, @Param("userId") userId: string) {
    return this.applications.detail(req.user!.clerkUserId, userId);
  }

  @Post(":userId/review")
  review(@Req() req: HttpRequest, @Param("userId") userId: string, @Body() raw: unknown) {
    const data = raw as { revision?: unknown; action?: unknown; note?: unknown } | null;
    const validActions = ["APPROVED", "REJECTED", "NEEDS_REVISION", "SUSPENDED"];
    if (!data || Object.keys(data).some(key => !["action", "note", "revision"].includes(key)) ||
      typeof data.action !== "string" || !validActions.includes(data.action) || typeof data.note !== "string" ||
      data.note.length > 1_000 || (data.action !== "APPROVED" && !data.note.trim()) ||
      typeof data.revision !== "number" || !Number.isSafeInteger(data.revision) || data.revision < 1) {
      throw new BadRequestException({ code: "TEACHER_APPLICATION_INVALID", message: "Cần phiên bản hồ sơ, quyết định và lý do phù hợp." });
    }
    return this.applications.review(req.user!.clerkUserId, userId, data.revision, { action: data.action as Review["action"], note: data.note.trim() });
  }

  @Get(":userId/proofs/:id")
  async proof(@Req() req: HttpRequest, @Param("userId") userId: string, @Param("id") id: string,
    @Res() res: { setHeader: (name: string, value: string) => void; send: (data: Buffer) => void }) {
    const proof = await this.applications.proof(req.user!.clerkUserId, userId, id);
    res.setHeader("Content-Type", proof.mime);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(proof.name).replace(/['()*]/g, character => "%" + character.charCodeAt(0).toString(16))}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(proof.buffer);
  }
}

@Module({
  imports: [AuthModule, FoundationsModule, MailModule, UsersModule],
  providers: [TeacherApplications], controllers: [TeacherApplicationsController], exports: [TeacherApplications],
})
export class TeacherApplicationsModule {}
