import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, Min } from "class-validator";

export class StartAttemptDto {
  @ApiProperty({ description: "24-character hexadecimal MongoDB ObjectId of Activity", pattern: "^[a-fA-F0-9]{24}$" })
  @IsString()
  @Matches(/^[a-fA-F0-9]{24}$/, { message: "activityId must be a 24-character hexadecimal ObjectId" })
  activityId!: string;

  @ApiProperty({ description: "Opaque idempotent operation key for starting attempt", minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/, { message: "operationKey must consist of 1-128 alphanumeric characters, underscores or hyphens" })
  operationKey!: string;

  @ApiPropertyOptional({ description: "Optional requested lesson/activity version", minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;
}

export class SubmitAnswerDto {
  @ApiProperty({ description: "ID of the unit/question within the activity" })
  @IsString()
  @IsNotEmpty()
  unitId!: string;

  @ApiProperty({ description: "Selected answer, joined sentence tiles, dictation text, or the flashcard rating 'review' or 'remembered'." })
  @IsString()
  @IsNotEmpty()
  answer!: string;

  @ApiProperty({ description: "Opaque idempotent operation key for submitting answer", minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/, { message: "operationKey must consist of 1-128 alphanumeric characters, underscores or hyphens" })
  operationKey!: string;
}

export class CompleteAttemptDto {
  @ApiProperty({ description: "Opaque idempotent operation key for completing attempt", minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/, { message: "operationKey must consist of 1-128 alphanumeric characters, underscores or hyphens" })
  operationKey!: string;
}

export class AttemptParamDto {
  @ApiProperty({ description: "24-character hexadecimal MongoDB ObjectId of PracticeAttempt", pattern: "^[a-fA-F0-9]{24}$" })
  @IsString()
  @Matches(/^[a-fA-F0-9]{24}$/, { message: "attemptId must be a 24-character hexadecimal ObjectId" })
  attemptId!: string;
}

export class ListAttemptsQueryDto {
  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 100 })
  @Transform(({ value }) => typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({ type: Number, default: 1, minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @Transform(({ value }) => typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page: number = 1;


  @ApiPropertyOptional({ description: "Optional filter by activityId (24-char ObjectId)" })
  @IsOptional()
  @IsString()
  @Matches(/^[a-fA-F0-9]{24}$/, { message: "activityId must be a 24-character hexadecimal ObjectId" })
  activityId?: string;

  @ApiPropertyOptional({ description: "Optional filter by lessonId (24-char ObjectId)" })
  @IsOptional()
  @IsString()
  @Matches(/^[a-fA-F0-9]{24}$/, { message: "lessonId must be a 24-character hexadecimal ObjectId" })
  lessonId?: string;

  @ApiPropertyOptional({ description: "Filter by attempt status", enum: ["in_progress", "completed", "abandoned"] })
  @IsOptional()
  @IsString()
  status?: "in_progress" | "completed" | "abandoned";
}

