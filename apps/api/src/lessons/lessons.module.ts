import { Module } from "@nestjs/common";
import { LessonsController } from "./lessons.controller.js";
import { PdfReviewController } from "./pdf-review.controller.js";
import { LessonsService } from "./lessons.service.js";
import { PdfReviewModule } from "../pdf-review/pdf-review.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ClassesModule } from "../classes/classes.module.js";
import { MediaModule } from "../media/media.module.js";

@Module({
  imports: [FoundationsModule, AuthModule, ClassesModule, MediaModule, PdfReviewModule],
  controllers: [LessonsController, PdfReviewController],
  providers: [LessonsService],
  exports: [LessonsService],
})
export class LessonsModule {}
