import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ClassesModule } from "../classes/classes.module.js";
import { LessonsModule } from "../lessons/lessons.module.js";
import { ProgressModule } from "../progress/progress.module.js";
import {
  MePracticeAttemptsController,
  PracticeAttemptsController,
} from "./practice.controller.js";
import { PracticeService } from "./practice.service.js";
import { PracticeAttemptsRepository } from "./practice-attempts.repository.js";
import { PracticeAnswersRepository } from "./practice-answers.repository.js";
import {
  PracticeAttempt,
  PracticeAttemptSchema,
} from "./schemas/practice-attempt.schema.js";
import {
  PracticeAnswer,
  PracticeAnswerSchema,
} from "./schemas/practice-answer.schema.js";

@Module({
  imports: [
    FoundationsModule,
    AuthModule,
    ClassesModule,
    LessonsModule,
    ProgressModule,
    MongooseModule.forFeature([
      { name: PracticeAttempt.name, schema: PracticeAttemptSchema },
      { name: PracticeAnswer.name, schema: PracticeAnswerSchema },
    ]),
  ],
  controllers: [PracticeAttemptsController, MePracticeAttemptsController],

  providers: [
    PracticeService,
    PracticeAttemptsRepository,
    PracticeAnswersRepository,
  ],
  exports: [
    PracticeService,
    PracticeAttemptsRepository,
    PracticeAnswersRepository,
  ],
})
export class PracticeModule {}
