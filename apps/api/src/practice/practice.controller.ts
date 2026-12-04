import { Body, Controller, Get, Header, Param, ParseIntPipe, Post, Query, Res, UseGuards } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { ObjectIdDto, PaginationDto } from "../contract/dto.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { PracticeService } from "./practice.service.js";
import {
  AttemptParamDto,
  CompleteAttemptDto,
  ListAttemptsQueryDto,
  StartAttemptDto,
  SubmitAnswerDto,
} from "./practice.dto.js";

@ApiTags("practice-attempts")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Controller("practice-attempts")
export class PracticeAttemptsController {
  constructor(private readonly practiceService: PracticeService) {}

  @Get()
  @ApiOperation({ summary: "List personal practice attempts history" })
  @ApiResponse({ status: 200, description: "Paginated list of personal practice attempts" })
  async listAttempts(
    @CurrentUser("clerkUserId") userId: string,
    @Query() query: ListAttemptsQueryDto
  ) {
    return this.practiceService.listUserAttempts(userId, query);
  }

  @Get("class-lesson/:id/results")
  @Roles("teacher")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "List completed scored reviews from the teacher's class lesson" })
  async listClassReviewResults(
    @CurrentUser("clerkUserId") userId: string,
    @Param() params: ObjectIdDto,
    @Query() query: PaginationDto,
  ) {
    return this.practiceService.listClassReviewResults(userId, params.id, query);
  }

  @Post()
  @ApiOperation({ summary: "Start a practice attempt on an activity" })
  @ApiResponse({ status: 201, description: "Practice attempt started or replayed" })
  @ApiResponse({ status: 400, description: "Validation error or invalid lesson state" })
  @ApiResponse({ status: 403, description: "Forbidden - no access to lesson/class" })
  @ApiResponse({ status: 404, description: "Activity or lesson not found" })
  @ApiResponse({ status: 409, description: "Operation key conflict with different payload" })
  async startAttempt(
    @CurrentUser("clerkUserId") userId: string,
    @Body() dto: StartAttemptDto
  ) {
    return this.practiceService.startAttempt(userId, dto);
  }

  @Post(":attemptId/answers")
  @ApiOperation({ summary: "Submit an answer to a unit within a practice attempt" })
  @ApiResponse({ status: 201, description: "Answer recorded or replayed" })
  @ApiResponse({ status: 400, description: "Validation error or attempt not in progress" })
  @ApiResponse({ status: 403, description: "Forbidden - not owner of attempt" })
  @ApiResponse({ status: 404, description: "Attempt or activity not found" })
  @ApiResponse({ status: 409, description: "Operation key conflict with different payload" })
  async submitAnswer(
    @CurrentUser("clerkUserId") userId: string,
    @Param("attemptId") attemptId: string,
    @Body() dto: SubmitAnswerDto
  ) {
    return this.practiceService.submitAnswer(userId, attemptId, dto);
  }

  @Post(":attemptId/complete")
  @ApiOperation({ summary: "Complete a practice attempt with atomic score, XP and daily streak transaction" })
  @ApiResponse({ status: 201, description: "Practice attempt completed and XP awarded" })
  @ApiResponse({ status: 400, description: "Validation error or attempt incomplete" })
  @ApiResponse({ status: 403, description: "Forbidden - not owner of attempt" })
  @ApiResponse({ status: 404, description: "Attempt not found" })
  @ApiResponse({ status: 409, description: "Operation key conflict with different payload" })
  async completeAttempt(
    @CurrentUser("clerkUserId") userId: string,
    @Param("attemptId") attemptId: string,
    @Body() dto: CompleteAttemptDto
  ) {
    return this.practiceService.completeAttempt(userId, attemptId, dto);
  }

  @Get(":attemptId/units/:unitId/image")
  async getQuestionImage(
    @CurrentUser("clerkUserId") userId: string,
    @Param("attemptId") attemptId: string,
    @Param("unitId") unitId: string,
    @Res() response: ServerResponse,
  ) {
    const image = await this.practiceService.getQuestionImage(userId, attemptId, unitId);
    response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    response.end(image);
  }

  @Get(":attemptId/review-sources/:index")
  @ApiOperation({ summary: "Read an original PDF attached to an owned practice attempt" })
  @ApiResponse({ status: 200, content: { "application/pdf": { schema: { type: "string", format: "binary" } } } })
  async getReviewSource(
    @CurrentUser("clerkUserId") userId: string,
    @Param("attemptId") attemptId: string,
    @Param("index", ParseIntPipe) index: number,
    @Res() response: ServerResponse,
  ) {
    const pdf = await this.practiceService.getReviewSource(userId, attemptId, index);
    response.writeHead(200, { "Content-Type": "application/pdf", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    response.end(pdf);
  }

  @Get(":attemptId")
  @ApiOperation({ summary: "Read practice attempt details for reload and resume" })
  @ApiResponse({ status: 200, description: "Practice attempt details and progress" })
  @ApiResponse({ status: 403, description: "Forbidden - not owner of attempt" })
  @ApiResponse({ status: 404, description: "Attempt not found" })
  async getAttempt(
    @CurrentUser("clerkUserId") userId: string,
    @Param("attemptId") attemptId: string
  ) {
    return this.practiceService.getAttempt(userId, attemptId);
  }
}

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Controller("me/practice-attempts")
export class MePracticeAttemptsController {
  constructor(private readonly practiceService: PracticeService) {}

  @Get()
  @ApiOperation({ summary: "List personal practice attempts history via /me/practice-attempts" })
  @ApiResponse({ status: 200, description: "Paginated list of personal practice attempts" })
  async listMeAttempts(
    @CurrentUser("clerkUserId") userId: string,
    @Query() query: ListAttemptsQueryDto
  ) {
    return this.practiceService.listUserAttempts(userId, query);
  }
}

