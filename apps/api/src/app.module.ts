import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller.js";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "./auth/auth.module.js";
import { MediaModule } from "./media/media.module.js";
import { SpikeModule } from "./spike/spike.module.js";
import { UsersModule } from "./users/users.module.js";
import { WebhooksModule } from "./webhooks/webhooks.module.js";
import { ClassesModule } from "./classes/classes.module.js";
import { LessonsModule } from "./lessons/lessons.module.js";
import { PracticeModule } from "./practice/practice.module.js";
import { ProgressModule } from "./progress/progress.module.js";
import { databaseConfig } from "./database/database-config.js";
import { FoundationsModule } from "./database/foundations.module.js";
import { MailModule } from "./mail/mail.module.js";

import { ChallengesModule } from "./challenges/challenges.module.js";
import { OpenWorkModule } from "./open-work/open-work.module.js";
import { ChatModule } from "./chat/chat.module.js";
import { AdminModule } from "./admin/admin.module.js";
import { BillingModule } from "./billing/billing.module.js";
import { NotificationModule } from "./notifications/notification.module.js";

@Module({
  imports: [
    MongooseModule.forRootAsync({ useFactory: () => databaseConfig() }),
    FoundationsModule,
    AuthModule,
    UsersModule,
    BillingModule,
    NotificationModule,
    WebhooksModule,
    ClassesModule,
    LessonsModule,
    PracticeModule,
    ProgressModule,
    MediaModule,
    SpikeModule,
    MailModule,
    ChallengesModule,
    OpenWorkModule,
    ChatModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
