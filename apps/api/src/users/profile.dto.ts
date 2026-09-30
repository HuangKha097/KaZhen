import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsString, ValidateIf } from "class-validator";

export class UpdateProfileDto {
  @ApiPropertyOptional({ type: String })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ enum: ["vi", "en"] })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(["vi", "en"])
  locale?: "vi" | "en";
}
