import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsInt, IsISO8601, IsString, Matches, Max, Min, ValidateIf } from "class-validator";

export class EmptyDto {}

export class PaginationDto {
  @ApiPropertyOptional({ type: Number, default: 20, minimum: 1, maximum: 100 })
  @Transform(({ value }) => typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(100)
  limit = 20;

  @ApiPropertyOptional({ type: Number, default: 1, minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @Transform(({ value }) => typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  page = 1;
}

export class OperationKeyDto {
  @ApiProperty({ description: "Opaque key scoped to authenticated actor, operation and resource; reuse only for retries.", minLength: 1, maxLength: 128, pattern: "^[A-Za-z0-9_-]{1,128}$" })
  @IsString() @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  operationKey!: string;
}

export class ObjectIdDto {
  @ApiProperty({ pattern: "^[a-fA-F0-9]{24}$" })
  @Matches(/^[a-fA-F0-9]{24}$/)
  id!: string;
}

export class UtcTimestampDto {
  @ApiPropertyOptional({ format: "date-time", description: "ISO-8601 UTC with Z, millisecond precision." })
  @ValidateIf((_object, value) => value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  @IsISO8601({ strict: true, strictSeparator: true })
  timestamp?: string;
}
