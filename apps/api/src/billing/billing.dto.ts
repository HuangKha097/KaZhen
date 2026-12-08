import { Transform } from "class-transformer";
import { IsIn, IsString, MaxLength, MinLength } from "class-validator";
import type { BillingInterval, PaidPlanId } from "./plan-catalog.js";

export class BillingQuoteDto {
  @IsString()
  @IsIn(["student_plus", "teacher_pro"])
  planId!: PaidPlanId;

  @IsString()
  @IsIn(["MONTHLY", "YEARLY"])
  billingInterval!: BillingInterval;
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
