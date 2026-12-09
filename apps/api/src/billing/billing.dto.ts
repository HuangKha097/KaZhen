import { Transform } from "class-transformer";
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { PaginationDto } from "../contract/dto.js";
import type { BillingInterval, PaidPlanId } from "./plan-catalog.js";

export class BillingQuoteDto {
  @IsString()
  @IsIn(["student_plus", "teacher_pro"])
  planId!: PaidPlanId;

  @IsString()
  @IsIn(["MONTHLY", "YEARLY"])
  billingInterval!: BillingInterval;
}

export class CreatePaymentOrderDto {
  @IsString()
  @IsIn(["student_plus", "teacher_pro"])
  planId!: PaidPlanId;

  @IsOptional()
  @IsString()
  @IsIn(["MONTHLY", "YEARLY"])
  billingInterval?: BillingInterval;

  @IsOptional()
  @IsString()
  @IsIn(["MONTHLY", "YEARLY"])
  billingCycle?: BillingInterval;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{8,128}$/)
  idempotencyKey?: string;
}

export class BillingOrdersQueryDto extends PaginationDto {
  @IsOptional()
  @IsString()
  @IsIn(["PENDING", "PAID", "EXPIRED", "CANCELLED", "NEEDS_REVIEW"])
  status?: "PENDING" | "PAID" | "EXPIRED" | "CANCELLED" | "NEEDS_REVIEW";
}

export class PhoneNumberInputDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(8)
  @MaxLength(32)
  phoneNumber!: string;
}

export class UpdateFullNameDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;
}
