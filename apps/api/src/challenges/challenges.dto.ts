import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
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

export class ChallengeQuestionDto {
  @ApiPropertyOptional({ description: "ID câu hỏi (UUID), tự động tạo nếu bỏ trống" })
  @IsOptional()
  @IsString()
  questionId?: string;

  @ApiProperty({ description: "Nội dung câu hỏi (chữ Hán / pinyin / nghĩa)" })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(500)
  prompt!: string;

  @ApiPropertyOptional({ description: "Mã publicId file audio trên Cloudinary (nếu là câu hỏi nghe)" })
  @IsOptional()
  @IsString()
  audioAssetId?: string | null;

  @ApiProperty({ description: "Danh sách 2-6 lựa chọn đáp án", type: [String] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  options!: string[];

  @ApiProperty({ description: "Chỉ số đáp án đúng (0-indexed)" })
  @IsInt()
  @Min(0)
  correctIndex!: number;

  @ApiProperty({ description: "Giải thích đáp án chi tiết" })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(2000)
  explanation!: string;
}

export class CreateChallengeDto {
  @ApiProperty({ description: "Số thứ tự tuần ISO-8601 theo lịch Việt Nam (1..53)", example: 40 })
  @IsInt()
  @Min(1)
  @Max(53)
  weekNumber!: number;

  @ApiProperty({ description: "Năm theo lịch Việt Nam", example: 2026 })
  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;

  @ApiProperty({ description: "Tiêu đề thử thách tuần", example: "Thử thách tuần 40: Từ vựng HSK1" })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(100)
  title!: string;

  @ApiProperty({
    description: "Thời điểm mở đề (ISO-8601 UTC, phải >= Thứ Hai 00:00:00 UTC+7)",
    example: "2026-09-27T17:00:00.000Z",
  })
  @IsDateString()
  startAt!: string;

  @ApiProperty({
    description: "Hạn chót nộp bài (ISO-8601 UTC, phải <= Chủ nhật 23:59:59.999 UTC+7 và > startAt)",
    example: "2026-10-04T16:59:59.999Z",
  })
  @IsDateString()
  deadline!: string;

  @ApiPropertyOptional({
    description: "Danh sách câu hỏi soạn riêng cho thử thách (1..50 câu)",
    type: [ChallengeQuestionDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ChallengeQuestionDto)
  questions?: ChallengeQuestionDto[];
}

export class UpdateChallengeDto {
  @ApiPropertyOptional({ description: "Tiêu đề thử thách tuần" })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional({ description: "Số thứ tự tuần ISO-8601 theo lịch Việt Nam (1..53)" })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(53)
  weekNumber?: number;

  @ApiPropertyOptional({ description: "Năm theo lịch Việt Nam" })
  @IsOptional()
  @IsInt()
  @Min(2020)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional({ description: "Thời điểm mở đề (ISO-8601 UTC)" })
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional({ description: "Hạn chót nộp bài (ISO-8601 UTC)" })
  @IsOptional()
  @IsDateString()
  deadline?: string;

  @ApiPropertyOptional({
    description: "Danh sách câu hỏi soạn riêng (1..50 câu)",
    type: [ChallengeQuestionDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ChallengeQuestionDto)
  questions?: ChallengeQuestionDto[];
}

export class StudentQuestionDto {
  questionId!: string;
  prompt!: string;
  audioAssetId?: string | null;
  options!: string[];
}

export class StudentChallengeDto {
  id!: string;
  classId!: string;
  weekNumber!: number;
  year!: number;
  title!: string;
  status!: string;
  startAt!: Date;
  deadline!: Date;
  totalQuestions!: number;
  questions!: StudentQuestionDto[];
}

export class SaveAnswerItemDto {
  @ApiProperty({ description: "ID câu hỏi (UUID)" })
  @IsString()
  @IsNotEmpty()
  questionId!: string;

  @ApiProperty({ description: "Chỉ số đáp án đã chọn (0-indexed)" })
  @IsInt()
  @Min(0)
  selectedIndex!: number;
}

export class SaveAnswersDto {
  @ApiProperty({ description: "Revision hiện tại của client để kiểm soát OCC", example: 1 })
  @IsInt()
  @Min(1)
  revision!: number;

  @ApiProperty({ description: "Danh sách câu trả lời", type: [SaveAnswerItemDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SaveAnswerItemDto)
  answers!: SaveAnswerItemDto[];
}

export class StudentAttemptAnswerDto {
  questionId!: string;
  selectedIndex!: number;
  updatedAt!: Date;
}

export class StudentAttemptDto {
  id!: string;
  challengeId!: string;
  classId!: string;
  userId!: string;
  status!: string;
  startedAt!: Date;
  submittedAt?: Date | null;
  durationSeconds?: number | null;
  revision!: number;
  answers!: StudentAttemptAnswerDto[];
  totalQuestions!: number;
  score?: number | null;
  correctCount?: number | null;
}

export class SubmitChallengeDto {
  @ApiProperty({
    description: "Khóa thao tác idempotency (UUID v4 hoặc chuỗi ký tự hợp lệ)",
    example: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/, {
    message: "operationKey must consist of 1-128 alphanumeric characters, underscores or hyphens",
  })
  operationKey!: string;

  @ApiPropertyOptional({
    description: "Danh sách câu trả lời cuối cùng để nộp",
    type: [SaveAnswerItemDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SaveAnswerItemDto)
  answers?: SaveAnswerItemDto[];
}

export class SubmitChallengeRewardDto {
  xpAwarded!: number;
  isNewReward!: boolean;
  streakActive!: boolean;
}

export class SubmitChallengeResponseDto {
  status!: "submitted";
  attemptId!: string;
  challengeId!: string;
  submittedAt!: Date;
  publishAt!: Date;
  reward!: SubmitChallengeRewardDto;
}

export class LeaderboardItemDto {
  @ApiProperty({ description: "Thứ hạng đồng hạng (1, 1, 3)", example: 1 })
  rank!: number;

  @ApiProperty({ description: "Tên hiển thị công khai (bảo mật email/danh tính)", example: "Nguyễn Văn A" })
  displayName!: string;

  @ApiProperty({ description: "Điểm số thi đua (chưa làm tròn)", example: 85.0 })
  score!: number;

  @ApiProperty({ description: "Tổng thời gian làm bài tính bằng giây (kể cả mất mạng)", example: 125 })
  durationSeconds!: number;

  @ApiProperty({ description: "Thời điểm nộp bài", example: "2026-10-04T10:00:00.000Z" })
  submittedAt!: Date;

  @ApiPropertyOptional({ description: "Đánh dấu bài làm của chính học sinh đang xem", example: true })
  isMe?: boolean;
}

export class MyLeaderboardAnswerDto {
  questionId!: string;
  selectedIndex!: number;
  isCorrect!: boolean;
}

export class MyLeaderboardResultDto {
  rank!: number;
  displayName!: string;
  score!: number;
  durationSeconds!: number;
  submittedAt!: Date;
  correctCount!: number | null;
  totalQuestions!: number | null;
  answers!: MyLeaderboardAnswerDto[];
}

export class LeaderboardQuestionDto {
  questionId!: string;
  prompt!: string;
  audioAssetId?: string | null;
  options!: string[];
  correctIndex!: number;
  explanation!: string;
}

export class LeaderboardPaginationDto {
  page!: number;
  limit!: number;
  total!: number;
  totalPages!: number;
}

export class LeaderboardResponseDto {
  @ApiProperty({
    description: "Trạng thái công bố: 'pending_deadline' trước hạn, 'published' sau hạn",
    example: "published",
  })
  status!: "pending_deadline" | "published";

  challengeId!: string;
  classId!: string;
  title!: string;
  deadline!: Date;
  publishAt!: Date;
  isPublished!: boolean;
  totalSubmissions!: number;
  items!: LeaderboardItemDto[];
  pagination!: LeaderboardPaginationDto;
  myResult?: MyLeaderboardResultDto | null;
  questions?: LeaderboardQuestionDto[];
}

export class LeaderboardQueryDto {
  @ApiPropertyOptional({ description: "Số trang (1-indexed)", example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ description: "Số lượng phần tử trên mỗi trang (1-100)", example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

