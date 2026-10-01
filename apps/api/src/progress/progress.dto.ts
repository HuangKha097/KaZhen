import { ApiProperty } from "@nestjs/swagger";

export class StreakSummaryDto {
  @ApiProperty({ description: "Current consecutive streak days count", example: 3 })
  currentStreak!: number;

  @ApiProperty({ description: "Longest consecutive streak days count ever achieved", example: 14 })
  longestStreak!: number;

  @ApiProperty({ description: "Whether the user has completed an activity today (Asia/Ho_Chi_Minh)", example: true })
  hasCompletedToday!: boolean;

  @ApiProperty({ description: "Today's calendar date in Asia/Ho_Chi_Minh (YYYY-MM-DD)", example: "2026-10-01" })
  todayLocalDate!: string;

  @ApiProperty({
    description: "Today's status: 'completed' if completed, 'pending' if not completed yet (not counted as missed yet)",
    enum: ["completed", "pending"],
    example: "completed",
  })
  todayStatus!: "completed" | "pending";

  @ApiProperty({ description: "Current week's Monday date in Asia/Ho_Chi_Minh (YYYY-MM-DD)", example: "2026-09-28" })
  weekStartLocalDate!: string;

  @ApiProperty({ description: "Whether the 1-day weekly protection has been used this week", example: false })
  weekProtectionUsed!: boolean;

  @ApiProperty({
    description: "The specific date protected this week if used, or null",
    example: null,
    nullable: true,
  })
  weekProtectedDate!: string | null;

  @ApiProperty({ description: "Whether today could still be protected by the weekly quota if missed", example: true })
  canProtectToday!: boolean;

  @ApiProperty({ description: "Total distinct days with valid activity", example: 25 })
  activeDaysCount!: number;

  @ApiProperty({ description: "Total days saved by weekly streak protection", example: 2 })
  protectedDaysCount!: number;

  @ApiProperty({ description: "Total accumulated XP from the immutable ledger", example: 120, required: false })
  totalXp?: number;
}
