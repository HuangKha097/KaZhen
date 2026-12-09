import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsString, MaxLength, ValidateIf } from "class-validator";

export class UpdateProfileDto {
  @ApiPropertyOptional({ type: String })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 32 })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(32)
  phoneNumber?: string | null;

  @ApiPropertyOptional({ enum: ["vi", "en"] })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(["vi", "en"])
  locale?: "vi" | "en";
}
