import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { OPEN_WORK_MODELS } from "./schemas.js";
import { OpenWorkController } from "./open-work.controller.js";
import { OpenWorkService } from "./open-work.service.js";
import { OpenWorkAuthService } from "./auth.service.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ProgressModule } from "../progress/progress.module.js";

import { OpenWorkMediaGatewayService } from "./media-gateway.service.js";
import { OpenWorkAuthGuard } from "./open-work-auth.guard.js";
import { OpenWorkReconciliationService } from "./reconciliation.service.js";

@Module({
  imports: [
    MongooseModule.forFeature(OPEN_WORK_MODELS),
    FoundationsModule,
    AuthModule,
    ProgressModule,
  ],
  controllers: [OpenWorkController],
  providers: [
    OpenWorkService,
    OpenWorkAuthService,
    OpenWorkMediaGatewayService,
    OpenWorkAuthGuard,
    OpenWorkReconciliationService,
  ],
  exports: [
    MongooseModule,
    OpenWorkService,
    OpenWorkAuthService,
    OpenWorkMediaGatewayService,
    OpenWorkAuthGuard,
    OpenWorkReconciliationService,
  ],
})
export class OpenWorkModule {}
