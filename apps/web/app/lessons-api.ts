import { requestApiResponse, type ApiError } from "./api-response";
export type { ApiError } from "./api-response";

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
  practiceKinds?: ("listening" | "reading" | "quiz" | "matching")[];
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

async function apiRequest<T>(endpoint: string, token: string | null, options: RequestInit = {}, allowAnonymous = false): Promise<T> {
  const response = await requestApiResponse(endpoint, token, options, allowAnonymous);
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
