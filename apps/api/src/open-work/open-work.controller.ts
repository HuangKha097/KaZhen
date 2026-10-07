import {
  Body,
  Controller,
  Delete,
  Get,
  Head,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { type HttpRequest } from "../auth/auth.guard.js";
import { OpenWorkAuthGuard } from "./open-work-auth.guard.js";
import { ApiData } from "../contract/openapi.js";
import { OpenWorkService } from "./open-work.service.js";
import {
  ArchiveOpenActivityDto,
  ConfirmMediaIntentDto,
  CreateOpenActivityDto,
  CreateOpenAssessmentDto,
  CreateOpenDraftDto,
  GetOpenActivityQueryDto,
  IssueMediaGrantDto,
  IssueMediaIntentDto,
  ListMySubmissionsQueryDto,
  ListOpenActivitiesQueryDto,
  OpenAssetDraftParamDto,
  OpenClassIdParamDto,
  OpenObjectIdParamDto,
  PublishOpenActivityDto,
  PublishOpenAssessmentDto,
  RenewMediaGrantDto,
  ReopenSubmissionDto,
  SubmitOpenDraftDto,
  TeacherQueueQueryDto,
  UnlinkDraftAssetDto,
  UpdateOpenActivityDto,
  UpdateOpenAssessmentDto,
  UpdateOpenDraftDto,
} from "./dto.js";

interface ExpressResponse {
  status(code: number): ExpressResponse;
  setHeader(name: string, value: string): void;
  send(body: unknown): void;
  end(): void;
}

const OBJECT_ID_PARAM_SCHEMA = { schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } };

@ApiTags("OpenWork")
@ApiBearerAuth()
@UseGuards(OpenWorkAuthGuard)
@Controller()
export class OpenWorkController {
  constructor(private readonly openWorkService: OpenWorkService) {}

  // -------------------------------------------------------------------------
  // 1. Activities Authoring & Retrieval
  // -------------------------------------------------------------------------

  @Post("classes/:classId/open-activities")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher creates a draft open activity for a class" })
  @ApiParam({ name: "classId", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Draft activity created" })
  @ApiResponse({ status: 403, description: "TeacherOfClass required" })
  @ApiData()
  async createActivity(
    @Req() req: HttpRequest,
    @Param() params: OpenClassIdParamDto,
    @Body() dto: CreateOpenActivityDto
  ) {
    return this.openWorkService.createActivity(req.user!.clerkUserId, params.classId, dto);
  }

  @Patch("open-activities/:id")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher updates editing draft of an activity with OCC" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 200, description: "Draft activity updated" })
  @ApiResponse({ status: 409, description: "Revision conflict" })
  @ApiData()
  async updateActivity(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: UpdateOpenActivityDto
  ) {
    return this.openWorkService.updateActivity(req.user!.clerkUserId, params.id, dto);
  }

  @Post("open-activities/:id/publish")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher publishes an activity version immutably" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Activity published" })
  @ApiResponse({ status: 409, description: "Revision conflict" })
  @ApiData()
  async publishActivity(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: PublishOpenActivityDto
  ) {
    return this.openWorkService.publishActivity(req.user!.clerkUserId, params.id, dto);
  }

  @Post("open-activities/:id/archive")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher archives an activity" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Activity archived" })
  @ApiData()
  async archiveActivity(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: ArchiveOpenActivityDto
  ) {
    return this.openWorkService.archiveActivity(req.user!.clerkUserId, params.id, dto);
  }

  @Get("classes/:classId/open-activities")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "List activities for class (students only see published; teachers see drafts/all)" })
  @ApiParam({ name: "classId", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async listActivities(
    @Req() req: HttpRequest,
    @Param() params: OpenClassIdParamDto,
    @Query() query: ListOpenActivitiesQueryDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.listActivities(req.user!.clerkUserId, role, params.classId, query);
  }

  @Get("open-activities/:id")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Get activity details or specific version" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async getActivityDetail(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Query() query: GetOpenActivityQueryDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.getActivityDetail(req.user!.clerkUserId, role, params.id, query);
  }

  // -------------------------------------------------------------------------
  // 2. Student Drafts & Working
  // -------------------------------------------------------------------------

  @Post("open-activities/:id/draft")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Approved student creates or resumes draft slot" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Draft slot created or resumed" })
  @ApiData()
  async createOrResumeDraft(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: CreateOpenDraftDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.createOrResumeDraft(req.user!.clerkUserId, role, params.id, dto);
  }

  @Get("open-submission-drafts/:id")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Owner approved student gets their private draft" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async getDraft(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.getDraft(req.user!.clerkUserId, role, params.id);
  }

  @Patch("open-submission-drafts/:id")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Owner approved student updates draft content with OCC" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 200, description: "Draft saved" })
  @ApiResponse({ status: 409, description: "Revision conflict" })
  @ApiData()
  async updateDraft(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: UpdateOpenDraftDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.updateDraft(req.user!.clerkUserId, role, params.id, dto);
  }

  @Post("open-submission-drafts/:id/media-intents")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Owner approved student reserves media upload intent" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Media intent reserved" })
  @ApiData()
  async issueMediaIntent(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: IssueMediaIntentDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.issueMediaIntent(req.user!.clerkUserId, role, params.id, dto);
  }

  @Post("open-media-intents/:id/confirm")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Owner student confirms uploaded media intent into ready asset" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Intent confirmed" })
  @ApiData()
  async confirmMediaIntent(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: ConfirmMediaIntentDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.confirmMediaIntent(req.user!.clerkUserId, role, params.id, dto);
  }

  @Delete("open-submission-drafts/:id/assets/:assetId")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Owner student detaches asset from draft" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiParam({ name: "assetId", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async unlinkDraftAsset(
    @Req() req: HttpRequest,
    @Param() params: OpenAssetDraftParamDto,
    @Body() dto: UnlinkDraftAssetDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.unlinkDraftAsset(req.user!.clerkUserId, role, params.id, params.assetId, dto);
  }

  @Post("open-submission-drafts/:id/submit")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Owner approved student atomically submits draft" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Submitted successfully" })
  @ApiData()
  async submitDraft(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: SubmitOpenDraftDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.submitDraft(req.user!.clerkUserId, role, params.id, dto);
  }

  // -------------------------------------------------------------------------
  // 3. Submissions & Reopen & Teacher Queue & Assessments
  // -------------------------------------------------------------------------

  @Post("open-submissions/:id/reopen")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher of class reopens a submission for new draft revision" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Submission reopened" })
  @ApiData()
  async reopenSubmission(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: ReopenSubmissionDto
  ) {
    return this.openWorkService.reopenSubmission(req.user!.clerkUserId, params.id, dto);
  }

  @Get("me/open-submissions")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Student views list of their own submitted works" })
  @ApiData()
  async listMySubmissions(
    @Req() req: HttpRequest,
    @Query() query: ListMySubmissionsQueryDto
  ) {
    return this.openWorkService.listMySubmissions(req.user!.clerkUserId, query);
  }

  @Get("open-submissions/:id")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Get submission details (hides unreleased assessment from student)" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async getSubmission(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.getSubmission(req.user!.clerkUserId, role, params.id);
  }

  @Get("open-submissions/:id/history")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Get submission revisions history" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async getSubmissionHistory(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.getSubmissionHistory(req.user!.clerkUserId, role, params.id);
  }

  @Get("classes/:classId/open-submissions")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher of class views grading queue (audited: no PII/email/clerkId)" })
  @ApiParam({ name: "classId", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiData()
  async getTeacherQueue(
    @Req() req: HttpRequest,
    @Param() params: OpenClassIdParamDto,
    @Query() query: TeacherQueueQueryDto
  ) {
    return this.openWorkService.getTeacherQueue(req.user!.clerkUserId, params.classId, query);
  }

  @Post("open-submissions/:id/assessments")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher creates draft assessment for submission" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Draft assessment created" })
  @ApiData()
  async createAssessment(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: CreateOpenAssessmentDto
  ) {
    return this.openWorkService.createAssessment(req.user!.clerkUserId, params.id, dto);
  }

  @Patch("open-assessments/:id")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher updates draft assessment with OCC" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 200, description: "Assessment updated" })
  @ApiData()
  async updateAssessment(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: UpdateOpenAssessmentDto
  ) {
    return this.openWorkService.updateAssessment(req.user!.clerkUserId, params.id, dto);
  }

  @Post("open-assessments/:id/publish")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Teacher publishes assessment for student to see" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Assessment published" })
  @ApiData()
  async publishAssessment(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: PublishOpenAssessmentDto
  ) {
    return this.openWorkService.publishAssessment(req.user!.clerkUserId, params.id, dto);
  }

  // -------------------------------------------------------------------------
  // 4. Asset Grants & Streaming
  // -------------------------------------------------------------------------

  @Post("open-submission-assets/:id/grant")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Issue opaque time-bound playback grant ticket" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Grant ticket issued" })
  @ApiData()
  async issueMediaGrant(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: IssueMediaGrantDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.issueMediaGrant(req.user!.clerkUserId, role, params.id, dto);
  }

  @Post("open-submission-assets/:id/grant/renew")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Renew expired playback grant ticket" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  @ApiResponse({ status: 201, description: "Grant ticket renewed" })
  @ApiData()
  async renewMediaGrant(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Body() dto: RenewMediaGrantDto
  ) {
    const role = req.dbUser?.role || "student";
    return this.openWorkService.renewMediaGrant(req.user!.clerkUserId, role, params.id, dto);
  }

  @Get(["open-submission-assets/:id/stream", "api/v1/open-submission-assets/:id/stream"])
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Authenticated media streaming gateway" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  async streamMediaAsset(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Query("grantTicket") grantTicket: string | undefined,
    @Headers("range") rangeHeader: string | undefined,
    @Res() res: ExpressResponse
  ) {
    const actorId = req.user?.clerkUserId || null;
    const { statusCode, headers, buffer } = await this.openWorkService.streamMediaAsset(
      actorId,
      params.id,
      grantTicket,
      rangeHeader,
      "GET"
    );
    res.status(statusCode);
    for (const [key, val] of Object.entries(headers)) {
      res.setHeader(key, val);
    }
    if (buffer) {
      res.send(buffer);
    } else {
      res.end();
    }
  }

  @Head(["open-submission-assets/:id/stream", "api/v1/open-submission-assets/:id/stream"])
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, private")
  @ApiOperation({ summary: "Check media stream metadata" })
  @ApiParam({ name: "id", ...OBJECT_ID_PARAM_SCHEMA })
  async headMediaAsset(
    @Req() req: HttpRequest,
    @Param() params: OpenObjectIdParamDto,
    @Query("grantTicket") grantTicket: string | undefined,
    @Headers("range") rangeHeader: string | undefined,
    @Res() res: ExpressResponse
  ) {
    const actorId = req.user?.clerkUserId || null;
    const { statusCode, headers } = await this.openWorkService.streamMediaAsset(
      actorId,
      params.id,
      grantTicket,
      rangeHeader,
      "HEAD"
    );
    res.status(statusCode);
    for (const [key, val] of Object.entries(headers)) {
      res.setHeader(key, val);
    }
    res.end();
  }
}
