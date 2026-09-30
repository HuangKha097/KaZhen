import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min, ValidateIf } from "class-validator";

export class AssetParamsDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(128)
  assetId!: string;
}

export class UploadSignatureDto {
  @ApiProperty({ enum: ["public", "class"] }) @IsIn(["public", "class"])
  scope!: "public" | "class";

  @ApiPropertyOptional() @ValidateIf((o) => o.scope === "class")
  @IsString() @IsNotEmpty() @MaxLength(128)
  classId?: string;

  @ApiProperty({ enum: ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"] })
  @IsIn(["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"])
  mimeType!: string;

  @ApiProperty({ minimum: 1, maximum: 20000000 }) @IsInt() @Min(1) @Max(20000000)
  sizeBytes!: number;
}

export class ConfirmUploadDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(128)
  assetId!: string;
}

export class RenewGrantDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(128)
  grantTicket!: string;
}

export class StreamQueryDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(128)
  grantTicket!: string;
}
