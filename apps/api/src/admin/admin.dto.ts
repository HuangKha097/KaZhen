import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { OperationKeyDto, PaginationDto } from "../contract/dto.js";
import { ADMIN_ROLES } from "./admin-permissions.js";
import { RESTRICTION_TYPES } from "./admin.schemas.js";

export const ACTION_INTENT_TYPES = [
  "grant_admin_role",
  "revoke_admin_role",
  "revoke_admin",
  "update_system_settings",
  "media_cleanup",
  "export_audit_events",
  "update_security_rule",
] as const;
export type ActionIntentType = typeof ACTION_INTENT_TYPES[number];

export class AdminMutationDto extends OperationKeyDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

export class AdminOccMutationDto extends AdminMutationDto {
  @IsInt()
  @Min(0)
  expectedRevision!: number;
}

export class CreateActionIntentDto extends AdminMutationDto {
  @IsString()
  @IsIn([...ACTION_INTENT_TYPES])
  action!: ActionIntentType;

  @IsObject()
  payload!: Record<string, unknown>;
}

export class ConfirmActionIntentDto extends AdminMutationDto {
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  payloadHash!: string;
}

export class IntentExecutionDto extends ConfirmActionIntentDto {
  @IsString()
  @Matches(/^[a-fA-F0-9]{24}$/)
  intentId!: string;
}

export class AuditEventsQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(128)
  actorId?: string;

  @IsOptional() @IsString() @MaxLength(128)
  action?: string;

  @IsOptional() @IsString() @MaxLength(64)
  targetType?: string;

  @IsOptional() @IsString() @MaxLength(128)
  targetId?: string;

  @IsOptional() @IsIn(["success", "denied"])
  outcome?: "success" | "denied";

  @IsOptional() @IsISO8601({ strict: true })
  from?: string;

  @IsOptional() @IsISO8601({ strict: true })
  to?: string;
}

export class AuditVerifyQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value))
  @IsInt() @Min(1)
  fromSeq?: number;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value))
  @IsInt() @Min(1)
  toSeq?: number;
}

export class AdminUsersQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(120)
  query?: string;

  @IsOptional() @IsIn(["student", "teacher"])
  role?: "student" | "teacher";

  @IsOptional() @IsIn(["active", "suspended", "deleted"])
  status?: "active" | "suspended" | "deleted";
}

export class ChangeUserRoleDto extends AdminOccMutationDto {
  @IsIn(["student", "teacher"])
  role!: "student" | "teacher";
}

export class AdminTeacherAppsQueryDto {
  @IsOptional() @IsString() @MaxLength(32)
  status?: string;

  @IsOptional() @IsString() @MaxLength(128)
  after?: string;
}

export class AdminReviewTeacherAppDto extends AdminMutationDto {
  @IsInt() @Min(1)
  revision!: number;

  @IsIn(["APPROVED", "REJECTED", "NEEDS_REVISION", "SUSPENDED"])
  action!: "APPROVED" | "REJECTED" | "NEEDS_REVISION" | "SUSPENDED";

  @IsOptional() @IsString() @MaxLength(1000)
  note?: string;
}

export class AdminClassesQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(120)
  query?: string;

  @IsOptional() @IsString() @MaxLength(32)
  status?: string;

  @IsOptional() @IsString() @MaxLength(128)
  teacherId?: string;
}

export class AdminLessonsQueryDto extends PaginationDto {
  @IsOptional() @IsIn(["public"])
  scope?: "public";

  @IsOptional() @IsIn(["draft", "published", "archived"])
  status?: "draft" | "published" | "archived";

  @IsOptional() @IsString() @MaxLength(120)
  query?: string;
}

export class AdminMediaOrphansQueryDto extends PaginationDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value))
  @IsInt() @Min(0) @Max(8760)
  graceHours?: number;
}

export class AdminAiAccountsQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(120)
  query?: string;

  @IsOptional() @IsIn(["free", "student_plus", "teacher_pro", "paid"])
  plan?: string;
}

export class AdjustAiEntitlementDto extends AdminMutationDto {
  @IsOptional() @IsInt() @Min(-100_000) @Max(100_000)
  delta?: number;

  @IsOptional() @IsIn(["free", "student_plus", "teacher_pro"])
  plan?: "free" | "student_plus" | "teacher_pro";

  @IsOptional() @IsIn(["MONTHLY", "YEARLY"])
  billingInterval?: "MONTHLY" | "YEARLY";

  @IsOptional() @IsInt() @Min(1) @Max(366)
  planDays?: number;
}

export class ManageUserPhoneDto extends AdminMutationDto {
  @IsIn(["release", "rebind"])
  action!: "release" | "rebind";

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(8)
  @MaxLength(32)
  newPhoneNumber?: string;
}

export class AdminAiFeedbackQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(64)
  reason?: string;
}

export class AdminOpsStatusQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(32)
  status?: string;
}

export class AdminPaymentOrdersQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(120)
  query?: string;

  @IsOptional() @IsIn(["PENDING", "PAID", "EXPIRED", "CANCELLED", "NEEDS_REVIEW"])
  status?: string;

  @IsOptional() @IsIn(["student_plus", "teacher_pro"])
  planId?: string;

  @IsOptional() @IsIn(["MONTHLY", "YEARLY"])
  billingInterval?: string;

  @IsOptional() @IsIn(["sandbox", "live"])
  environment?: "sandbox" | "live";

  @IsOptional() @IsISO8601({ strict: true })
  from?: string;

  @IsOptional() @IsISO8601({ strict: true })
  to?: string;
}

export class AdminPaymentTransactionsQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(120)
  query?: string;

  @IsOptional()
  @IsIn(["REQUIRES_ACTION", "UNMATCHED", "NEEDS_REVIEW", "PROCESSED", "RECONCILED", "IGNORED", "RECEIVED"])
  processingStatus?: string;

  @IsOptional() @IsIn(["sandbox", "live"])
  environment?: "sandbox" | "live";

  @IsOptional() @IsISO8601({ strict: true })
  from?: string;

  @IsOptional() @IsISO8601({ strict: true })
  to?: string;
}

export class AdminPaymentsOverviewQueryDto {
  @IsOptional() @IsIn(["sandbox", "live"])
  environment?: "sandbox" | "live";
}

export class ReconcilePaymentTransactionDto extends AdminMutationDto {
  @IsIn(["approve_and_activate", "mark_resolved"])
  action!: "approve_and_activate" | "mark_resolved";

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Matches(/^[a-fA-F0-9]{24}$/)
  paymentOrderId?: string;
}

export class AdminPrincipalsQueryDto extends PaginationDto {
  @IsOptional() @IsIn(["active", "revoked"])
  status?: "active" | "revoked";

  @IsOptional() @IsIn([...ADMIN_ROLES])
  role?: string;
}

export class AdminSessionsQueryDto extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(128)
  adminId?: string;

  @IsOptional()
  @Transform(({ value }) => (value === "true" ? true : value === "false" ? false : value))
  @IsBoolean()
  activeOnly?: boolean;
}

export class AuditExportFiltersDto {
  @IsOptional() @IsString() @MaxLength(128)
  actorId?: string;

  @IsOptional() @IsString() @MaxLength(128)
  action?: string;

  @IsOptional() @IsString() @MaxLength(64)
  targetType?: string;

  @IsOptional() @IsString() @MaxLength(128)
  targetId?: string;

  @IsOptional() @IsIn(["success", "denied"])
  outcome?: "success" | "denied";
}

export class ExportAuditExcelDto extends IntentExecutionDto {
  @IsISO8601({ strict: true })
  from!: string;

  @IsISO8601({ strict: true })
  to!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AuditExportFiltersDto)
  filters?: AuditExportFiltersDto;
}

export class AdminSecurityCasesQueryDto extends PaginationDto {
  @IsOptional() @IsIn(["open", "acknowledged", "resolved", "false_positive"])
  status?: "open" | "acknowledged" | "resolved" | "false_positive";

  @IsOptional() @IsIn(["low", "medium", "high"])
  severity?: "low" | "medium" | "high";

  @IsOptional() @IsString() @MaxLength(128)
  userId?: string;
}

export class CreateUserRestrictionDto extends AdminMutationDto {
  @IsIn([...RESTRICTION_TYPES])
  type!: typeof RESTRICTION_TYPES[number];

  @IsOptional() @IsISO8601({ strict: true })
  expiresAt?: string;
}
