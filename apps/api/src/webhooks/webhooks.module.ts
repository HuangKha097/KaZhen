import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { UsersModule } from "../users/users.module.js";
import {
  WebhookReceipt,
  WebhookReceiptSchema,
} from "./schemas/webhook-receipt.schema.js";
import { WebhooksController } from "./webhooks.controller.js";
import { WebhooksService } from "./webhooks.service.js";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebhookReceipt.name, schema: WebhookReceiptSchema },
    ]),
    UsersModule,
  ],
  controllers: [WebhooksController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
