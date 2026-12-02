import { Module } from "@nestjs/common";
import { LessonsController } from "./lessons.controller.js";
import { PdfReviewController } from "./pdf-review.controller.js";
import { LessonsService } from "./lessons.service.js";
import { PdfReviewService } from "./pdf-review.service.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ClassesModule } from "../classes/classes.module.js";

@Module({
  imports: [FoundationsModule, AuthModule, ClassesModule],
  controllers: [LessonsController, PdfReviewController],
  providers: [LessonsService, PdfReviewService],
  exports: [LessonsService, PdfReviewService],
})
export class LessonsModule {}
