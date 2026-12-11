import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";
import { PDF_REVIEW_MAX_QUESTIONS } from "./pdf-review-document.js";
import type { PdfReviewOptions } from "./pdf-review-types.js";

export class PdfReviewOptionsDto implements PdfReviewOptions {
  @IsOptional()
  @IsUUID("4")
  operationKey?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  maxCredits?: number;

  @IsOptional()
  @IsIn(["review", "question"])
  revision?: "review" | "question";

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  requirements?: string;

  @IsIn(["vi", "en"])
  language!: "vi" | "en";

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PDF_REVIEW_MAX_QUESTIONS)
  count!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  startPage?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  endPage?: number;
}
