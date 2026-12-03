import { Module } from "@nestjs/common";
import { PdfReviewService } from "./pdf-review.service.js";

@Module({ providers: [PdfReviewService], exports: [PdfReviewService] })
export class PdfReviewModule {}
