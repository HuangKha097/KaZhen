import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ClassesRepository } from "../classes/classes.repository.js";
import { MembershipsRepository } from "../classes/memberships.repository.js";
import { UsersRepository } from "../users/users.repository.js";
import { WebhookReceiptsRepository } from "../webhooks/webhook-receipts.repository.js";
import { LessonsRepository } from "../lessons/lessons.repository.js";
import { LessonVersionsRepository } from "../lessons/lesson-versions.repository.js";
import { ActivitiesRepository } from "../lessons/activities.repository.js";
import { FOUNDATION_MODELS } from "./foundation-models.js";
import { FoundationIndexesService } from "./foundation-indexes.service.js";
import { TransactionService } from "./transaction.service.js";

const providers = [
  UsersRepository,
  ClassesRepository,
  MembershipsRepository,
  WebhookReceiptsRepository,
  LessonsRepository,
  LessonVersionsRepository,
  ActivitiesRepository,
  FoundationIndexesService,
  TransactionService,
];
@Module({ imports: [MongooseModule.forFeature(FOUNDATION_MODELS)], providers, exports: [MongooseModule, ...providers] })
export class FoundationsModule {}
