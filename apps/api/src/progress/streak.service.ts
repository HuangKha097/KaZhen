import { Injectable, Logger, Optional } from "@nestjs/common";
import type { ClientSession } from "mongoose";
import { DailyActivitiesRepository } from "./daily-activities.repository.js";
import { StreakProtectionsRepository } from "./streak-protections.repository.js";
import { XpEventsRepository } from "./xp-events.repository.js";
import {
  addDays,
  getVietnamWeekStart,
  toVietnamLocalDate,
} from "./vietnam-time.js";
import type { StreakSummaryDto } from "./progress.dto.js";

export interface StreakTimelineCalculation {
  currentStreak: number;
  longestStreak: number;
  hasCompletedToday: boolean;
  todayLocalDate: string;
  todayStatus: "completed" | "pending";
  weekStartLocalDate: string;
  weekProtectionUsed: boolean;
  weekProtectedDate: string | null;
  canProtectToday: boolean;
  activeDaysCount: number;
  protectedDaysCount: number;
  newProtections: { weekStartLocalDate: string; protectedDate: string }[];
}

/**
 * Pure calculation function to evaluate streak and protections from a chronological
 * series of active dates and pre-existing protections up to asOfLocalDate.
 */
export function computeStreakTimeline(
  activeDatesAscending: string[],
  storedProtectionsMap: Map<string, string>,
  asOfLocalDate: string
): StreakTimelineCalculation {
  const activeSet = new Set(activeDatesAscending);
  const protectionsByWeek = new Map<string, string>(storedProtectionsMap);
  const newProtections: { weekStartLocalDate: string; protectedDate: string }[] = [];

  const todayLocalDate = asOfLocalDate;
  const todayWeekStart = getVietnamWeekStart(todayLocalDate);
  const hasCompletedToday = activeSet.has(todayLocalDate);
  const todayStatus: "completed" | "pending" = hasCompletedToday ? "completed" : "pending";

  if (activeDatesAscending.length === 0) {
    const weekProtectedDate = protectionsByWeek.get(todayWeekStart) ?? null;
    const weekProtectionUsed = weekProtectedDate !== null;
    return {
      currentStreak: 0,
      longestStreak: 0,
      hasCompletedToday: false,
      todayLocalDate,
      todayStatus: "pending",
      weekStartLocalDate: todayWeekStart,
      weekProtectionUsed,
      weekProtectedDate,
      canProtectToday: !weekProtectionUsed,
      activeDaysCount: 0,
      protectedDaysCount: protectionsByWeek.size,
      newProtections: [],
    };
  }

  const firstDate = activeDatesAscending[0]!;
  let curr = firstDate;
  let currentStreak = 0;
  let longestStreak = 0;

  // Iterate day by day from first recorded activity up to asOfLocalDate
  while (curr <= asOfLocalDate) {
    const isToday = curr === asOfLocalDate;
    const hasAct = activeSet.has(curr);
    const weekStart = getVietnamWeekStart(curr);

    if (isToday) {
      if (hasAct) {
        currentStreak = currentStreak > 0 ? currentStreak + 1 : 1;
        longestStreak = Math.max(longestStreak, currentStreak);
      } else {
        // BR-03: "Ngày hiện tại chưa kết thúc chỉ hiện cần luyện hôm nay, chưa coi là bỏ lỡ."
        // Streak remains preserved from yesterday's end state without consuming weekly protection.
      }
    } else {
      // Past finished day
      if (hasAct) {
        currentStreak = currentStreak > 0 ? currentStreak + 1 : 1;
        longestStreak = Math.max(longestStreak, currentStreak);
      } else {
        // Past day with NO activity
        if (currentStreak > 0) {
          // Streak was active
          if (protectionsByWeek.has(weekStart)) {
            const protectedDate = protectionsByWeek.get(weekStart);
            if (protectedDate === curr) {
              // This exact date was previously protected: keep streak
            } else {
              // A different date in this week was already protected:
              // BR-03: "Ngày nghỉ tiếp theo trong cùng tuần làm đứt chuỗi; lần hoạt động tiếp theo bắt đầu lại từ 1."
              currentStreak = 0;
            }
          } else {
            // Week has not used its 1-day protection yet:
            // BR-03: "Một ngày đã kết thúc không có hoạt động, khi chuỗi còn hiệu lực và tuần chưa dùng bảo vệ, được tự bảo vệ: giữ streak, không tăng."
            protectionsByWeek.set(weekStart, curr);
            newProtections.push({ weekStartLocalDate: weekStart, protectedDate: curr });
            // Keep currentStreak as is
          }
        } else {
          // currentStreak is already 0: streak is broken, no protection needed
        }
      }
    }

    curr = addDays(curr, 1);
  }

  const currentWeekProtectedDate = protectionsByWeek.get(todayWeekStart) ?? null;
  const currentWeekProtectionUsed = currentWeekProtectedDate !== null;

  return {
    currentStreak,
    longestStreak,
    hasCompletedToday,
    todayLocalDate,
    todayStatus,
    weekStartLocalDate: todayWeekStart,
    weekProtectionUsed: currentWeekProtectionUsed,
    weekProtectedDate: currentWeekProtectedDate,
    canProtectToday: !currentWeekProtectionUsed,
    activeDaysCount: activeDatesAscending.length,
    protectedDaysCount: protectionsByWeek.size,
    newProtections,
  };
}

@Injectable()
export class StreakService {
  private readonly logger = new Logger(StreakService.name);

  constructor(
    private readonly dailyActivitiesRepo: DailyActivitiesRepository,
    private readonly streakProtectionsRepo: StreakProtectionsRepository,
    @Optional() private readonly xpEventsRepo?: XpEventsRepository
  ) {}

  /**
   * Records daily activity completion for a user on a given timestamp (defaults to now).
   * Automatically derives localDate in Asia/Ho_Chi_Minh.
   * Multiple calls on the same local date are idempotent (unique index).
   */
  async recordDailyActivity(
    userId: string,
    completedAt: Date = new Date(),
    session?: ClientSession
  ): Promise<{ localDate: string; isNewDay: boolean }> {
    const localDate = toVietnamLocalDate(completedAt);
    const { isNew } = await this.dailyActivitiesRepo.recordActivity(
      userId,
      localDate,
      completedAt,
      session
    );

    return { localDate, isNewDay: isNew };
  }

  /**
   * Calculates current streak and metrics as of a specific date (defaults to now).
   * Persists any newly identified past protected days automatically without cron midnight.
   */
  async getStreakSummary(
    userId: string,
    asOfDateInput?: Date | string | number,
    session?: ClientSession
  ): Promise<StreakSummaryDto> {
    const asOfLocalDate = toVietnamLocalDate(asOfDateInput);

    // 1. Fetch user's recorded activities and protections
    const [activities, storedProtections] = await Promise.all([
      this.dailyActivitiesRepo.findByUser(userId, undefined, session),
      this.streakProtectionsRepo.findByUser(userId, session),
    ]);

    const activeDates = activities.map((a) => a.localDate);
    const protectionsMap = new Map<string, string>(
      storedProtections.map((p) => [p.weekStartLocalDate, p.protectedDate])
    );

    // 2. Compute timeline
    const calculation = computeStreakTimeline(
      activeDates,
      protectionsMap,
      asOfLocalDate
    );

    // 3. Persist any newly identified past protected days
    if (calculation.newProtections.length > 0) {
      for (const p of calculation.newProtections) {
        try {
          await this.streakProtectionsRepo.recordProtection(
            userId,
            p.weekStartLocalDate,
            p.protectedDate,
            new Date(),
            session
          );
        } catch (err) {
          // Non-blocking catch if concurrent execution already saved it
          this.logger.debug(
            `Streak protection for user ${userId} week ${p.weekStartLocalDate} already handled.`
          );
        }
      }
    }

    const totalXp = this.xpEventsRepo
      ? await this.xpEventsRepo.getUserTotalXp(userId, session)
      : 0;

    return {
      currentStreak: calculation.currentStreak,
      longestStreak: calculation.longestStreak,
      hasCompletedToday: calculation.hasCompletedToday,
      todayLocalDate: calculation.todayLocalDate,
      todayStatus: calculation.todayStatus,
      weekStartLocalDate: calculation.weekStartLocalDate,
      weekProtectionUsed: calculation.weekProtectionUsed,
      weekProtectedDate: calculation.weekProtectedDate,
      canProtectToday: calculation.canProtectToday,
      activeDaysCount: calculation.activeDaysCount,
      protectedDaysCount: calculation.protectedDaysCount,
      totalXp,
    };
  }
}
