import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsBase64, IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from "class-validator";
import { Transform } from "class-transformer";

const AUDIO_MIMES = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave", "audio/mp4", "audio/x-m4a"];

export class AssetParamsDto {
  @ApiProperty({ description: "Cloudinary public ID, URL-encoded in the path", maxLength: 1024 })
  @IsString() @IsNotEmpty() @MaxLength(1024)
  assetId!: string;
}

export class GrantDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(256)
  userId!: string;
}

export class RenewGrantDto extends GrantDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(256)
  grantTicket!: string;
}

export class StreamQueryDto {
  @ApiPropertyOptional() @ValidateIf((_o, value) => value !== undefined)
  @IsString() @IsNotEmpty() @MaxLength(256)
  grantTicket?: string;
}

export class UploadAudioDto {
  @ApiProperty({ format: "byte" }) @IsString() @IsNotEmpty() @IsBase64()
  fileBase64!: string;

  @ApiProperty({ enum: AUDIO_MIMES })
  @Transform(({ value }) => typeof value === "string" ? value.toLowerCase() : value)
  @IsIn(AUDIO_MIMES)
  mimetype!: string;

  @ApiPropertyOptional({ enum: ["public", "class"] })
  @ValidateIf((_o, value) => value !== undefined) @IsIn(["public", "class"])
  scope?: "public" | "class";

  @ApiPropertyOptional() @ValidateIf((o, value) => o.scope !== "public" || value !== undefined)
  @IsString() @IsNotEmpty() @MaxLength(256)
  classId?: string;

  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(256)
  ownerId!: string;
}

export class MembershipStatusDto extends GrantDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(256)
  classId!: string;

  @ApiProperty({ enum: ["pending", "approved", "revoked"] })
  @IsIn(["pending", "approved", "revoked"])
  status!: "pending" | "approved" | "revoked";
}
