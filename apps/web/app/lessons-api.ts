export interface LessonContent {
  text?: string;
  pinyin?: string;
  translation?: string;
  audioAssetId?: string | null;
}

export interface ActivityUnit {
  id: string;
  prompt: string;
  pinyin?: string;
  translation?: string;
  audioAssetId?: string;
  options?: string[];
  correctAnswer: string;
  explanation?: string;
  requiresAudio?: boolean;
}

export interface Activity {
  id: string;
  lessonVersionId?: string;
  type: "quiz" | "matching";
  readingText?: string;
  title: string;
  instructions?: string;
  order: number;
  units: ActivityUnit[];
  createdAt?: string;
  updatedAt?: string;
}

export interface LessonVersionSummary {
  id: string;
  version: number;
  status: "draft" | "published" | "archived";
  content?: LessonContent;
  publishedAt?: string;
}

export interface LessonReviewSettings {
  opensAt?: string | null;
  closesAt?: string | null;
  passScore?: number | null;
}

export interface Lesson extends LessonReviewSettings {
  id: string;
  teacherId: string;
  title: string;
  slug: string;
  description: string;
  scope: "public" | "class";
  classId?: string | null;
  status: "draft" | "published" | "archived";
  currentVersion: number;
  publishedVersion?: number | null;
  reviewSkills?: ("listening" | "reading")[];
  createdAt?: string;
  updatedAt?: string;
}

export interface LessonDetail extends Lesson {
  version?: LessonVersionSummary | null;
  activities: Activity[];
}

export interface UploadedMediaAsset {
  assetId: string;
  publicId: string;
  format: string;
  duration?: number;
  bytes?: number;
  scope: "public" | "class";
  classId?: string;
}

export interface AudioGrantResponse {
  grantTicket: string;
  expiresAt: string;
  streamUrl: string;
}

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
}

export interface PdfReviewQuestion {
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  sourcePage: number;
  sourceQuote: string;
  sourceImage?: boolean;
}

export interface PdfReview {
  questions: PdfReviewQuestion[];
  readingText: string;
  skippedPages: number[];
  ocrPages: number[];
  visualPages?: number[];
  unreadVisualPages?: number[];
  interrupted?: boolean;
}

export type PdfReviewProgress =
  | { type: "ready" }
  | { type: "page"; page: number; processed: number; total: number; stage: "read" | "ocr" | "image" | "image-skipped" | "skipped" }
  | { type: "batch"; batch: number; total: number; firstPage: number; lastPage: number; questions: number }
  | { type: "check"; batch: number; total: number; reviewed: number; accepted?: number }
  | { type: "question"; index: number; page: number; prompt: string; explanation: string };

export function formatLessonError(code: string, message: string, locale: "vi" | "en"): string {
  if (code === "LESSON_REVIEW_SCORE") return locale === "vi" ? "Ngưỡng đạt phải là số nguyên từ 0 đến 100." : "Passing score must be a whole number from 0 to 100.";
  if (code === "LESSON_REVIEW_SCHEDULE") return locale === "vi" ? "Giờ mở phải trước giờ đóng." : "Opening time must be before closing time.";
  if (code === "LESSON_REVIEW_SETTINGS_LOCKED") return locale === "vi" ? "Lịch và ngưỡng đạt được giữ theo bản đã xuất bản." : "Schedule and passing score are locked after publication.";
  switch (message === "AUTH_REQUIRED" ? "AUTH_REQUIRED" : code) {
    case "AUTH_REQUIRED":
    case "UNAUTHORIZED":
    case "UNAUTHENTICATED":
    case "SESSION_EXPIRED":
      return locale === "vi" ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : "Your session has expired. Please sign in again.";
    case "BAD_REQUEST":
    case "VALIDATION_ERROR":
      return locale === "vi" ? "Vui lòng kiểm tra thông tin đã nhập rồi thử lại." : "Check the information you entered and try again.";
    case "MEDIA_DURATION_TOO_LONG":
      return locale === "vi" ? "Tệp âm thanh dài hơn 5 phút. Hãy chọn tệp ngắn hơn." : "The audio exceeds 5 minutes. Choose a shorter file.";
    case "MEDIA_NOT_FOUND":
      return locale === "vi" ? "Không tìm thấy tệp âm thanh." : "The audio file could not be found.";
    case "UPLOAD_FAILED":
    case "UPSTREAM_MEDIA_ERROR":
    case "UPSTREAM_ERROR":
      return locale === "vi" ? "Chưa tải được âm thanh. Vui lòng chọn lại tệp và thử lại." : "The audio could not be uploaded. Choose the file and try again.";
    case "LESSON_NOT_FOUND":
    case "NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy bài học yêu cầu."
        : "The requested lesson was not found.";
    case "FORBIDDEN":
      return locale === "vi"
        ? "Bạn không có quyền thực hiện thao tác trên bài học này."
        : "You do not have permission to modify this lesson.";
    case "MEDIA_QUOTA_EXCEEDED":
      return locale === "vi"
        ? "Kho âm thanh đã đầy. Vui lòng thử lại sau."
        : "Audio storage is full. Please try again later.";
    case "LIMIT_FILE_SIZE":
    case "PAYLOAD_TOO_LARGE":
      return locale === "vi"
        ? "Kích thước file vượt quá 20MB. Vui lòng chọn file nhỏ hơn."
        : "File size exceeds 20MB. Please select a smaller file.";
    default:
      return locale === "vi" ? "Có lỗi xảy ra. Vui lòng thử lại." : "An error occurred. Please try again.";
  }
}

export interface PrePublishChecklist {
  hasActivities: boolean;
  quizUnitsComplete: boolean;
  quizExplanationsProvided: boolean;
  audioQuestionsAttached: boolean;
  matchingPairsComplete: boolean;
  classScopeValid: boolean;
  canPublish: boolean;
  errorMessages: { vi: string; en: string }[];
}

export function evaluatePublishChecklist(
  lesson: { scope: "public" | "class"; classId?: string | null },
  activities: Activity[]
): PrePublishChecklist {
  const errors: { vi: string; en: string }[] = [];

  const hasActivities = activities.length > 0;
  if (!hasActivities) {
    errors.push({
      vi: "Bài học cần có ít nhất 1 hoạt động luyện tập (trắc nghiệm hoặc ghép cặp).",
      en: "Lesson must have at least one practice activity (quiz or matching).",
    });
  }

  let quizUnitsComplete = true;
  let quizExplanationsProvided = true;
  let audioQuestionsAttached = true;
  let matchingPairsComplete = true;

  for (const act of activities) {
    if (!act.units || act.units.length === 0) {
      errors.push({
        vi: `Hoạt động "${act.title}" chưa có câu hỏi nào.`,
        en: `Activity "${act.title}" has no question units.`,
      });
      if (act.type === "quiz") quizUnitsComplete = false;
      if (act.type === "matching") matchingPairsComplete = false;
      continue;
    }

    if (act.type === "quiz") {
      for (const [idx, unit] of act.units.entries()) {
        const num = idx + 1;
        if (!unit.prompt?.trim()) {
          quizUnitsComplete = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Thiếu đề bài câu hỏi.`,
            en: `Activity "${act.title}" - Question ${num}: Missing question prompt.`,
          });
        }
        if (!unit.options || unit.options.length < 2 || unit.options.some((o) => !o.trim())) {
          quizUnitsComplete = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Cần ít nhất 2 lựa chọn trả lời không rỗng.`,
            en: `Activity "${act.title}" - Question ${num}: Must provide at least 2 non-empty options.`,
          });
        }
        if (!unit.correctAnswer?.trim()) {
          quizUnitsComplete = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Chưa chọn đáp án đúng.`,
            en: `Activity "${act.title}" - Question ${num}: Missing correct answer.`,
          });
        } else if (unit.options && !unit.options.includes(unit.correctAnswer)) {
          quizUnitsComplete = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Đáp án đúng phải nằm trong danh sách lựa chọn.`,
            en: `Activity "${act.title}" - Question ${num}: Correct answer must be among the options.`,
          });
        }
        if (!unit.explanation?.trim()) {
          quizExplanationsProvided = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Bắt buộc phải có lời giải thích đáp án.`,
            en: `Activity "${act.title}" - Question ${num}: Answer explanation is required.`,
          });
        }
        if (unit.requiresAudio && !unit.audioAssetId?.trim()) {
          audioQuestionsAttached = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Đánh dấu yêu cầu nghe nhưng chưa gắn file audio.`,
            en: `Activity "${act.title}" - Question ${num}: Audio question requires an attached audio file.`,
          });
        }
      }
    } else if (act.type === "matching") {
      if (act.units.length < 2) {
        matchingPairsComplete = false;
        errors.push({
          vi: `Hoạt động ghép cặp "${act.title}" cần ít nhất 2 cặp ghép hoàn chỉnh.`,
          en: `Matching activity "${act.title}" must have at least 2 matching pairs.`,
        });
      }
      for (const [idx, unit] of act.units.entries()) {
        const num = idx + 1;
        if (!unit.prompt?.trim() || !unit.correctAnswer?.trim()) {
          matchingPairsComplete = false;
          errors.push({
            vi: `Hoạt động ghép cặp "${act.title}" - Cặp ${num}: Thiếu từ gốc hoặc vế ghép tương ứng.`,
            en: `Matching activity "${act.title}" - Pair ${num}: Missing prompt or matching pair answer.`,
          });
        }
      }
    }
  }

  let classScopeValid = true;
  if (lesson.scope === "class" && !lesson.classId) {
    classScopeValid = false;
    errors.push({
      vi: "Bài học phạm vi lớp riêng cần chọn một lớp học hợp lệ.",
      en: "Class-scoped lesson must have an assigned class.",
    });
  }

  const canPublish =
    hasActivities &&
    quizUnitsComplete &&
    quizExplanationsProvided &&
    audioQuestionsAttached &&
    matchingPairsComplete &&
    classScopeValid;

  return {
    hasActivities,
    quizUnitsComplete,
    quizExplanationsProvided,
    audioQuestionsAttached,
    matchingPairsComplete,
    classScopeValid,
    canPublish,
    errorMessages: errors,
  };
}

async function lessonResponse(
  endpoint: string,
  token: string | null,
  options: RequestInit = {},
  allowAnonymous: boolean = false
): Promise<Response> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw {
      statusCode: 500,
      code: "API_UNAVAILABLE",
      message: "API service is unavailable",
    } as ApiError;
  }

  if (!token && !allowAnonymous) {
    throw {
      statusCode: 401,
      code: "SESSION_EXPIRED",
      message: "Session expired. Please sign in again.",
    } as ApiError;
  }

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${base}${endpoint}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    const error: ApiError = {
      statusCode: response.status,
      code: json?.code || json?.error?.code || "UNKNOWN_ERROR",
      message: json?.message || json?.error?.message || "An unexpected error occurred",
      requestId: json?.requestId,
    };
    throw error;
  }

  return response;
}

async function apiRequest<T>(endpoint: string, token: string | null, options: RequestInit = {}, allowAnonymous = false): Promise<T> {
  const response = await lessonResponse(endpoint, token, options, allowAnonymous);
  return (await response.json()).data as T;
}

export async function fetchTeacherLessons(token: string): Promise<Lesson[]> {
  return apiRequest<Lesson[]>("/lessons", token);
}

export async function fetchAvailableLessons(
  token: string | null,
  classId?: string,
  includeReview = false,
  signal?: AbortSignal
): Promise<Lesson[]> {
  const query = new URLSearchParams();
  if (classId) query.set("classId", classId);
  if (includeReview) query.set("review", "1");
  return apiRequest<Lesson[]>(`/lessons${query.size ? `?${query}` : ""}`, token, { signal }, true);
}

export async function fetchLessonDetail(token: string, lessonId: string): Promise<LessonDetail> {
  return apiRequest<LessonDetail>(`/lessons/${lessonId}`, token);
}

export async function fetchStudentLessonDetail(
  token: string | null,
  lessonId: string
): Promise<LessonDetail> {
  return apiRequest<LessonDetail>(`/lessons/${encodeURIComponent(lessonId)}`, token, {}, true);
}

export async function createLesson(
  token: string,
  payload: {
    title: string;
    description?: string;
    scope?: "public" | "class";
    classId?: string;
    content?: LessonContent;
  } & LessonReviewSettings
): Promise<LessonDetail> {
  return apiRequest<LessonDetail>("/lessons", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateLesson(
  token: string,
  lessonId: string,
  payload: {
    title?: string;
    description?: string;
    scope?: "public" | "class";
    classId?: string;
    content?: LessonContent;
  } & LessonReviewSettings
): Promise<Lesson & { activeVersion: LessonVersionSummary }> {
  return apiRequest<Lesson & { activeVersion: LessonVersionSummary }>(`/lessons/${lessonId}`, token, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function createDraftVersion(
  token: string,
  lessonId: string
): Promise<{ id: string; version: number; status: string; lessonVersionId: string; reused: boolean }> {
  return apiRequest<{ id: string; version: number; status: string; lessonVersionId: string; reused: boolean }>(
    `/lessons/${lessonId}/new-version`,
    token,
    { method: "POST" }
  );
}

export async function addActivity(
  token: string,
  lessonId: string,
  payload: {
    type: "quiz" | "matching";
    readingText?: string;
    title: string;
    instructions?: string;
    order?: number;
    expectedDraftVersionId?: string;
    units: (ActivityUnit & { pdfImage?: string })[];
  }
): Promise<Activity> {
  return apiRequest<Activity>(`/lessons/${lessonId}/activities`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function generatePdfReview(
  token: string,
  target: { lessonId: string; draftVersionId: string } | { classId: string },
  file: File,
  options: { language: "vi" | "en"; count: number; startPage?: string; endPage?: string; requirements?: string },
  signal: AbortSignal,
  onProgress: (event: PdfReviewProgress) => void,
): Promise<PdfReview> {
  const body = new FormData();
  body.set("file", file);
  if ("lessonId" in target) body.set("draftVersionId", target.draftVersionId);
  const endpoint = "lessonId" in target
    ? "/lessons/" + encodeURIComponent(target.lessonId) + "/pdf-review/stream"
    : "/classes/" + encodeURIComponent(target.classId) + "/challenges/pdf-review/stream";
  body.set("language", options.language);
  body.set("count", String(options.count));
  if (options.requirements?.trim()) body.set("requirements", options.requirements.trim());
  if (options.startPage) body.set("startPage", options.startPage);
  if (options.endPage) body.set("endPage", options.endPage);
  const watchdog = new AbortController();
  const requestSignal = AbortSignal.any([signal, watchdog.signal]);
  let timer = setTimeout(() => watchdog.abort(), 120_000);
  try {
    const response = await lessonResponse(endpoint, token, { method: "POST", body, signal: requestSignal });
    if (!response.body || !response.headers.get("Content-Type")?.includes("application/x-ndjson")) {
      throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    try {
      for (;;) {
        clearTimeout(timer);
        timer = setTimeout(() => watchdog.abort(), 40_000);
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        const lines = buffered.split("\n");
        buffered = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as PdfReviewProgress | { type: "heartbeat" } | { type: "result"; result: PdfReview } | ({ type: "error" } & ApiError);
          if (event.type === "result") return event.result;
          if (event.type === "error") throw event;
          if (event.type !== "heartbeat") onProgress(event);
        }
      }
      throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
    } finally {
      void reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  } catch (error) {
    if (watchdog.signal.aborted && !signal.aborted) throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 504 };
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderPdfReviewPage(token: string, lessonId: string, draftVersionId: string, file: File, page: number, signal: AbortSignal) {
  const body = new FormData();
  body.set("file", file);
  body.set("draftVersionId", draftVersionId);
  const response = await lessonResponse(`/lessons/${lessonId}/pdf-review/pages/${page}`, token, { method: "POST", body, signal });
  return response.blob();
}

export async function updateActivity(
  token: string,
  lessonId: string,
  activityId: string,
  payload: {
    title?: string;
    instructions?: string;
    order?: number;
    units?: ActivityUnit[];
  }
): Promise<Activity> {
  return apiRequest<Activity>(`/lessons/${lessonId}/activities/${activityId}`, token, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteActivity(
  token: string,
  lessonId: string,
  activityId: string
): Promise<{ success: boolean; deletedActivityId: string }> {
  return apiRequest<{ success: boolean; deletedActivityId: string }>(
    `/lessons/${lessonId}/activities/${activityId}`,
    token,
    { method: "DELETE" }
  );
}

export async function publishLesson(token: string, lessonId: string): Promise<any> {
  return apiRequest<any>(`/lessons/${lessonId}/publish`, token, {
    method: "POST",
  });
}

export async function archiveLesson(token: string, lessonId: string): Promise<any> {
  return apiRequest<any>(`/lessons/${lessonId}/archive`, token, {
    method: "POST",
  });
}

export async function uploadAudio(
  token: string,
  fileBase64: string,
  mimetype: string,
  options: { scope: "public" | "class"; classId?: string; ownerId?: string }
): Promise<UploadedMediaAsset> {
  const result = await apiRequest<{ status: string; asset: UploadedMediaAsset }>(
    "/media/upload",
    token,
    {
      method: "POST",
      body: JSON.stringify({
        fileBase64,
        mimetype,
        scope: options.scope,
        classId: options.classId,
        ownerId: options.ownerId || "teacher_client",
      }),
    }
  );
  return result.asset;
}

export async function grantAudioAccess(
  token: string | null,
  assetId: string,
  userId: string = "guest"
): Promise<AudioGrantResponse> {
  return apiRequest<AudioGrantResponse>(
    `/media/${encodeURIComponent(assetId)}/grant`,
    token,
    {
      method: "POST",
      body: JSON.stringify({ userId: userId || "guest" }),
    },
    true
  );
}
