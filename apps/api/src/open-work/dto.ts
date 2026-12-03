import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { WRITING_STYLES, type WritingMark } from "./writing-marks.js";

export const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
export const OPERATION_KEY_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
export const CRITERION_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

// ---------------------------------------------------------------------------
// Base / Shared DTOs
// ---------------------------------------------------------------------------

export class OpenObjectIdParamDto {
  @ApiProperty({ description: "24 hex MongoDB ObjectId", pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(OBJECT_ID_REGEX)
  id!: string;
}

export class OpenClassIdParamDto {
  @ApiProperty({ description: "24 hex MongoDB ObjectId for class", pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(OBJECT_ID_REGEX)
  classId!: string;
}

export class OpenAssetDraftParamDto {
  @ApiProperty({ description: "24 hex MongoDB ObjectId for draft", pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(OBJECT_ID_REGEX)
  id!: string;

  @ApiProperty({ description: "24 hex MongoDB ObjectId for asset", pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(OBJECT_ID_REGEX)
  assetId!: string;
}

export class OpenPaginationQueryDto {
  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({ type: Number, default: 1, minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value))
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;
}

// ---------------------------------------------------------------------------
// Activity Authoring DTOs
// ---------------------------------------------------------------------------

export class OpenCriterionDto {
  @ApiProperty({ description: "Criterion identifier", pattern: "^[A-Za-z0-9_-]{1,64}$" })
  @IsString()
  @Matches(CRITERION_ID_REGEX)
  id!: string;

  @ApiProperty({ description: "Human readable name", minLength: 1, maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ description: "Description / scoring guide", maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ description: "Maximum score for this criterion", minimum: 0.1, maximum: 100 })
  @IsNumber()
  @Min(0.1)
  @Max(100)
  maxScore!: number;

  @ApiProperty({ description: "Weight of this criterion", minimum: 0.1, maximum: 100 })
  @IsNumber()
  @Min(0.1)
  @Max(100)
  weight!: number;
}

class OpenActivitySetupDto {
  @ApiPropertyOptional({ description: "Activity method policy", enum: ["audio", "text", "image", "text_image"] })
  @IsOptional()
  @IsIn(["audio", "text", "image", "text_image"])
  methodPolicy?: "audio" | "text" | "image" | "text_image";

  @ApiPropertyOptional({ type: [OpenCriterionDto], description: "Rubric criteria" })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpenCriterionDto)
  rubric?: OpenCriterionDto[];

  @ApiPropertyOptional({ description: "Optional start datetime ISO8601" })
  @IsOptional()
  @IsISO8601({ strict: true })
  opensAt?: string | null;

  @ApiPropertyOptional({ description: "Optional deadline datetime ISO8601" })
  @IsOptional()
  @IsISO8601({ strict: true })
  deadline?: string | null;
}

export class CreateOpenActivityDto extends OpenActivitySetupDto {
  @ApiProperty({ description: "Idempotency key scoped to actor and resource", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;

  @ApiProperty({ description: "Activity title", minLength: 1, maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ description: "Activity kind", enum: ["speaking", "writing"] })
  @IsIn(["speaking", "writing"])
  kind!: "speaking" | "writing";

  @ApiProperty({ description: "Teacher instructions for students", minLength: 1, maxLength: 5000 })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  instructions!: string;

  @ApiPropertyOptional({ description: "Optional reference to linked lesson", pattern: "^[a-fA-F0-9]{24}$" })
  @IsOptional()
  @Matches(OBJECT_ID_REGEX)
  lessonRef?: string;
}

export class UpdateOpenActivityDto extends OpenActivitySetupDto {
  @ApiProperty({ description: "Expected editing revision for OCC", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiPropertyOptional({ description: "Updated title", minLength: 1, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ description: "Updated instructions", minLength: 1, maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  instructions?: string;

  @ApiPropertyOptional({ description: "Limits policy version identifier" })
  @IsOptional()
  @IsString()
  policyVersion?: string;
}

export class PublishOpenActivityDto {
  @ApiProperty({ description: "Expected editing revision for OCC", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

export class ArchiveOpenActivityDto {
  @ApiProperty({ description: "Expected editing revision for OCC", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

export class ListOpenActivitiesQueryDto extends OpenPaginationQueryDto {
  @ApiPropertyOptional({ description: "Filter by status", enum: ["draft", "published", "archived"] })
  @IsOptional()
  @IsIn(["draft", "published", "archived"])
  status?: "draft" | "published" | "archived";
}

export class GetOpenActivityQueryDto {
  @ApiPropertyOptional({ description: "Specific version ID to retrieve", pattern: "^[a-fA-F0-9]{24}$" })
  @IsOptional()
  @Matches(OBJECT_ID_REGEX)
  versionId?: string;
}

// ---------------------------------------------------------------------------
// Student Draft & Working DTOs
// ---------------------------------------------------------------------------

export class CreateOpenDraftDto {
  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

class WritingMarkDto implements WritingMark {
  @ApiProperty({ minimum: 0, description: "Start offset in NFC Unicode code points (inclusive)" })
  @IsInt()
  @Min(0)
  from!: number;

  @ApiProperty({ minimum: 1, description: "End offset in NFC Unicode code points (exclusive)" })
  @IsInt()
  @Min(1)
  to!: number;

  @ApiProperty({ enum: WRITING_STYLES })
  @IsIn(WRITING_STYLES)
  style!: WritingMark["style"];
}

export class OpenDraftContentDto {
  @ApiPropertyOptional({ description: "Draft response text in NFC", maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  text?: string;

  @ApiPropertyOptional({ type: [WritingMarkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15000)
  @ValidateNested({ each: true })
  @Type(() => WritingMarkDto)
  textMarks?: WritingMarkDto[];

  @ApiPropertyOptional({ description: "Referenced audio asset ID", pattern: "^[a-fA-F0-9]{24}$" })
  @IsOptional()
  @Matches(OBJECT_ID_REGEX)
  audioAssetId?: string;

  @ApiPropertyOptional({ description: "Referenced image asset IDs", type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @Matches(OBJECT_ID_REGEX, { each: true })
  imageAssetIds?: string[];
}

export class UpdateOpenDraftDto {
  @ApiProperty({ description: "Expected draft revision for OCC", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Full draft content", type: OpenDraftContentDto })
  @ValidateNested()
  @Type(() => OpenDraftContentDto)
  content!: OpenDraftContentDto;
}

export class IssueMediaIntentDto {
  @ApiProperty({ description: "Expected draft revision", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;

  @ApiProperty({ description: "Media upload purpose", enum: ["submission_audio", "submission_image"] })
  @IsIn(["submission_audio", "submission_image"])
  purpose!: "submission_audio" | "submission_image";

  @ApiProperty({ description: "Client claimed MIME type", maxLength: 50 })
  @IsString()
  @MaxLength(50)
  claimedMime!: string;

  @ApiProperty({ description: "Client claimed file size in bytes", minimum: 1 })
  @IsInt()
  @Min(1)
  claimedBytes!: number;
}

export class ConfirmMediaIntentDto {
  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;

  @ApiProperty({ description: "Opaque provider reference", minLength: 1, maxLength: 256 })
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  providerPublicId!: string;

  @ApiProperty({ description: "Provider resource type", enum: ["video", "image"] })
  @IsIn(["video", "image"])
  providerResourceType!: "video" | "image";

  @ApiProperty({ description: "Provider delivery type", enum: ["authenticated"] })
  @IsIn(["authenticated"])
  providerDeliveryType!: "authenticated";
}

export class UnlinkDraftAssetDto {
  @ApiProperty({ description: "Expected draft revision", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

export class SubmitOpenDraftDto {
  @ApiProperty({ description: "Expected draft revision for atomic submission", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

// ---------------------------------------------------------------------------
// Submissions & Assessments DTOs
// ---------------------------------------------------------------------------

export class ReopenSubmissionDto {
  @ApiProperty({ description: "Expected submission head/slot revision", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedSlotRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

export class ListMySubmissionsQueryDto extends OpenPaginationQueryDto {
  @ApiPropertyOptional({ enum: ["speaking", "writing"] })
  @IsOptional()
  @IsIn(["speaking", "writing"])
  kind?: "speaking" | "writing";

  @ApiPropertyOptional({ description: "Optional status filter", maxLength: 50 })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: "Disallowed client override for own identity" })
  @IsOptional()
  @IsString()
  userId?: string;
}

export class TeacherQueueQueryDto extends OpenPaginationQueryDto {
  @ApiPropertyOptional({ description: "Filter by specific activity ID", pattern: "^[a-fA-F0-9]{24}$" })
  @IsOptional()
  @Matches(OBJECT_ID_REGEX)
  activityId?: string;

  @ApiPropertyOptional({ description: "Filter by status: unassessed | assessed", enum: ["unassessed", "assessed"] })
  @IsOptional()
  @IsIn(["unassessed", "assessed"])
  status?: "unassessed" | "assessed";
}

export class CriterionScoreDto {
  @ApiProperty({ description: "Criterion identifier matching rubric snapshot", pattern: "^[A-Za-z0-9_-]{1,64}$" })
  @IsString()
  @Matches(CRITERION_ID_REGEX)
  criterionId!: string;

  @ApiProperty({ description: "Assigned score (non-negative, <= criterion max)", minimum: 0 })
  @IsNumber()
  @Min(0)
  score!: number;

  @ApiPropertyOptional({ description: "Optional per-criterion feedback", maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  feedback?: string;
}

export class CreateOpenAssessmentDto {
  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;

  @ApiProperty({ description: "Expected head revision for optimistic locking", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedSubmissionHeadRevision!: number;

  @ApiProperty({ type: [CriterionScoreDto], description: "List of criterion scores" })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CriterionScoreDto)
  criterionScores!: CriterionScoreDto[];

  @ApiProperty({ description: "Overall teacher feedback (may be empty in a draft; required when publishing)", maxLength: 5000 })
  @IsString()
  @MaxLength(5000)
  overallFeedback!: string;

  @ApiPropertyOptional({ description: "Required reason if regrading an already published assessment", maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  regradeReason?: string;
}

export class UpdateOpenAssessmentDto {
  @ApiProperty({ description: "Expected mutable assessment revision for OCC (response revision, not assessmentRevision)", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ type: [CriterionScoreDto], description: "List of criterion scores" })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CriterionScoreDto)
  criterionScores!: CriterionScoreDto[];

  @ApiPropertyOptional({ description: "Overall feedback", maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  overallFeedback?: string;
}

export class PublishOpenAssessmentDto {
  @ApiProperty({ description: "Expected mutable assessment revision (response revision)", minimum: 1 })
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @ApiProperty({ description: "Idempotency operation key", pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(OPERATION_KEY_REGEX)
  operationKey!: string;
}

// ---------------------------------------------------------------------------
// Media Grant DTOs
// ---------------------------------------------------------------------------

export class IssueMediaGrantDto {
  @ApiProperty({ description: "Kind of referenced object", enum: ["draft", "submission"] })
  @IsIn(["draft", "submission"])
  referenceKind!: "draft" | "submission";

  @ApiProperty({ description: "Referenced draft or submission ObjectId", pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(OBJECT_ID_REGEX)
  referenceId!: string;

  @ApiProperty({ description: "Purpose of the grant", minLength: 1, maxLength: 50 })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  purpose!: string;
}

export class RenewMediaGrantDto {
  @ApiProperty({ description: "Existing opaque ticket string to renew", minLength: 16, maxLength: 256 })
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  oldGrantTicket!: string;

  @ApiProperty({ description: "Kind of referenced object", enum: ["draft", "submission"] })
  @IsIn(["draft", "submission"])
  referenceKind!: "draft" | "submission";

  @ApiProperty({ description: "Referenced draft or submission ObjectId", pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(OBJECT_ID_REGEX)
  referenceId!: string;
}

// ---------------------------------------------------------------------------
// Response / Projection DTOs (Audited: No PII, No Secrets, No Signed URLs)
// ---------------------------------------------------------------------------

export class OpenActivitySummaryResponseDto {
  @ApiProperty() activityId!: string;
  @ApiProperty() classId!: string;
  @ApiProperty() kind!: "speaking" | "writing";
  @ApiProperty() status!: "draft" | "published" | "archived";
  @ApiProperty() title!: string;
  @ApiPropertyOptional() publishedVersionId?: string | null;
  @ApiProperty() editingRevision!: number;
  @ApiProperty() updatedAt!: string;
}

export class OpenActivityDetailResponseDto {
  @ApiProperty() activityId!: string;
  @ApiProperty() classId!: string;
  @ApiProperty() kind!: "speaking" | "writing";
  @ApiProperty() status!: "draft" | "published" | "archived";
  @ApiProperty() title!: string;
  @ApiProperty() instructions!: string;
  @ApiProperty({ type: [OpenCriterionDto] }) rubric!: OpenCriterionDto[];
  @ApiProperty() methodPolicy!: string;
  @ApiPropertyOptional() opensAt?: string | null;
  @ApiPropertyOptional() deadline?: string | null;
  @ApiPropertyOptional() versionId?: string | null;
  @ApiProperty() editingRevision!: number;
}

export class OpenDraftResponseDto {
  @ApiProperty() draftId!: string;
  @ApiProperty() slotId!: string;
  @ApiProperty() classId!: string;
  @ApiProperty() activityVersionId!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ type: OpenDraftContentDto }) content!: OpenDraftContentDto;
  @ApiProperty() savedAt!: string;
}

export class OpenPublishedAssessmentProjectionDto {
  @ApiProperty() assessmentId!: string;
  @ApiProperty() assessmentRevision!: number;
  @ApiProperty({ type: [CriterionScoreDto] }) criterionScores!: CriterionScoreDto[];
  @ApiProperty() totalRaw!: number;
  @ApiProperty() displayTotal!: string;
  @ApiProperty() overallFeedback!: string;
  @ApiProperty() publishedAt!: string;
}

export class OpenSubmissionDetailResponseDto {
  @ApiProperty() submissionId!: string;
  @ApiProperty() slotId!: string;
  @ApiProperty() classId!: string;
  @ApiProperty() submissionRevision!: number;
  @ApiProperty({ type: OpenDraftContentDto }) content!: OpenDraftContentDto;
  @ApiProperty() submittedAt!: string;
  @ApiPropertyOptional({ type: OpenPublishedAssessmentProjectionDto, description: "Included only when published (hidden if pending)" })
  publishedAssessment?: OpenPublishedAssessmentProjectionDto | null;
}

export class TeacherQueueItemResponseDto {
  @ApiProperty() submissionId!: string;
  @ApiProperty({ description: "Internal opaque reference ID of the student (ObjectId), never Clerk ID or email" })
  studentInternalRef!: string;
  @ApiProperty({ description: "Student display name" })
  displayName!: string;
  @ApiProperty() activityId!: string;
  @ApiProperty() submissionRevision!: number;
  @ApiProperty() submittedAt!: string;
  @ApiProperty({ enum: ["unassessed", "assessed"] })
  status!: "unassessed" | "assessed";
}

export class MediaGrantTicketResponseDto {
  @ApiProperty({ description: "Opaque single-use/time-bound playback ticket" })
  opaqueTicket!: string;
  @ApiProperty() expiresAt!: string;
  @ApiProperty({ description: "Gateway relative URL for playback" })
  gatewayRoute!: string;
}
