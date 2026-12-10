import { Transform } from "class-transformer";
import { Equals, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from "class-validator";
import { OperationKeyDto, PaginationDto } from "../contract/dto.js";

export const REFUND_REASONS = ["WRONG_PLAN", "WRONG_PAYMENT", "TECHNICAL", "UNSATISFIED", "NO_LONGER_NEEDED", "OTHER"] as const;
export class CreateRefundDto extends OperationKeyDto {
  @IsIn(REFUND_REASONS) reason!: typeof REFUND_REASONS[number];
  @IsOptional() @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MaxLength(2000) description?: string;
  @Equals(true) consent!: boolean;
}
export class RefundQueryDto extends PaginationDto {
  @IsOptional() @IsIn(["PENDING", "APPROVED", "REJECTED", "REFUNDED"]) status?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(["asc", "desc"]) sort?: "asc" | "desc";
}
export class ReviewRefundDto extends OperationKeyDto {
  @IsInt() @Min(1) expectedRevision!: number;
  @IsIn(["APPROVE", "REJECT", "SETTLE"]) action!: "APPROVE" | "REJECT" | "SETTLE";
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(10) @MaxLength(500) reason!: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/) reviewToken!: string;
  @IsOptional() @Matches(/^[a-f0-9]{24}$/) settlementTransactionId?: string;
  @IsOptional() @Equals(true) settlementVerified?: boolean;
}
