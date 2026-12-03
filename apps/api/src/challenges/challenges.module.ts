import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module.js";
import { ClassesModule } from "../classes/classes.module.js";
import { PdfReviewModule } from "../pdf-review/pdf-review.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { ProgressModule } from "../progress/progress.module.js";
import { MediaModule } from "../media/media.module.js";
import {
  WeeklyChallenge,
  WeeklyChallengeSchema,
} from "./schemas/weekly-challenge.schema.js";
import {
  ChallengeAttempt,
  ChallengeAttemptSchema,
} from "./schemas/challenge-attempt.schema.js";
import { WeeklyChallengesRepository } from "./weekly-challenges.repository.js";
import { ChallengeAttemptsRepository } from "./challenge-attempts.repository.js";
import { ChallengesService } from "./challenges.service.js";
import { ChallengesController } from "./challenges.controller.js";
import { ChallengePdfReviewController } from "./challenge-pdf-review.controller.js";
import { ChallengeAttemptsController } from "./challenge-attempts.controller.js";

@Module({
  imports: [
    AuthModule,
    ClassesModule,
    PdfReviewModule,
    FoundationsModule,
    ProgressModule,
    MediaModule,
    MongooseModule.forFeature([
      { name: WeeklyChallenge.name, schema: WeeklyChallengeSchema },
      { name: ChallengeAttempt.name, schema: ChallengeAttemptSchema },
    ]),
  ],
  controllers: [ChallengesController, ChallengeAttemptsController, ChallengePdfReviewController],
  providers: [
    WeeklyChallengesRepository,
    ChallengeAttemptsRepository,
    ChallengesService,
  ],
  exports: [
    WeeklyChallengesRepository,
    ChallengeAttemptsRepository,
    ChallengesService,
    MongooseModule,
  ],
})
export class ChallengesModule {}
