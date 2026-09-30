export interface LessonContent {
  text?: string;
  pinyin?: string;
  translation?: string;
  audioAssetId?: string;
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

export interface Lesson {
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

export function formatLessonError(code: string, message: string, locale: "vi" | "en"): string {
  switch (code) {
    case "VALIDATION_ERROR":
      return locale === "vi"
        ? `Lỗi dữ liệu: ${message || "Vui lòng kiểm tra lại các trường thông tin."}`
        : `Validation error: ${message || "Please check all required fields."}`;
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
        ? "Đã vượt hạn ngạch lưu trữ Cloudinary. Vui lòng thử lại sau."
        : "Cloudinary storage quota exceeded. Please try again later.";
    case "LIMIT_FILE_SIZE":
      return locale === "vi"
        ? "Kích thước file vượt quá 20MB. Vui lòng chọn file nhỏ hơn."
        : "File size exceeds 20MB. Please select a smaller file.";
    default:
      return message || (locale === "vi" ? "Có lỗi xảy ra. Vui lòng thử lại." : "An error occurred. Please try again.");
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
            vi: `Hoạt động "${act.title}" - Câu ${num}: Bắt buộc phải có lời giải thích đáp án (BR-05).`,
            en: `Activity "${act.title}" - Question ${num}: Answer explanation is required (BR-05).`,
          });
        }
        if (unit.requiresAudio && !unit.audioAssetId?.trim()) {
          audioQuestionsAttached = false;
          errors.push({
            vi: `Hoạt động "${act.title}" - Câu ${num}: Đánh dấu yêu cầu nghe nhưng chưa gắn file audio (FR-12).`,
            en: `Activity "${act.title}" - Question ${num}: Audio question requires an attached audio file (FR-12).`,
          });
        }
      }
    } else if (act.type === "matching") {
      if (act.units.length < 2) {
        matchingPairsComplete = false;
        errors.push({
          vi: `Hoạt động ghép cặp "${act.title}" cần ít nhất 2 cặp ghép hoàn chỉnh (BR-05).`,
          en: `Matching activity "${act.title}" must have at least 2 matching pairs (BR-05).`,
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

async function apiRequest<T>(
  endpoint: string,
  token: string | null,
  options: RequestInit = {},
  allowAnonymous: boolean = false
): Promise<T> {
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

export async function fetchTeacherLessons(token: string): Promise<Lesson[]> {
  return apiRequest<Lesson[]>("/lessons", token);
}

export async function fetchAvailableLessons(
  token: string | null,
  classId?: string
): Promise<Lesson[]> {
  const query = classId ? `?classId=${encodeURIComponent(classId)}` : "";
  return apiRequest<Lesson[]>(`/lessons${query}`, token, {}, true);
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
  }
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
  }
): Promise<LessonDetail> {
  return apiRequest<LessonDetail>(`/lessons/${lessonId}`, token, {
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
    title: string;
    instructions?: string;
    order?: number;
    units: ActivityUnit[];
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
