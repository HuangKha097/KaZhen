import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

export class CreateClassDto {
  @ApiProperty({ description: "Tên lớp học", example: "Lớp Tiếng Trung Cơ Bản K1" })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({
    description: "Mã mời tham gia lớp (4-16 ký tự chữ hoặc số; tự động tạo nếu bỏ trống)",
    example: "KZH888",
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{4,16}$/, {
    message: "code must be 4-16 alphanumeric characters, dashes, or underscores",
  })
  code?: string;
}

export class JoinClassDto {
  @ApiProperty({ description: "Mã mời tham gia lớp học", example: "KZH888" })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(32)
  code!: string;
}

export class MembershipDecisionDto {
  @ApiProperty({
    description: "Trạng thái quyết định của giáo viên cho thành viên",
    enum: ["approved", "rejected", "revoked"],
    example: "approved",
  })
  @IsString()
  @IsIn(["approved", "rejected", "revoked"])
  status!: "approved" | "rejected" | "revoked";
}
