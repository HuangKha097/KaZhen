export type FlashcardRating = "review" | "remembered";

export interface PracticeAttempt {
  id: string;
  userId: string;
  activityId: string;
  lessonId: string;
  lessonVersionId: string;
  version: number;
  status: "in_progress" | "completed" | "abandoned";
  score: number | null;
  scoreFormatted: string | null;
  rawScore: number | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeUnit {
  id: string;
  prompt: string;
  pinyin?: string;
  translation?: string;
  audioAssetId?: string | null;
  hasPdfImage?: boolean;
  options: string[];
  requiresAudio?: boolean;
  answered?: boolean;
  correctAnswer?: string;
  explanation?: string;
}

export interface PracticeProgress {
  totalUnits: number;
  answeredUnits: number;
  correctUnits: number;
  incorrectUnits: number;
  isComplete: boolean;
  score: number | null;
  scoreFormatted: string | null;
  rawScore: number | null;
}

export interface RecordedAnswer {
  id: string;
  unitId: string;
  firstAnswer: string;
  isCorrect: boolean | null;
  scoreUnits: number | null;
  rating?: FlashcardRating;
  acceptedAt: string;
}

export interface SubmitAnswerFeedback {
  isCorrect: boolean;
  correctAnswer: string;
  explanation: string;
  submittedAnswer: string;
}

interface ScoredAnswerResponse {
  id: string;
  attemptId: string;
  unitId: string;
  firstAnswer: string;
  isCorrect: boolean;
  scoreUnits: number;
  acceptedAt: string;
  isFirstAnswer: boolean;
  correctAnswer: string;
  explanation: string;
  feedback: SubmitAnswerFeedback;
  score: number;
  scoreFormatted: string;
  rawScore: number;
  progress: PracticeProgress;
}

export type SubmitAnswerResponse = ScoredAnswerResponse | (RecordedAnswer & {
  attemptId: string; rating: FlashcardRating; progress: PracticeProgress;
  score: null; scoreFormatted: null; rawScore: null;
});

export interface PracticeAttemptSummary {
  id: string;
  userId: string;
  activityId: string;
  lessonId: string;
  lessonTitle: string;
  activityTitle: string;
  activityType: "quiz" | "matching" | string;
  scope: "public" | "class";
  version: number;
  status: "in_progress" | "completed" | "abandoned";
  score: number | null;
  scoreFormatted: string | null;
  rawScore: number | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  hasContentAccess: boolean;
  contentRestricted: boolean;
}

export interface ListAttemptsResponse {
  data: PracticeAttemptSummary[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface GetAttemptResponse {
  attempt: PracticeAttempt;
  hasContentAccess?: boolean;
  contentRestricted?: boolean;
  restrictionNotice?: string;
  activity: {
    id: string;
    type: "quiz" | "matching" | string;
    title: string;
    instructions?: string;
    order: number;
    units: PracticeUnit[];
    matchingChoices?: string[];
    playbackRates?: number[];
    pdfSourceNames?: string[];
  };
  answers: RecordedAnswer[];
  progress: PracticeProgress;
}


export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
}

export function generateOperationKey(prefix: string = "op"): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function formatPracticeError(code: string, message: string, locale: "vi" | "en"): string {
  switch (message === "AUTH_REQUIRED" ? "AUTH_REQUIRED" : code) {
    case "VALIDATION_ERROR":
      return locale === "vi" ? "Vui lòng kiểm tra câu trả lời rồi thử lại." : "Check your answer and try again.";
    case "NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy lượt làm bài hoặc câu hỏi yêu cầu."
        : "The requested practice attempt or question was not found.";
    case "FORBIDDEN":
      return locale === "vi"
        ? "Bạn không có quyền truy cập lượt làm bài này."
        : "You do not have access to this practice attempt.";
    case "CONFLICT":
      return locale === "vi"
        ? "Thao tác gửi câu trả lời bị xung đột. Vui lòng thử lại."
        : "Operation conflict. Please try again.";
    case "AUTH_REQUIRED":
    case "UNAUTHORIZED":
    case "UNAUTHENTICATED":
    case "SESSION_EXPIRED":
      return locale === "vi"
        ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục luyện tập."
        : "Session expired. Please sign in again to continue.";
    default:
      return locale === "vi" ? "Có lỗi xảy ra trong quá trình luyện tập. Vui lòng thử lại." : "An error occurred during practice. Please try again.";
  }
}

async function apiRequest<T>(
  endpoint: string,
  token: string | null,
  options: RequestInit = {},
  paginated = false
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
    ...(options.headers as Record<string, string>),
    Authorization: `Bearer ${token}`,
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

  return (paginated ? json : json.data) as T;
}

export interface ClassReviewResult {
  id: string;
  displayName: string;
  activityTitle: string;
  version: number;
  score: number | null;
  completedAt: string | null;
}

export function fetchClassReviewResults(token: string, lessonId: string, page: number, signal?: AbortSignal) {
  return apiRequest<{ data: ClassReviewResult[]; meta: { page: number; totalPages: number } }>(
    `/practice-attempts/class-lesson/${encodeURIComponent(lessonId)}/results?page=${page}`, token, { signal }, true
  );
}

export async function startPracticeAttempt(
  token: string,
  activityId: string,
  version?: number,
  operationKey?: string
): Promise<PracticeAttempt> {
  const opKey = operationKey || generateOperationKey("start");
  return apiRequest<PracticeAttempt>("/practice-attempts", token, {
    method: "POST",
    body: JSON.stringify({
      activityId,
      operationKey: opKey,
      ...(version ? { version } : {}),
    }),
  });
}

export async function submitPracticeAnswer(
  token: string,
  attemptId: string,
  unitId: string,
  answer: string,
  operationKey?: string
): Promise<SubmitAnswerResponse> {
  const opKey = operationKey || generateOperationKey("ans");
  return apiRequest<SubmitAnswerResponse>(`/practice-attempts/${attemptId}/answers`, token, {
    method: "POST",
    body: JSON.stringify({
      unitId,
      answer,
      operationKey: opKey,
    }),
  });
}

export async function getPracticeAttempt(
  token: string,
  attemptId: string
): Promise<GetAttemptResponse> {
  return apiRequest<GetAttemptResponse>(`/practice-attempts/${attemptId}`, token, {
    method: "GET",
  });
}

export async function getPracticeQuestionImage(token: string, attemptId: string, unitId: string, signal: AbortSignal) {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) throw new Error("API service is unavailable");
  const response = await fetch(`${base}/practice-attempts/${encodeURIComponent(attemptId)}/units/${encodeURIComponent(unitId)}/image`, {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
  });
  if (!response.ok) throw new Error("Could not load the question image");
  return response.blob();
}

export async function listPracticeAttempts(
  token: string,
  options?: {
    page?: number;
    limit?: number;
    activityId?: string;
    lessonId?: string;
    status?: "in_progress" | "completed" | "abandoned";
  }
): Promise<ListAttemptsResponse> {
  const query = new URLSearchParams();
  if (options?.page) query.set("page", String(options.page));
  if (options?.limit) query.set("limit", String(options.limit));
  if (options?.activityId) query.set("activityId", options.activityId);
  if (options?.lessonId) query.set("lessonId", options.lessonId);
  if (options?.status) query.set("status", options.status);

  const qs = query.toString();
  const endpoint = qs ? `/practice-attempts?${qs}` : "/practice-attempts";

  return apiRequest<ListAttemptsResponse>(endpoint, token, {
    method: "GET",
  }, true);
}

export interface CompleteAttemptResponse {
  attempt: PracticeAttempt;
  score: number | null;
  scoreFormatted: string | null;
  rawScore: number | null;
  xpAwarded: number;
  totalXp: number;
  isNewCompletion: boolean;
  isReplay: boolean;
  progress: PracticeProgress;
}

export async function completePracticeAttempt(
  token: string,
  attemptId: string,
  operationKey?: string
): Promise<CompleteAttemptResponse> {
  const opKey = operationKey || generateOperationKey("comp");
  return apiRequest<CompleteAttemptResponse>(`/practice-attempts/${attemptId}/complete`, token, {
    method: "POST",
    body: JSON.stringify({
      operationKey: opKey,
    }),
  });
}

export interface StudentProgress {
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
  totalXp?: number;
}

export async function fetchStudentProgress(token: string): Promise<StudentProgress> {
  return apiRequest<StudentProgress>("/me/progress", token, { method: "GET" });
}
