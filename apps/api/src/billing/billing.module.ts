import { Global, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { BillingController } from "./billing.controller.js";
import { BILLING_MODELS, BillingIndexesService } from "./billing.schemas.js";
import { BillingService } from "./billing.service.js";
import { RefundService } from "./refund.service.js";
import { RefundController, AdminRefundController } from "./refund.controller.js";
import { SepayWebhookController } from "./sepay-webhook.controller.js";

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([...BILLING_MODELS]),
    FoundationsModule,
    AuthModule,
  ],
  controllers: [BillingController, SepayWebhookController, RefundController, AdminRefundController],
  providers: [BillingIndexesService, BillingService, RefundService],
  exports: [MongooseModule, BillingIndexesService, BillingService, RefundService],
})
export class BillingModule {}
