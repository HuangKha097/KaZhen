import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { PDF_REVIEW_MAX_QUESTIONS, PDF_REVIEW_MAX_READING_CHARS } from "./pdf-review-document.js";

export class LessonContentDto {
  @ApiPropertyOptional({ description: "Văn bản bài học (chữ Hán / bài đọc / hội thoại)" })
  @IsOptional()
  @IsString()
  text?: string;

  @ApiPropertyOptional({ description: "Phiên âm pinyin cho bài học" })
  @IsOptional()
  @IsString()
  pinyin?: string;

  @ApiPropertyOptional({ description: "Bản dịch nghĩa tiếng Việt / tiếng Anh" })
  @IsOptional()
  @IsString()
  translation?: string;

  @ApiPropertyOptional({ description: "Mã định danh tệp âm thanh đính kèm bài. Dùng null để gỡ tệp.", type: String, nullable: true })
  @IsOptional()
  @IsString()
  audioAssetId?: string | null;
}

class LessonReviewSettingsDto {
  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  opensAt?: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true })
  closesAt?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  passScore?: number | null;
}

export class CreateLessonDto extends LessonReviewSettingsDto {
  @ApiProperty({ description: "Tiêu đề bài học", example: "Bài 1: Xin chào & Chào hỏi" })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ description: "Mô tả ngắn gọn về bài học" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    description: "Phạm vi hiển thị của bài học",
    enum: ["public", "class"],
    default: "public",
  })
  @IsOptional()
  @IsString()
  @IsIn(["public", "class"])
  scope?: "public" | "class";

  @ApiPropertyOptional({ description: "ID lớp học nếu phạm vi là class" })
  @IsOptional()
  @IsString()
  classId?: string;

  @ApiPropertyOptional({ description: "Nội dung bài học" })
  @IsOptional()
  @ValidateNested()
  @Type(() => LessonContentDto)
  content?: LessonContentDto;
}

export class UpdateLessonDto extends LessonReviewSettingsDto {
  @ApiPropertyOptional({ description: "Tiêu đề bài học" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ description: "Mô tả bài học" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    description: "Phạm vi hiển thị của bài học",
    enum: ["public", "class"],
  })
  @IsOptional()
  @IsString()
  @IsIn(["public", "class"])
  scope?: "public" | "class";

  @ApiPropertyOptional({ description: "ID lớp học nếu phạm vi là class" })
  @IsOptional()
  @IsString()
  classId?: string;

  @ApiPropertyOptional({ description: "Nội dung bài học" })
  @IsOptional()
  @ValidateNested()
  @Type(() => LessonContentDto)
  content?: LessonContentDto;
}

export class ActivityUnitDto {
  @ApiProperty({ description: "ID duy nhất của câu hỏi hoặc cặp ghép trong hoạt động", example: "u1" })
  @IsString()
  @IsNotEmpty()
  id!: string;

  @ApiProperty({ description: "Đề bài / câu hỏi / chữ Hán", example: "你好 có nghĩa là gì?" })
  @IsString()
  @IsNotEmpty()
  prompt!: string;

  @ApiPropertyOptional({ description: "Pinyin hỗ trợ", example: "Nǐ hǎo" })
  @IsOptional()
  @IsString()
  pinyin?: string;

  @ApiPropertyOptional({ description: "Dịch nghĩa hỗ trợ" })
  @IsOptional()
  @IsString()
  translation?: string;

  @ApiPropertyOptional({ description: "Mã file audio cho câu hỏi nghe" })
  @IsOptional()
  @IsString()
  audioAssetId?: string;

  @ApiPropertyOptional({
    description: "Danh sách đáp án lựa chọn (cho câu hỏi trắc nghiệm)",
    example: ["Xin chào", "Cảm ơn", "Tạm biệt", "Xin lỗi"],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];

  @ApiProperty({ description: "Đáp án đúng (hoặc vế ghép tương ứng)", example: "Xin chào" })
  @IsString()
  @IsNotEmpty()
  correctAnswer!: string;

  @ApiPropertyOptional({
    description: "Lời giải thích vì sao đáp án đúng (bắt buộc khi xuất bản câu trắc nghiệm)",
    example: "你好 (Nǐ hǎo) là lời chào phổ biến nhất trong tiếng Trung.",
  })
  @IsOptional()
  @IsString()
  explanation?: string;

  @ApiPropertyOptional({ description: "Đánh dấu câu hỏi bắt buộc phải có audio", default: false })
  @IsOptional()
  @IsBoolean()
  requiresAudio?: boolean;
}

export class CreateActivityUnitDto extends ActivityUnitDto {
  @ApiPropertyOptional({ description: "Ảnh JPEG cắt từ trang nguồn của câu hỏi ôn PDF" })
  @IsOptional()
  @IsString()
  @MaxLength(160_000)
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/u)
  pdfImage?: string;
}

export class CreateActivityDto {
  @ApiPropertyOptional({ description: "Chỉ thêm hoạt động nếu bản nháp hiện tại khớp ID này" })
  @IsOptional()
  @IsMongoId()
  expectedDraftVersionId?: string;

  @ApiPropertyOptional({ description: "Đoạn đọc hiển thị cùng bài trắc nghiệm" })
  @IsOptional()
  @IsString()
  @MaxLength(PDF_REVIEW_MAX_READING_CHARS)
  readingText?: string;

  @ApiProperty({
    description: "Loại hoạt động luyện tập",
    enum: ["quiz", "matching"],
    example: "quiz",
  })
  @IsString()
  @IsIn(["quiz", "matching"])
  type!: "quiz" | "matching";

  @ApiProperty({ description: "Tiêu đề hoạt động", example: "Trắc nghiệm từ vựng Bài 1" })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ description: "Hướng dẫn làm bài" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  instructions?: string;

  @ApiPropertyOptional({ description: "Thứ tự hiển thị", default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  @ApiProperty({ description: "Danh sách câu hỏi hoặc cặp ghép", type: [CreateActivityUnitDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateActivityUnitDto)
  units!: CreateActivityUnitDto[];
}

export class PdfReviewDraftDto {
  @IsMongoId()
  draftVersionId!: string;
}

export class PdfReviewOptionsDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  requirements?: string;

  @IsIn(["vi", "en"])
  language!: "vi" | "en";

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PDF_REVIEW_MAX_QUESTIONS)
  count!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  startPage?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  endPage?: number;
}

export class GeneratePdfReviewDto extends PdfReviewOptionsDto {
  @IsMongoId()
  draftVersionId!: string;
}

export class UpdateActivityDto {
  @ApiPropertyOptional({ description: "Tiêu đề hoạt động" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ description: "Hướng dẫn làm bài" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  instructions?: string;

  @ApiPropertyOptional({ description: "Thứ tự hiển thị" })
  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;

  @ApiPropertyOptional({ description: "Danh sách câu hỏi hoặc cặp ghép", type: [ActivityUnitDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ActivityUnitDto)
  units?: ActivityUnitDto[];
}
