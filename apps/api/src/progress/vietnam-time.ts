/**
 * Vietnam Timezone & Calendar Utilities
 * 
 * Rules based on BR-03:
 * - Timezone: Asia/Ho_Chi_Minh (UTC+7)
 * - Day boundary: 00:00 midnight Asia/Ho_Chi_Minh
 * - Calendar week: Monday to Sunday (ISO-8601 standard)
 * - Date string format: YYYY-MM-DD
 */

export const VIETNAM_TIMEZONE = "Asia/Ho_Chi_Minh";

/**
 * Converts a Date, timestamp, or date string into a calendar date string (YYYY-MM-DD)
 * in the Asia/Ho_Chi_Minh timezone.
 */
export function toVietnamLocalDate(dateInput?: Date | string | number): string {
  const date = dateInput === undefined
    ? new Date()
    : typeof dateInput === "object"
      ? dateInput
      : new Date(dateInput);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date input for toVietnamLocalDate: ${String(dateInput)}`);
  }

  // Use Intl.DateTimeFormat with en-CA which outputs YYYY-MM-DD standard format
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: VIETNAM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Parses YYYY-MM-DD into a UTC Date object representing 00:00:00 UTC on that calendar day.
 */
export function parseLocalDate(localDate: string): Date {
  const parts = localDate.split("-").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`Invalid localDate format (expected YYYY-MM-DD): "${localDate}"`);
  }
  const [year, month, day] = parts;
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a Date object (treated in UTC) as YYYY-MM-DD.
 */
export function formatUtcToLocalDate(utcDate: Date): string {
  const year = utcDate.getUTCFullYear();
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Adds or subtracts days to a YYYY-MM-DD calendar date string.
 */
export function addDays(localDate: string, days: number): string {
  const d = parseLocalDate(localDate);
  d.setUTCDate(d.getUTCDate() + days);
  return formatUtcToLocalDate(d);
}

/**
 * Calculates number of calendar days between d1 and d2 (d2 - d1).
 */
export function daysBetween(d1: string, d2: string): number {
  const date1 = parseLocalDate(d1);
  const date2 = parseLocalDate(d2);
  const diffMs = date2.getTime() - date1.getTime();
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}

/**
 * Returns ISO day of week for a YYYY-MM-DD calendar date:
 * Monday = 1, Tuesday = 2, ..., Saturday = 6, Sunday = 7.
 * 
 * BR-03: "tuần từ thứ Hai đến Chủ nhật"
 */
export function getVietnamDayOfWeek(localDate: string): number {
  const d = parseLocalDate(localDate);
  const day = d.getUTCDay(); // 0 is Sunday, 1 is Monday, ..., 6 is Saturday
  return day === 0 ? 7 : day;
}

/**
 * Returns the Monday date (YYYY-MM-DD) of the calendar week containing localDate.
 * 
 * BR-03: "tuần từ thứ Hai đến Chủ nhật"
 */
export function getVietnamWeekStart(localDate: string): string {
  const isoDay = getVietnamDayOfWeek(localDate);
  // Subtract (isoDay - 1) days to get to Monday
  return addDays(localDate, 1 - isoDay);
}

/**
 * Returns the Sunday date (YYYY-MM-DD) of the calendar week containing localDate.
 */
export function getVietnamWeekEnd(localDate: string): string {
  const isoDay = getVietnamDayOfWeek(localDate);
  // Add (7 - isoDay) days to get to Sunday
  return addDays(localDate, 7 - isoDay);
}

/**
 * Returns the ISO-8601 week number and week-numbering year for a given date
 * in the Asia/Ho_Chi_Minh timezone.
 * 
 * BR-07: "tuần lịch Việt Nam (thứ Hai đến Chủ nhật)"
 */
export function getVietnamIsoWeekAndYear(dateInput?: Date | string | number): {
  year: number;
  weekNumber: number;
} {
  const localDate = toVietnamLocalDate(dateInput);
  const day = getVietnamDayOfWeek(localDate);
  // The Thursday of the week determines the ISO year
  const thursdayLocalDate = addDays(localDate, 4 - day);
  const isoYear = parseLocalDate(thursdayLocalDate).getUTCFullYear();
  // January 4th is always in ISO week 1
  const jan4 = `${isoYear}-01-04`;
  const jan4Day = getVietnamDayOfWeek(jan4);
  const firstThursday = addDays(jan4, 4 - jan4Day);
  const diffDays = daysBetween(firstThursday, thursdayLocalDate);
  const weekNumber = Math.round(diffDays / 7) + 1;
  return { year: isoYear, weekNumber };
}

/**
 * Returns the Monday/Sunday dates and the exact UTC start/end Date bounds
 * for a given (year, weekNumber) in Vietnam time (Asia/Ho_Chi_Minh).
 * 
 * startAtWindow: Monday 00:00:00.000 UTC+7 (Sunday 17:00:00.000 UTC)
 * deadlineWindow: Sunday 23:59:59.999 UTC+7 (Sunday 16:59:59.999 UTC)
 */
export function getVietnamWeekDateRange(year: number, weekNumber: number): {
  mondayLocalDate: string;
  sundayLocalDate: string;
  startAtWindow: Date;
  deadlineWindow: Date;
} {
  const jan4 = `${year}-01-04`;
  const jan4Day = getVietnamDayOfWeek(jan4);
  const week1Monday = addDays(jan4, 1 - jan4Day);
  const mondayLocalDate = addDays(week1Monday, (weekNumber - 1) * 7);
  const sundayLocalDate = addDays(mondayLocalDate, 6);

  const [mY, mM, mD] = mondayLocalDate.split("-").map((p) => Number.parseInt(p, 10));
  const [sY, sM, sD] = sundayLocalDate.split("-").map((p) => Number.parseInt(p, 10));

  // Vietnam is UTC+7: 00:00:00 UTC+7 = previous day 17:00:00 UTC
  const startAtWindow = new Date(Date.UTC(mY, mM - 1, mD, -7, 0, 0, 0));
  // 23:59:59.999 UTC+7 = 16:59:59.999 UTC
  const deadlineWindow = new Date(Date.UTC(sY, sM - 1, sD, 16, 59, 59, 999));

  return { mondayLocalDate, sundayLocalDate, startAtWindow, deadlineWindow };
}

/**
 * Checks whether a given Date falls within the Vietnam calendar week of (year, weekNumber).
 */
export function isDateWithinVietnamWeek(
  date: Date,
  year: number,
  weekNumber: number
): boolean {
  const { startAtWindow, deadlineWindow } = getVietnamWeekDateRange(year, weekNumber);
  const time = date.getTime();
  return time >= startAtWindow.getTime() && time <= deadlineWindow.getTime();
}
