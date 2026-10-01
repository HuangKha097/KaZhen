import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import {
  DailyActivity,
  DailyActivitySchema,
} from "./schemas/daily-activity.schema.js";
import {
  StreakProtection,
  StreakProtectionSchema,
} from "./schemas/streak-protection.schema.js";
import {
  XpEvent,
  XpEventSchema,
} from "./schemas/xp-event.schema.js";
import { DailyActivitiesRepository } from "./daily-activities.repository.js";
import { StreakProtectionsRepository } from "./streak-protections.repository.js";
import { XpEventsRepository } from "./xp-events.repository.js";
import { StreakService } from "./streak.service.js";
import {
  MeProgressController,
  ProgressController,
} from "./progress.controller.js";

@Module({
  imports: [
    FoundationsModule,
    AuthModule,
    MongooseModule.forFeature([
      { name: DailyActivity.name, schema: DailyActivitySchema },
      { name: StreakProtection.name, schema: StreakProtectionSchema },
      { name: XpEvent.name, schema: XpEventSchema },
    ]),
  ],
  controllers: [ProgressController, MeProgressController],
  providers: [
    StreakService,
    DailyActivitiesRepository,
    StreakProtectionsRepository,
    XpEventsRepository,
  ],
  exports: [
    StreakService,
    DailyActivitiesRepository,
    StreakProtectionsRepository,
    XpEventsRepository,
  ],
})
export class ProgressModule {}
