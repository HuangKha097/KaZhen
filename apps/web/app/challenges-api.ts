/**
 * Weekly Challenges Client API & Utilities
 *
 * Implements client communication with backend challenges endpoints:
 * - GET  /classes/:classId/challenges
 * - GET  /classes/:classId/challenges/:id
 * - POST /classes/:classId/challenges
 * - PATCH /classes/:classId/challenges/:id
 * - POST /classes/:classId/challenges/:id/publish
 *
 * Adheres to BR-05, BR-07, AC-09.
 */

export interface ChallengeQuestion {
  questionId?: string;
  prompt: string;
  audioAssetId?: string | null;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TeacherChallenge {
  id: string;
  classId: string;
  weekNumber: number;
  year: number;
  title: string;
  status: "draft" | "published" | "closed";
  startAt: string;
  deadline: string;
  questions: ChallengeQuestion[];
  totalQuestions: number;
  version: number;
  isLocked: boolean;
  firstAttemptAt?: string | null;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateChallengePayload {
  weekNumber: number;
  year: number;
  title: string;
  startAt: string;
  deadline: string;
  questions?: ChallengeQuestion[];
}

export interface UpdateChallengePayload {
  weekNumber?: number;
  year?: number;
  title?: string;
  startAt?: string;
  deadline?: string;
  questions?: ChallengeQuestion[];
}

export interface StudentChallengeQuestion {
  questionId: string;
  prompt: string;
  audioAssetId?: string | null;
  options: string[];
}

export interface StudentChallenge {
  id: string;
  classId: string;
  weekNumber: number;
  year: number;
  title: string;
  status: "draft" | "published" | "closed";
  startAt: string;
  deadline: string;
  totalQuestions: number;
  questions: StudentChallengeQuestion[];
}

export interface StudentAttemptAnswer {
  questionId: string;
  selectedIndex: number;
  updatedAt: string;
}

export interface StudentAttempt {
  id: string;
  challengeId: string;
  classId: string;
  userId: string;
  status: "in_progress" | "submitted" | "expired";
  startedAt: string;
  submittedAt?: string | null;
  durationSeconds?: number | null;
  revision: number;
  answers: StudentAttemptAnswer[];
  totalQuestions: number;
  score?: number | null;
  correctCount?: number | null;
}

export interface SubmitChallengeReward {
  xpAwarded: number;
  isNewReward: boolean;
  streakActive: boolean;
}

export interface SubmitChallengeResponse {
  status: "submitted";
  attemptId: string;
  challengeId: string;
  submittedAt: string;
  publishAt: string;
  reward: SubmitChallengeReward;
}

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
}

// ============================================================================
// VIETNAM TIMEZONE & CALENDAR HELPERS (Asia/Ho_Chi_Minh - UTC+7)
// ============================================================================

export const VIETNAM_TIMEZONE = "Asia/Ho_Chi_Minh";

/**
 * Returns ISO day of week for a YYYY-MM-DD date:
 * Monday = 1, ..., Sunday = 7
 */
function getVietnamDayOfWeek(localDate: string): number {
  const [year, month, day] = localDate.split("-").map(Number);
  const d = new Date(Date.UTC(year!, month! - 1, day!));
  const dayOfWeek = d.getUTCDay();
  return dayOfWeek === 0 ? 7 : dayOfWeek;
}

function addDays(localDate: string, days: number): string {
  const [year, month, day] = localDate.split("-").map(Number);
  const d = new Date(Date.UTC(year!, month! - 1, day! + days));
  const Y = d.getUTCFullYear();
  const M = String(d.getUTCMonth() + 1).padStart(2, "0");
  const D = String(d.getUTCDate()).padStart(2, "0");
  return `${Y}-${M}-${D}`;
}

function daysBetween(d1: string, d2: string): number {
  const [y1, m1, day1] = d1.split("-").map(Number);
  const [y2, m2, day2] = d2.split("-").map(Number);
  const date1 = new Date(Date.UTC(y1!, m1! - 1, day1!));
  const date2 = new Date(Date.UTC(y2!, m2! - 1, day2!));
  return Math.round((date2.getTime() - date1.getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * Converts any Date or ISO string to Vietnam calendar date string (YYYY-MM-DD).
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

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: VIETNAM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Returns ISO week number (1..53) and year according to Vietnam timezone (Asia/Ho_Chi_Minh).
 */
export function getVietnamIsoWeekAndYear(dateInput?: Date | string | number): {
  year: number;
  weekNumber: number;
} {
  const localDate = toVietnamLocalDate(dateInput);
  const day = getVietnamDayOfWeek(localDate);
  const thursday = addDays(localDate, 4 - day);
  const [tY, tM, tD] = thursday.split("-").map(Number);
  const isoYear = new Date(Date.UTC(tY!, tM! - 1, tD!)).getUTCFullYear();

  const jan4 = `${isoYear}-01-04`;
  const jan4Day = getVietnamDayOfWeek(jan4);
  const firstThursday = addDays(jan4, 4 - jan4Day);
  const diff = daysBetween(firstThursday, thursday);
  const weekNumber = Math.round(diff / 7) + 1;
  return { year: isoYear, weekNumber };
}

/**
 * Returns start and end UTC bounds for a given ISO week in Vietnam timezone.
 * Monday 00:00:00 UTC+7 -> Sunday 17:00:00 UTC
 * Sunday 23:59:59.999 UTC+7 -> Sunday 16:59:59.999 UTC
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

  const [mY, mM, mD] = mondayLocalDate.split("-").map(Number);
  const [sY, sM, sD] = sundayLocalDate.split("-").map(Number);

  // UTC+7: 00:00:00 UTC+7 is previous day 17:00:00 UTC
  const startAtWindow = new Date(Date.UTC(mY!, mM! - 1, mD!, -7, 0, 0, 0));
  // 23:59:59.999 UTC+7 is 16:59:59.999 UTC
  const deadlineWindow = new Date(Date.UTC(sY!, sM! - 1, sD!, 16, 59, 59, 999));

  return { mondayLocalDate, sundayLocalDate, startAtWindow, deadlineWindow };
}

/**
 * Formats a UTC ISO string to an HTML <input type="datetime-local" /> value (YYYY-MM-DDTHH:mm)
 * shifted to Vietnam time (UTC+7).
 */
export function utcToVietnamDateTimeLocal(utcIso: string): string {
  if (!utcIso) return "";
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return "";
  const vnMs = d.getTime() + 7 * 60 * 60 * 1000;
  const vnDate = new Date(vnMs);
  const Y = vnDate.getUTCFullYear();
  const M = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const D = String(vnDate.getUTCDate()).padStart(2, "0");
  const h = String(vnDate.getUTCHours()).padStart(2, "0");
  const m = String(vnDate.getUTCMinutes()).padStart(2, "0");
  return `${Y}-${M}-${D}T${h}:${m}`;
}

/**
 * Parses an HTML <input type="datetime-local" /> value (YYYY-MM-DDTHH:mm) interpreted
 * as Vietnam local time (UTC+7) and converts it to a UTC ISO string.
 */
export function vietnamDateTimeLocalToUtc(vnLocal: string): string {
  if (!vnLocal) return "";
  const [datePart, timePart] = vnLocal.split("T");
  if (!datePart || !timePart) return new Date(vnLocal).toISOString();
  const [Y, M, D] = datePart.split("-").map(Number);
  const [h, m] = timePart.split(":").map(Number);
  const d = new Date(Date.UTC(Y!, M! - 1, D!, (h ?? 0) - 7, m ?? 0, 0, 0));
  return d.toISOString();
}

/**
 * Formats a UTC date string into human-readable Vietnam local time.
 */
export function formatVietnamDateTime(
  utcIso: string,
  locale: "vi" | "en" = "vi",
  includeTz = false
): string {
  if (!utcIso) return "—";
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return "—";

  const formatted = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    timeZone: VIETNAM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);

  return includeTz ? `${formatted} (UTC+7)` : formatted;
}

// ============================================================================
// ERROR FORMATTER
// ============================================================================

export function formatChallengeError(
  code: string,
  message: string,
  locale: "vi" | "en"
): string {
  switch (message === "AUTH_REQUIRED" ? "AUTH_REQUIRED" : code) {
    case "AUTH_REQUIRED":
    case "UNAUTHORIZED":
    case "UNAUTHENTICATED":
    case "SESSION_EXPIRED":
      return locale === "vi" ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : "Your session has expired. Please sign in again.";
    case "CHALLENGE_ALREADY_EXISTS_FOR_WEEK":
      return locale === "vi"
        ? "Thử thách cho tuần này trong lớp đã tồn tại. Mỗi lớp chỉ có duy nhất 1 thử thách tính hạng trong một tuần lịch."
        : "A challenge for this week already exists in this class. Each class can only have one challenge per calendar week.";
    case "CHALLENGE_LOCKED_ATTEMPTS_EXIST":
      return locale === "vi"
        ? "Đề thi đã bị khóa vì đã có học sinh bắt đầu làm bài. Để bảo đảm công bằng, đề thi không thể chỉnh sửa."
        : "This challenge is permanently locked because student attempts have already started. To ensure fairness, it cannot be edited.";
    case "CHALLENGE_NO_QUESTIONS":
      return locale === "vi"
        ? "Không thể xuất bản đề thi rỗng. Vui lòng thêm ít nhất 1 câu hỏi."
        : "Cannot publish an empty challenge. Please add at least 1 question.";
    case "CHALLENGE_INVALID_PROMPT":
      return locale === "vi"
        ? "Nội dung câu hỏi không được để trống."
        : "Question prompt cannot be empty.";
    case "CHALLENGE_INVALID_OPTIONS":
      return locale === "vi"
        ? "Mỗi câu hỏi phải có từ 2 đến 6 lựa chọn đáp án và không được để trống."
        : "Each question must have between 2 and 6 non-empty options.";
    case "CHALLENGE_INVALID_CORRECT_INDEX":
      return locale === "vi"
        ? "Chỉ số đáp án đúng không hợp lệ hoặc vượt quá số lượng lựa chọn."
        : "Invalid correct answer index or exceeds option count.";
    case "CHALLENGE_MISSING_EXPLANATION":
      return locale === "vi"
        ? "Mỗi câu hỏi thử thách bắt buộc phải có giải thích chi tiết."
        : "Each challenge question requires a detailed explanation.";
    case "CHALLENGE_QUESTION_ALREADY_PUBLIC":
      return locale === "vi"
        ? "Câu hỏi này trùng với câu luyện tập đã công khai lời giải. Thử thách tuần phải soạn câu hỏi riêng biệt."
        : "This question matches a public practice question. Weekly challenges require original questions.";
    case "CHALLENGE_START_BEFORE_WEEK_START":
      return locale === "vi"
        ? "Thời gian mở đề không được diễn ra trước Thứ Hai 00:00:00 (giờ Việt Nam) của tuần đã chọn."
        : "Challenge start time cannot be earlier than Monday 00:00:00 (Vietnam time) of the selected week.";
    case "CHALLENGE_DEADLINE_AFTER_WEEK_END":
      return locale === "vi"
        ? "Hạn chót nộp bài không được vượt quá Chủ nhật 23:59:59 (giờ Việt Nam) của tuần đã chọn."
        : "Challenge deadline cannot exceed Sunday 23:59:59 (Vietnam time) of the selected week.";
    case "CHALLENGE_INVALID_SCHEDULE":
      return locale === "vi"
        ? "Hạn chót nộp bài phải diễn ra sau thời gian mở đề."
        : "Challenge deadline must be after start time.";
    case "CHALLENGE_INVALID_WEEK_BOUNDS":
      return locale === "vi"
        ? "Thời gian mở đề và hạn chót phải nằm trọn trong tuần lịch Việt Nam đã chọn."
        : "Start time and deadline must fall strictly within the selected Vietnam calendar week.";
    case "CHALLENGE_NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy thử thách tuần này."
        : "Weekly challenge not found.";
    case "CHALLENGE_CLOSED":
      return locale === "vi"
        ? "Thử thách này đã kết thúc và không thể chỉnh sửa hay xuất bản lại."
        : "This challenge has ended and cannot be modified or republished.";
    case "DUPLICATE_QUESTION_ID":
      return locale === "vi"
        ? "Mã câu hỏi bị trùng lặp trong đề thi."
        : "Duplicate question ID found in the challenge.";
    case "CLASS_NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy lớp học được chỉ định."
        : "Class not found.";
    case "CLASS_NOT_ACTIVE":
      return locale === "vi"
        ? "Lớp học này hiện không ở trạng thái hoạt động."
        : "This class is currently not active.";
    case "FORBIDDEN":
      return locale === "vi"
        ? "Bạn không có quyền quản lý thử thách cho lớp học này."
        : "You do not have permission to manage challenges for this class.";
    case "VALIDATION_ERROR":
      return locale === "vi"
        ? "Dữ liệu nhập vào chưa hợp lệ. Vui lòng kiểm tra lại các trường thông tin."
        : "Validation error. Please verify the entered information.";
    case "CHALLENGE_ATTEMPT_NOT_FOUND":
      return locale === "vi"
        ? "Chưa có lượt làm bài nào cho thử thách này."
        : "No attempt found for this challenge.";
    case "CHALLENGE_ATTEMPT_ALREADY_SUBMITTED":
    case "CHALLENGE_ALREADY_SUBMITTED":
      return locale === "vi"
        ? "Bài làm đã được nộp từ trước."
        : "Attempt already submitted.";
    case "CHALLENGE_INCOMPLETE_SUBMISSION":
      return locale === "vi"
        ? "Bắt buộc trả lời đủ 100% câu hỏi trước khi nộp bài."
        : "All questions must be answered before submitting.";
    case "CHALLENGE_ATTEMPT_REVISION_CONFLICT":
      return locale === "vi"
        ? "Xung đột phiên lưu tạm. Dữ liệu đã được cập nhật từ một phiên làm việc khác."
        : "Autosave revision conflict. Data was updated from another session.";
    case "CHALLENGE_ATTEMPT_EXPIRED":
      return locale === "vi"
        ? "Lượt làm bài đã hết hạn."
        : "Challenge attempt has expired.";
    case "CHALLENGE_NOT_STARTED":
      return locale === "vi"
        ? "Thử thách tuần chưa đến thời điểm mở đề."
        : "Challenge has not started yet.";
    case "CHALLENGE_DEADLINE_PASSED":
      return locale === "vi"
        ? "Đã quá hạn chót nộp bài, hệ thống đã đóng cổng nhận bài."
        : "Submission deadline has passed.";
    case "CHALLENGE_NOT_PUBLISHED":
      return locale === "vi"
        ? "Thử thách tuần chưa được xuất bản."
        : "Weekly challenge is not published yet.";
    case "TEACHER_CANNOT_ATTEMPT":
      return locale === "vi"
        ? "Giáo viên sở hữu lớp không thể tham gia làm bài thử thách của lớp."
        : "Teachers cannot participate in their own class challenges.";
    case "FORBIDDEN_CLASS_ACCESS":
      return locale === "vi"
        ? "Chỉ thành viên đã được duyệt vào lớp mới có quyền tham gia thử thách này."
        : "Only approved class members can access this challenge.";
    case "CHALLENGE_INVALID_QUESTION_ID":
      return locale === "vi"
        ? "Câu hỏi không thuộc đề thi này."
        : "Question does not belong to this challenge.";
    case "CHALLENGE_INVALID_SELECTED_INDEX":
      return locale === "vi"
        ? "Lựa chọn đáp án không hợp lệ."
        : "Invalid option selected.";
    default:
      return locale === "vi" ? "Có lỗi xảy ra khi xử lý thử thách. Vui lòng thử lại." : "An unexpected error occurred. Please try again.";
  }
}

// ============================================================================
// API CLIENT IMPLEMENTATION
// ============================================================================

async function apiRequest<T>(
  endpoint: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw {
      statusCode: 500,
      code: "API_UNAVAILABLE",
      message: "API service is unavailable",
    } as ApiError;
  }

  if (!token) {
    throw {
      statusCode: 401,
      code: "SESSION_EXPIRED",
      message: "Session expired. Please sign in again.",
    } as ApiError;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.headers as Record<string, string>),
  };

  if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${base}${endpoint}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  const json = await response.json();
  if (!response.ok) {
    const error: ApiError = {
      statusCode: response.status,
      code: json.code || json.error?.code || "UNKNOWN_ERROR",
      message: json.message || json.error?.message || "An unexpected error occurred",
      requestId: json.requestId,
    };
    throw error;
  }

  return json.data as T;
}

/**
 * Fetches all challenges for a class (teacher role).
 */
export async function fetchTeacherChallenges(
  token: string,
  classId: string
): Promise<TeacherChallenge[]> {
  return apiRequest<TeacherChallenge[]>(`/classes/${classId}/challenges`, token);
}

/**
 * Fetches full detail of a specific challenge including answers & explanations (teacher role).
 */
export async function fetchTeacherChallenge(
  token: string,
  classId: string,
  challengeId: string
): Promise<TeacherChallenge> {
  return apiRequest<TeacherChallenge>(
    `/classes/${classId}/challenges/${challengeId}`,
    token
  );
}

/**
 * Creates a new weekly challenge draft for a class.
 */
export async function createChallenge(
  token: string,
  classId: string,
  payload: CreateChallengePayload
): Promise<TeacherChallenge> {
  return apiRequest<TeacherChallenge>(`/classes/${classId}/challenges`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Updates an existing challenge draft.
 */
export async function updateChallenge(
  token: string,
  classId: string,
  challengeId: string,
  payload: UpdateChallengePayload
): Promise<TeacherChallenge> {
  return apiRequest<TeacherChallenge>(
    `/classes/${classId}/challenges/${challengeId}`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * Publishes a challenge, validating all requirements before making it accessible.
 */
export async function publishChallenge(
  token: string,
  classId: string,
  challengeId: string
): Promise<TeacherChallenge> {
  return apiRequest<TeacherChallenge>(
    `/classes/${classId}/challenges/${challengeId}/publish`,
    token,
    {
      method: "POST",
    }
  );
}

/**
 * Fetches the current published challenge for a class (student role).
 * Returns questions without correct answers or explanations.
 */
export async function fetchCurrentChallenge(
  token: string,
  classId: string
): Promise<StudentChallenge | null> {
  return apiRequest<StudentChallenge | null>(
    `/classes/${classId}/challenges/current`,
    token
  );
}

/**
 * Starts or resumes a single challenge attempt (atomic find-or-create).
 */
export async function startChallengeAttempt(
  token: string,
  challengeId: string
): Promise<StudentAttempt> {
  return apiRequest<StudentAttempt>(`/challenges/${challengeId}/start`, token, {
    method: "POST",
  });
}

/**
 * Reads current challenge attempt state (startedAt, status, answers, revision).
 */
export async function fetchChallengeAttempt(
  token: string,
  challengeId: string
): Promise<StudentAttempt> {
  return apiRequest<StudentAttempt>(`/challenges/${challengeId}/attempt`, token);
}

/**
 * Saves current draft answers with OCC revision control.
 */
export async function saveChallengeAnswers(
  token: string,
  challengeId: string,
  revision: number,
  answers: { questionId: string; selectedIndex: number }[]
): Promise<StudentAttempt> {
  return apiRequest<StudentAttempt>(
    `/challenges/${challengeId}/attempt`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify({ revision, answers }),
    }
  );
}

/**
 * Submits the completed challenge attempt (atomic grading, 10 XP & streak).
 */
export async function submitChallengeAttempt(
  token: string,
  challengeId: string,
  operationKey: string,
  answers?: { questionId: string; selectedIndex: number }[]
): Promise<SubmitChallengeResponse> {
  return apiRequest<SubmitChallengeResponse>(
    `/challenges/${challengeId}/submit`,
    token,
    {
      method: "POST",
      body: JSON.stringify({ operationKey, answers }),
    }
  );
}

export interface LeaderboardItem {
  rank: number;
  displayName: string;
  score: number;
  durationSeconds: number;
  submittedAt: string;
  isMe?: boolean;
}

export interface MyLeaderboardAnswer {
  questionId: string;
  selectedIndex: number;
  isCorrect: boolean;
}

export interface MyLeaderboardResult {
  rank: number;
  displayName: string;
  score: number;
  durationSeconds: number;
  submittedAt: string;
  correctCount: number | null;
  totalQuestions: number | null;
  answers: MyLeaderboardAnswer[];
}

export interface LeaderboardQuestion {
  questionId: string;
  prompt: string;
  audioAssetId?: string | null;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LeaderboardPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface LeaderboardResponse {
  status: "pending_deadline" | "published";
  challengeId: string;
  classId: string;
  title: string;
  deadline: string;
  publishAt: string;
  isPublished: boolean;
  totalSubmissions: number;
  items: LeaderboardItem[];
  pagination: LeaderboardPagination;
  myResult?: MyLeaderboardResult | null;
  questions?: LeaderboardQuestion[];
}

export interface FetchLeaderboardOptions {
  page?: number;
  limit?: number;
}

/**
 * Fetches the class leaderboard for a challenge.
 * Before deadline, returns status: "pending_deadline" with empty items.
 * After deadline, returns status: "published" with full ranked items, questions, and explanations.
 */
export async function fetchChallengeLeaderboard(
  token: string,
  challengeId: string,
  options?: FetchLeaderboardOptions
): Promise<LeaderboardResponse> {
  const params = new URLSearchParams();
  if (options?.page) params.set("page", String(options.page));
  if (options?.limit) params.set("limit", String(options.limit));
  const query = params.toString() ? `?${params.toString()}` : "";
  return apiRequest<LeaderboardResponse>(
    `/challenges/${challengeId}/leaderboard${query}`,
    token
  );
}



