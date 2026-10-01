import {
  Controller,
  Get,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AuthGuard } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { StreakService } from "./streak.service.js";
import { StreakSummaryDto } from "./progress.dto.js";

@ApiTags("progress")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Controller("progress")
export class ProgressController {
  constructor(private readonly streakService: StreakService) {}

  @Get()
  @ApiOperation({ summary: "Get personal streak and progress metrics" })
  @ApiResponse({
    status: 200,
    description: "Personal streak summary and metrics",
    type: StreakSummaryDto,
  })
  async getProgress(
    @CurrentUser("clerkUserId") userId: string,
    @Query("asOf") asOf?: string
  ): Promise<StreakSummaryDto> {
    return this.streakService.getStreakSummary(userId, asOf);
  }
}

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard)
@Controller("me/progress")
export class MeProgressController {
  constructor(private readonly streakService: StreakService) {}

  @Get()
  @ApiOperation({ summary: "Get personal streak and progress metrics via /me/progress" })
  @ApiResponse({
    status: 200,
    description: "Personal streak summary and metrics",
    type: StreakSummaryDto,
  })
  async getMeProgress(
    @CurrentUser("clerkUserId") userId: string,
    @Query("asOf") asOf?: string
  ): Promise<StreakSummaryDto> {
    return this.streakService.getStreakSummary(userId, asOf);
  }
}
