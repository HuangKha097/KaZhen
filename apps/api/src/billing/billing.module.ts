import { Global, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { BillingController } from "./billing.controller.js";
import { BILLING_MODELS, BillingIndexesService } from "./billing.schemas.js";
import { BillingService } from "./billing.service.js";
import { SepayWebhookController } from "./sepay-webhook.controller.js";

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([...BILLING_MODELS]),
    FoundationsModule,
    AuthModule,
  ],
  controllers: [BillingController, SepayWebhookController],
  providers: [BillingIndexesService, BillingService],
  exports: [MongooseModule, BillingIndexesService, BillingService],
})
export class BillingModule {}
