import type { ApiError } from "./classes-api";

export type OpenActivityKind = "speaking" | "writing";
export type OpenActivityStatus = "draft" | "published" | "archived";
export type OpenMethodPolicy = "audio" | "text" | "image" | "text_image";

export interface OpenCriterion {
  id: string;
  name: string;
  description?: string;
  maxScore: number;
  weight: number;
}

export interface OpenActivitySummary {
  activityId: string;
  classId: string;
  kind: OpenActivityKind;
  status: OpenActivityStatus;
  title: string;
  publishedVersionId: string | null;
  editingRevision: number;
  updatedAt: string;
}

export interface OpenActivityDetail {
  activityId: string;
  classId: string;
  kind: OpenActivityKind;
  status: OpenActivityStatus;
  title: string;
  instructions: string;
  rubric: OpenCriterion[];
  methodPolicy: OpenMethodPolicy;
  opensAt: string | null;
  deadline: string | null;
  versionId: string | null;
  editingRevision: number;
}

export interface CreateOpenActivityPayload {
  operationKey: string;
  title: string;
  kind: OpenActivityKind;
  instructions: string;
  lessonRef?: string;
  methodPolicy?: OpenMethodPolicy;
  rubric?: OpenCriterion[];
  opensAt?: string | null;
  deadline?: string | null;
}

export interface UpdateOpenActivityPayload {
  expectedRevision: number;
  title?: string;
  instructions?: string;
  methodPolicy?: OpenMethodPolicy;
  rubric?: OpenCriterion[];
  opensAt?: string | null;
  deadline?: string | null;
}

export interface PublishOpenActivityPayload {
  expectedRevision: number;
  operationKey: string;
}

export interface ArchiveOpenActivityPayload {
  expectedRevision: number;
  operationKey: string;
}

export interface PageResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages?: number;
    hasMore: boolean;
  };
}

export type WritingMark = { from: number; to: number; style: "bold" | "italic" | "underline" };

export interface OpenDraftContent {
  text: string;
  textMarks?: WritingMark[];
  audioAssetId: string | null;
  imageAssetIds: string[];
}

export interface OpenSubmissionDraft {
  draftId: string;
  slotId: string;
  classId: string;
  activityVersionId: string;
  revision: number;
  content: OpenDraftContent;
  savedAt: string;
}

export interface CreateOpenDraftPayload {
  operationKey: string;
}

export interface UpdateOpenDraftPayload {
  expectedRevision: number;
  content: {
    text?: string;
    textMarks?: WritingMark[];
    audioAssetId?: string | null;
    imageAssetIds?: string[];
  };
}

export interface UnlinkDraftAssetPayload {
  expectedRevision: number;
  operationKey: string;
}

export interface RevisionConflictError extends ApiError {
  currentRevision?: number;
}

async function apiRequest<T>(
  endpoint: string,
  token: string,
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
    const error: ApiError & { currentRevision?: number } = {
      statusCode: response.status,
      code: json.code || json.error?.code || "UNKNOWN_ERROR",
      message: json.message || json.error?.message || "An unexpected error occurred",
      requestId: json.requestId,
      currentRevision: json.error?.currentRevision ?? json.currentRevision,
    };
    throw error;
  }

  if (json.meta !== undefined) {
    return { data: Array.isArray(json.data) ? json.data : [], meta: json.meta } as T;
  }

  return json.data as T;
}

export async function fetchTeacherOpenActivities(
  token: string,
  classId: string,
  page = 1,
  limit = 20
): Promise<PageResult<OpenActivitySummary>> {
  return apiRequest<PageResult<OpenActivitySummary>>(
    `/classes/${classId}/open-activities?page=${page}&limit=${limit}`,
    token
  );
}

export async function fetchStudentOpenActivities(
  token: string,
  classId: string,
  page = 1,
  limit = 20
): Promise<PageResult<OpenActivitySummary>> {
  return apiRequest<PageResult<OpenActivitySummary>>(
    `/classes/${classId}/open-activities?page=${page}&limit=${limit}`,
    token
  );
}

export async function createOrResumeStudentDraft(
  token: string,
  activityId: string,
  payload: CreateOpenDraftPayload
): Promise<{
  slotId: string;
  draftId: string;
  pinnedVersionId: string;
  revision: number;
  content: OpenDraftContent;
}> {
  return apiRequest(
    `/open-activities/${encodeURIComponent(activityId)}/draft`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchStudentDraft(
  token: string,
  draftId: string
): Promise<OpenSubmissionDraft> {
  return apiRequest<OpenSubmissionDraft>(
    `/open-submission-drafts/${draftId}`,
    token
  );
}

export async function updateStudentDraft(
  token: string,
  draftId: string,
  payload: UpdateOpenDraftPayload
): Promise<OpenSubmissionDraft> {
  return apiRequest<OpenSubmissionDraft>(
    `/open-submission-drafts/${draftId}`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function unlinkStudentDraftAsset(
  token: string,
  draftId: string,
  assetId: string,
  payload: UnlinkDraftAssetPayload
): Promise<{
  draftId: string;
  detachedAssetId: string;
  revision: number;
}> {
  return apiRequest(
    `/open-submission-drafts/${draftId}/assets/${assetId}`,
    token,
    {
      method: "DELETE",
      body: JSON.stringify(payload),
    }
  );
}

export interface IssueMediaIntentPayload {
  expectedRevision: number;
  operationKey: string;
  purpose: "submission_audio" | "submission_image";
  claimedMime: string;
  claimedBytes: number;
}

export interface MediaIntentResponse {
  intentId: string;
  providerPublicId: string;
  resourceType: "video" | "image";
  deliveryType: "authenticated";
  uploadUrl: string;
  apiKey: string;
  signature: string;
  timestamp: number;
  expiresAt: string;
}

export async function issueDraftMediaIntent(
  token: string,
  draftId: string,
  payload: IssueMediaIntentPayload
): Promise<MediaIntentResponse> {
  return apiRequest<MediaIntentResponse>(
    `/open-submission-drafts/${draftId}/media-intents`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export interface ConfirmMediaIntentPayload {
  operationKey: string;
  providerPublicId: string;
  providerResourceType: "video" | "image";
  providerDeliveryType: "authenticated";
}

export interface ConfirmMediaResponse {
  assetId: string;
  status: "ready";
  revision: number;
  savedAt?: string;
  metadata: {
    kind: "audio" | "image";
    format: string;
    codec: string | null;
    mime: string;
    bytes: number;
    durationSeconds?: number | null;
    width?: number | null;
    height?: number | null;
  };
}

export async function confirmMediaIntent(
  token: string,
  intentId: string,
  payload: ConfirmMediaIntentPayload
): Promise<ConfirmMediaResponse> {
  return apiRequest<ConfirmMediaResponse>(
    `/open-media-intents/${intentId}/confirm`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export interface IssueMediaGrantPayload {
  referenceKind: "draft" | "submission";
  referenceId: string;
  purpose: "submission_audio" | "submission_image";
}

export interface MediaGrantResponse {
  opaqueTicket: string;
  expiresAt: string;
  gatewayRoute: string;
  durationSeconds?: number | null;
}

export async function issueMediaGrant(
  token: string,
  assetId: string,
  payload: IssueMediaGrantPayload
): Promise<MediaGrantResponse> {
  return apiRequest<MediaGrantResponse>(
    `/open-submission-assets/${assetId}/grant`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function buildMediaStreamUrl(gatewayRoute: string): string {
  if (!gatewayRoute) return "";
  if (gatewayRoute.startsWith("http://") || gatewayRoute.startsWith("https://")) {
    return gatewayRoute;
  }
  const base = process.env.NEXT_PUBLIC_API_BASE_URL || "";
  if (!base) return gatewayRoute;
  try {
    const origin = new URL(base).origin;
    const cleanRoute = gatewayRoute.startsWith("/") ? gatewayRoute : `/${gatewayRoute}`;
    return `${origin}${cleanRoute}`;
  } catch {
    const cleanBase = base.replace(/\/api\/v1\/?$/, "");
    const cleanRoute = gatewayRoute.startsWith("/") ? gatewayRoute : `/${gatewayRoute}`;
    return `${cleanBase}${cleanRoute}`;
  }
}

export async function uploadMediaToProvider(
  fileOrBlob: Blob | File,
  intent: MediaIntentResponse
): Promise<void> {
  if (new URL(intent.uploadUrl).hostname === "api.cloudinary.com") {
    const formData = new FormData();
    // Blob recordings/canvas images need a real extension for provider decoding.
    const ext = ({ "audio/webm": "webm", "audio/mp4": "m4a", "audio/wav": "wav", "audio/mpeg": "mp3", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string>)[fileOrBlob.type.split(";")[0]] || "bin";
    formData.append("file", fileOrBlob, fileOrBlob instanceof File ? fileOrBlob.name : `submission.${ext}`);
    formData.append("api_key", intent.apiKey);
    formData.append("timestamp", String(intent.timestamp));
    formData.append("signature", intent.signature);
    formData.append("public_id", intent.providerPublicId);
    formData.append("type", intent.deliveryType);

    const res = await fetch(intent.uploadUrl, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Upload to storage provider failed: ${res.statusText} ${errText}`);
    }
  } else throw new Error("Invalid media upload endpoint.");
}

export async function fetchOpenActivityDetail(
  token: string,
  activityId: string,
  versionId?: string
): Promise<OpenActivityDetail> {
  const path = `/open-activities/${encodeURIComponent(activityId)}`;
  const url = versionId ? `${path}?${new URLSearchParams({ versionId })}` : path;
  return apiRequest<OpenActivityDetail>(url, token);
}

export async function createOpenActivity(
  token: string,
  classId: string,
  payload: CreateOpenActivityPayload
): Promise<any> {
  return apiRequest<any>(`/classes/${classId}/open-activities`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateOpenActivity(
  token: string,
  activityId: string,
  payload: UpdateOpenActivityPayload
): Promise<any> {
  return apiRequest<any>(`/open-activities/${activityId}`, token, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function publishOpenActivity(
  token: string,
  activityId: string,
  payload: PublishOpenActivityPayload
): Promise<any> {
  return apiRequest<any>(`/open-activities/${activityId}/publish`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function archiveOpenActivity(
  token: string,
  activityId: string,
  payload: ArchiveOpenActivityPayload
): Promise<any> {
  return apiRequest<any>(`/open-activities/${activityId}/archive`, token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface SubmitOpenDraftPayload {
  expectedRevision: number;
  operationKey: string;
}

export interface SubmitOpenDraftResponse {
  submissionId: string;
  submissionRevision: number;
  submittedAt: string;
  receipt: {
    resourceId: string;
    revision: number;
    committedAt: string;
    xpDelta: number;
    status: string;
  };
  activityRecorded: boolean;
  xpDelta: number;
}

export async function submitOpenDraft(
  token: string,
  draftId: string,
  payload: SubmitOpenDraftPayload
): Promise<SubmitOpenDraftResponse> {
  return apiRequest<SubmitOpenDraftResponse>(
    `/open-submission-drafts/${draftId}/submit`,
    token,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export interface OpenCriterionScore { criterionId: string; score: number; feedback?: string }
export interface OpenAssessment {
  assessmentId: string; assessmentRevision: number; revision: number;
  criterionScores: OpenCriterionScore[]; totalRaw: number | null; displayTotal: string | null;
  overallFeedback: string; status: "draft" | "published"; publishedAt: string | null; regradeReason?: string | null;
}
export interface OpenSubmissionDetail {
  submissionId: string; activityId: string; classId: string; slotId: string;
  submissionRevision: number; submittedAt: string; content: OpenDraftContent;
  versionSnapshot: { title: string; instructions: string; kind: OpenActivityKind; rubric: OpenCriterion[] };
  publishedAssessment: OpenAssessment | null; assessment?: OpenAssessment | null; submissionHeadRevision?: number;
  mediaSnapshots: { assetId: string; metadata: { durationSeconds?: number | null } }[];
}
export interface OpenSubmissionSummary { submissionId: string; activityId: string; submissionRevision: number; submittedAt: string; displayName?: string; status?: string }
export interface MyOpenSubmission extends OpenSubmissionSummary {
  classId: string;
  title?: string | null;
  kind?: OpenActivityKind | null;
  graded?: boolean;
  displayTotal?: string | null;
}
export const fetchTeacherSubmissionQueue = (token: string, classId: string, page = 1) => apiRequest<PageResult<OpenSubmissionSummary>>(`/classes/${classId}/open-submissions?page=${page}&limit=20`, token);
export const fetchMyOpenSubmissions = (token: string, page = 1, kind?: OpenActivityKind) =>
  apiRequest<PageResult<MyOpenSubmission>>(`/me/open-submissions?page=${page}&limit=20${kind ? `&kind=${kind}` : ""}`, token);
export const fetchOpenSubmission = (token: string, id: string) => apiRequest<OpenSubmissionDetail>(`/open-submissions/${id}`, token);
export const fetchOpenSubmissionHistory = (token: string, id: string) => apiRequest<(OpenSubmissionSummary & { publishedAssessment: OpenAssessment | null; publishedAssessments: OpenAssessment[] })[]>(`/open-submissions/${id}/history`, token);
export const createOpenAssessment = (token: string, id: string, payload: { operationKey: string; expectedSubmissionHeadRevision: number; criterionScores: OpenCriterionScore[]; overallFeedback: string; regradeReason?: string }) => apiRequest<OpenAssessment>(`/open-submissions/${id}/assessments`, token, { method: "POST", body: JSON.stringify(payload) });
export const updateOpenAssessment = (token: string, id: string, payload: { expectedRevision: number; criterionScores: OpenCriterionScore[]; overallFeedback: string }) => apiRequest<OpenAssessment>(`/open-assessments/${id}`, token, { method: "PATCH", body: JSON.stringify(payload) });
export const publishOpenAssessment = (token: string, id: string, payload: { operationKey: string; expectedRevision: number }) => apiRequest<OpenAssessment>(`/open-assessments/${id}/publish`, token, { method: "POST", body: JSON.stringify(payload) });

export function formatOpenActivityError(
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
    case "OPEN_RUBRIC_INVALID":
      return locale === "vi"
        ? "Kiểm tra tên, điểm tối đa và trọng số của các tiêu chí chấm."
        : "Check each criterion’s name, maximum score, and weight.";
    case "OPEN_CONTENT_INVALID":
      if (message && (message.includes("dimensions") || message.includes("Kích thước"))) {
        return locale === "vi"
          ? "Kích thước ảnh vượt quá giới hạn 4096 px mỗi cạnh hoặc 16 megapixel."
          : "Image dimensions exceed policy limits (4096×4096 px).";
      }
      if (message && message.includes("video track")) {
        return locale === "vi"
          ? "Tệp âm thanh chứa dữ liệu hình ảnh hoặc video không hợp lệ."
          : "Audio file contains an unsupported video track.";
      }
      if (message && message.includes("duration")) {
        return locale === "vi"
          ? "Thời lượng tệp âm thanh vượt quá giới hạn 60 giây cho phép."
          : "Audio duration exceeds 60 seconds limit.";
      }
      return locale === "vi"
        ? "Nội dung bài tập hoặc phương thức nộp không hợp lệ. Tiêu đề và hướng dẫn không được để trống."
        : "Invalid content or submission method. Title and instructions cannot be empty.";
    case "OPEN_SCHEDULE_INVALID":
      return locale === "vi"
        ? "Lịch mở và hạn nộp không hợp lệ. Hạn chót nộp bài phải sau thời gian mở bài."
        : "Invalid schedule. Submission deadline must be after opening time.";
    case "OPEN_REVISION_CONFLICT":
      return locale === "vi"
        ? "Đã có thay đổi mới hơn từ phiên làm việc khác. Vui lòng tải lại trang để cập nhật bản mới nhất."
        : "Revision conflict. The activity was modified in another session. Please reload to view the latest version.";
    case "OPEN_ACTIVITY_ARCHIVED":
      return locale === "vi"
        ? "Bài tập này đã được lưu trữ. Không thể chỉnh sửa hoặc xuất bản lại bài đã lưu trữ."
        : "This activity is archived. Archived activities cannot be edited or republished.";
    case "OPEN_RESOURCE_NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy bài tập hoặc lớp học này."
        : "Activity or class not found.";
    case "FORBIDDEN_CLASS_ACCESS":
      return locale === "vi"
        ? "Bạn không có quyền truy cập bài tập của lớp này hoặc quyền đã bị thu hồi."
        : "You do not have permission to access activities for this class or access was revoked.";
    case "OPEN_STATE_CONFLICT":
      return locale === "vi"
        ? "Tệp đính kèm đang trong trạng thái xử lý hoặc bị khóa xóa. Vui lòng thử lại."
        : "Attached asset is locked or currently processing. Please try again.";
    case "OPEN_FILE_TOO_LARGE":
      return locale === "vi"
        ? "Tệp đính kèm vượt quá dung lượng cho phép."
        : "Attached file exceeds maximum allowed size.";
    case "OPERATION_KEY_CONFLICT":
      return locale === "vi"
        ? "Bài đã thay đổi. Hãy tải lại để tiếp tục."
        : "The work has changed. Refresh the page to continue.";
    case "OPEN_NOT_YET_OPEN":
      return locale === "vi"
        ? "Chưa đến thời gian mở nộp bài."
        : "Submission window is not yet open.";
    case "OPEN_DEADLINE_PASSED":
      return locale === "vi"
        ? "Đã hết hạn nộp bài. Hệ thống không nhận thêm bài nộp."
        : "Submission deadline has passed. Late submissions are not accepted.";
    case "OPEN_REOPEN_REQUIRED":
      return locale === "vi"
        ? "Bạn đã nộp bài tập này. Cần giáo viên mở lại lượt nộp để nộp bài mới."
        : "You have already submitted this assignment. A teacher must reopen it for you to submit again.";
    case "OPEN_MEDIA_TYPE_UNSUPPORTED":
      return locale === "vi"
        ? "Định dạng tệp không được hỗ trợ. Bài nói dùng MP3, WAV, M4A, MP4 hoặc WebM; ảnh bài viết dùng JPEG, PNG hoặc WebP."
        : "Unsupported media format. Speaking accepts MP3, WAV, M4A, MP4 or WebM; writing images accept JPEG, PNG or WebP.";
    case "OPEN_QUOTA_EXCEEDED":
      return locale === "vi"
        ? "Dung lượng lưu trữ bài tập đã vượt hạn mức cho phép."
        : "Media storage quota exceeded.";
    case "INTERNAL_ERROR":
      return locale === "vi"
        ? "Đã xảy ra lỗi máy chủ nội bộ. Vui lòng thử lại sau giây lát."
        : "An internal server error occurred. Please try again shortly.";
    case "SERVICE_UNAVAILABLE":
      return locale === "vi" ? "Dịch vụ lưu trữ media chưa sẵn sàng. Bản nháp của bạn được giữ lại; vui lòng thử lại sau." : "Media storage is unavailable. Your draft is retained; please retry later.";
    default:
      return locale === "vi" ? "Đã xảy ra lỗi không mong muốn." : "An unexpected error occurred.";
  }
}
