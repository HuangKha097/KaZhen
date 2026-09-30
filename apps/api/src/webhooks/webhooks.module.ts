import { Module } from "@nestjs/common";
import { FoundationsModule } from "../database/foundations.module.js";
import { UsersModule } from "../users/users.module.js";
import { WebhooksController } from "./webhooks.controller.js";
import { WebhooksService } from "./webhooks.service.js";

@Module({
  imports: [
    FoundationsModule,
    UsersModule,
  ],
  controllers: [WebhooksController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
