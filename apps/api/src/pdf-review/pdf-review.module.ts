import { Module } from "@nestjs/common";
import { PdfReviewService } from "./pdf-review.service.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { HybridStore } from "./hybrid-store.js";
import { HybridEngine } from "./hybrid-engine.js";
import { PdfEntitlementController } from "./pdf-entitlement.controller.js";
import { AuthModule } from "../auth/auth.module.js";

@Module({ imports: [FoundationsModule, AuthModule], controllers: [PdfEntitlementController], providers: [PdfReviewService, HybridStore, HybridEngine], exports: [PdfReviewService, HybridStore, HybridEngine] })
export class PdfReviewModule {}
