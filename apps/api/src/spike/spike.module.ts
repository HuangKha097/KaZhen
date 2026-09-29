import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { User, UserSchema } from "../users/schemas/user.schema.js";
import {
  WebhookReceipt,
  WebhookReceiptSchema,
} from "../webhooks/schemas/webhook-receipt.schema.js";
import { SpikeController } from "./spike.controller.js";
import { SpikeService } from "./spike.service.js";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: WebhookReceipt.name, schema: WebhookReceiptSchema },
    ]),
  ],
  controllers: [SpikeController],
  providers: [SpikeService],
  exports: [SpikeService],
})
export class SpikeModule {}
