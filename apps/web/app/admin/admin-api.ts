import type { ApiError } from "../api-response";
import { adminRequestSignal } from "./admin-request";
import { parseAdminPage } from "./admin-response";
import { toClerkReverificationHint, type ClerkReverificationConfigHint } from "./admin-metrics";
import type {
  ActionIntentType,
  AdminAbuseCaseDetail,
  AdminAbuseCaseRow,
  AdminActionIntent,
  AdminAiAccountDetail,
  AdminAiAccountRow,
  AdminAiFeedbackRow,
  AdminAiHealth,
  AdminAuditEventRow,
  AdminAuditVerifyResult,
  AdminClassDetail,
  AdminClassRow,
  AdminConsoleSessionRow,
  AdminLessonRow,
  AdminMailOutboxRow,
  AdminMe,
  AdminMediaOrphanRow,
  AdminMediaStats,
  AdminOverview,
  AdminPaymentOrderRow,
  AdminPaymentsOverview,
  AdminPaymentTransactionRow,
  AdminPrincipalRow,
  AdminSecurityOverview,
  AdminSystemSettings,
  AdminTeacherAppDetail,
  AdminTeacherAppRow,
  AdminUserDetail,
  AdminUserRisk,
  AdminUserRow,
  AdminWebhookReceiptRow,
  PagedResponse,
  RestrictionType,
} from "./admin-types";

export interface AdminApiError extends ApiError {
  fields?: Record<string, string[]>;
  currentRevision?: number;
  reverification?: ClerkReverificationConfigHint;
}

export type TokenGetter = (opts?: { skipCache?: boolean }) => Promise<string | null>;


function apiBase(): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw {
      statusCode: 500,
      code: "API_UNAVAILABLE",
      message: "API service is unavailable.",
    } as AdminApiError;
  }
  return base;
}

async function parseError(response: Response): Promise<AdminApiError> {
  const json = await response.json().catch(() => null);
  const err = json?.error ?? json ?? {};
  return {
    statusCode: response.status,
    code: err.code || "UNKNOWN_ERROR",
    message: err.message || "Request failed.",
    requestId: json?.requestId,
    fields: err.fields,
    currentRevision: err.currentRevision,
    reverification: err.reverification,
    retryAfterSeconds: Number(response.headers.get("Retry-After")) || undefined,
  };
}

/**
 * Low-level Admin fetch that returns a Clerk reverification hint object when 403 STEP_UP_REQUIRED
 * occurs (so `useReverification` opens the MFA modal and automatically retries).
 */
export async function adminFetchEnvelope<T>(
  getToken: TokenGetter,
  path: string,
  options: RequestInit & { freshToken?: boolean; handleStepUp?: boolean } = {},
): Promise<T | ReturnType<typeof toClerkReverificationHint>> {
  const token = await getToken(options.freshToken ? { skipCache: true } : undefined);
  if (!token) {
    throw {
      statusCode: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication required.",
    } as AdminApiError;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.headers as Record<string, string>),
  };
  if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${apiBase()}${path}`, {
    ...options,
    headers,
    cache: "no-store",
    signal: adminRequestSignal(options.signal),
  });

  if (!response.ok) {
    const err = await parseError(response);
    if (options.handleStepUp && err.statusCode === 403 && err.code === "STEP_UP_REQUIRED" && err.reverification) {
      return toClerkReverificationHint(err.reverification);
    }
    throw err;
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function adminGetData<T>(
  getToken: TokenGetter,
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const envelope = await adminFetchEnvelope<{ data: T }>(getToken, path, { method: "GET", signal });
  if (envelope && typeof envelope === "object" && "clerk_error" in envelope) {
    throw { statusCode: 403, code: "STEP_UP_REQUIRED", message: "Step-up verification required." } as AdminApiError;
  }
  return (envelope as { data: T }).data;
}

export async function adminGetPaged<T>(
  getToken: TokenGetter,
  path: string,
  signal?: AbortSignal,
): Promise<PagedResponse<T>> {
  const envelope = await adminFetchEnvelope<PagedResponse<T>>(getToken, path, { method: "GET", signal });
  if (envelope && typeof envelope === "object" && "clerk_error" in envelope) {
    throw { statusCode: 403, code: "STEP_UP_REQUIRED", message: "Step-up verification required." } as AdminApiError;
  }
  return parseAdminPage<T>(envelope);
}

/** Downloads binary .xlsx audit stream; returns Clerk reverification hint on 403 STEP_UP_REQUIRED. */
export async function adminDownloadAuditExcel(
  getToken: TokenGetter,
  body: {
    intentId: string;
    payloadHash: string;
    from: string;
    to: string;
    filters?: Record<string, string>;
    reason: string;
    operationKey: string;
  },
): Promise<{ filename: string; blob: Blob } | ReturnType<typeof toClerkReverificationHint>> {
  const token = await getToken({ skipCache: true });
  if (!token) {
    throw { statusCode: 401, code: "UNAUTHENTICATED", message: "Authentication required." } as AdminApiError;
  }

  const response = await fetch(`${apiBase()}/admin/audit-events/exports`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const err = await parseError(response);
    if (err.statusCode === 403 && err.code === "STEP_UP_REQUIRED" && err.reverification) {
      return toClerkReverificationHint(err.reverification);
    }
    throw err;
  }

  const disp = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disp);
  const filename = match?.[1] || `kazhen-audit-${body.from.slice(0, 10)}_${body.to.slice(0, 10)}.xlsx`;
  const blob = await response.blob();
  return { filename, blob };
}

export async function adminDownloadTeacherProof(
  getToken: TokenGetter,
  userId: string,
  proof: { id: string; name: string },
): Promise<void> {
  const token = await getToken();
  if (!token) throw { statusCode: 401, code: "UNAUTHENTICATED", message: "Authentication required." } as AdminApiError;
  const response = await fetch(
    `${apiBase()}/admin/teacher-applications/${encodeURIComponent(userId)}/proofs/${encodeURIComponent(proof.id)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
  );
  if (!response.ok) throw await parseError(response);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = proof.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") sp.set(k, String(v));
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

// Strongly-typed read helpers
export const adminReads = {
  me: (getToken: TokenGetter, signal?: AbortSignal) => adminGetData<AdminMe>(getToken, "/admin/me", signal),
  overview: (getToken: TokenGetter, signal?: AbortSignal) =>
    adminGetData<AdminOverview>(getToken, "/admin/overview", signal),
  aiHealth: (getToken: TokenGetter, signal?: AbortSignal) =>
    adminGetData<AdminAiHealth>(getToken, "/admin/ai/health", signal),
  users: (getToken: TokenGetter, params: { query?: string; role?: string; status?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminUserRow>(getToken, `/admin/users${qs(params)}`, signal),
  userDetail: (getToken: TokenGetter, userId: string, signal?: AbortSignal) =>
    adminGetData<AdminUserDetail>(getToken, `/admin/users/${encodeURIComponent(userId)}`, signal),
  userRisk: (getToken: TokenGetter, userId: string, signal?: AbortSignal) =>
    adminGetData<AdminUserRisk>(getToken, `/admin/users/${encodeURIComponent(userId)}/risk`, signal),
  teacherApps: (getToken: TokenGetter, params: { status?: string; after?: string }, signal?: AbortSignal) =>
    adminGetData<{ items: AdminTeacherAppRow[]; next: string | null }>(getToken, `/admin/teacher-applications${qs(params)}`, signal),
  teacherAppDetail: (getToken: TokenGetter, userId: string, signal?: AbortSignal) =>
    adminGetData<AdminTeacherAppDetail>(getToken, `/admin/teacher-applications/${encodeURIComponent(userId)}`, signal),
  classes: (getToken: TokenGetter, params: { query?: string; status?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminClassRow>(getToken, `/admin/classes${qs(params)}`, signal),
  classDetail: (getToken: TokenGetter, classId: string, signal?: AbortSignal) =>
    adminGetData<AdminClassDetail>(getToken, `/admin/classes/${encodeURIComponent(classId)}`, signal),
  lessons: (getToken: TokenGetter, params: { query?: string; status?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminLessonRow>(getToken, `/admin/lessons${qs({ scope: "public", ...params })}`, signal),
  mediaStats: (getToken: TokenGetter, signal?: AbortSignal) =>
    adminGetData<AdminMediaStats>(getToken, "/admin/media/stats", signal),
  mediaOrphans: (getToken: TokenGetter, params: { graceHours?: number; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminMediaOrphanRow>(getToken, `/admin/media/orphans${qs(params)}`, signal),
  aiAccounts: (getToken: TokenGetter, params: { query?: string; plan?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminAiAccountRow>(getToken, `/admin/ai/accounts${qs(params)}`, signal),
  aiAccountDetail: (getToken: TokenGetter, userId: string, signal?: AbortSignal) =>
    adminGetData<AdminAiAccountDetail>(getToken, `/admin/ai/accounts/${encodeURIComponent(userId)}`, signal),
  aiFeedback: (getToken: TokenGetter, params: { reason?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminAiFeedbackRow>(getToken, `/admin/ai/feedback${qs(params)}`, signal),
  mailOutbox: (getToken: TokenGetter, params: { status?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminMailOutboxRow>(getToken, `/admin/ops/mail-outbox${qs(params)}`, signal),
  webhookReceipts: (getToken: TokenGetter, params: { status?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminWebhookReceiptRow>(getToken, `/admin/ops/webhook-receipts${qs(params)}`, signal),
  paymentsOverview: (getToken: TokenGetter, params: { environment?: string } = {}, signal?: AbortSignal) =>
    adminGetData<AdminPaymentsOverview>(getToken, `/admin/payments/overview${qs(params)}`, signal),
  paymentOrders: (
    getToken: TokenGetter,
    params: {
      query?: string;
      status?: string;
      planId?: string;
      billingInterval?: string;
      environment?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal,
  ) => adminGetPaged<AdminPaymentOrderRow>(getToken, `/admin/payments/orders${qs(params)}`, signal),
  paymentTransactions: (
    getToken: TokenGetter,
    params: {
      query?: string;
      processingStatus?: string;
      environment?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal,
  ) => adminGetPaged<AdminPaymentTransactionRow>(getToken, `/admin/payments/transactions${qs(params)}`, signal),
  securityOverview: (getToken: TokenGetter, signal?: AbortSignal) =>
    adminGetData<AdminSecurityOverview>(getToken, "/admin/security/overview", signal),
  securityCases: (getToken: TokenGetter, params: { status?: string; severity?: string; userId?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminAbuseCaseRow>(getToken, `/admin/security/cases${qs(params)}`, signal),
  securityCaseDetail: (getToken: TokenGetter, id: string, signal?: AbortSignal) =>
    adminGetData<AdminAbuseCaseDetail>(getToken, `/admin/security/cases/${encodeURIComponent(id)}`, signal),
  auditEvents: (getToken: TokenGetter, params: { actorId?: string; action?: string; outcome?: string; from?: string; to?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminAuditEventRow>(getToken, `/admin/audit-events${qs(params)}`, signal),
  auditVerify: (getToken: TokenGetter, signal?: AbortSignal) =>
    adminGetData<AdminAuditVerifyResult>(getToken, "/admin/audit-events/verify", signal),
  admins: (getToken: TokenGetter, params: { status?: string; role?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminPrincipalRow>(getToken, `/admin/admins${qs(params)}`, signal),
  sessions: (getToken: TokenGetter, params: { activeOnly?: boolean; page?: number; limit?: number }, signal?: AbortSignal) =>
    adminGetPaged<AdminConsoleSessionRow>(getToken, `/admin/sessions${qs(params)}`, signal),
  systemSettings: (getToken: TokenGetter, signal?: AbortSignal) =>
    adminGetData<AdminSystemSettings>(getToken, "/admin/system-settings", signal),
  intent: (getToken: TokenGetter, id: string, signal?: AbortSignal) =>
    adminGetData<AdminActionIntent>(getToken, `/admin/action-intents/${encodeURIComponent(id)}`, signal),
};

export type AdminMutateFn = <T = unknown>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body: Record<string, unknown>,
) => Promise<T>;

export type AdminExportFn = (body: {
  intentId: string;
  payloadHash: string;
  from: string;
  to: string;
  filters?: Record<string, string>;
  reason: string;
  operationKey: string;
}) => Promise<{ filename: string; blob: Blob }>;

export interface IntentDraftRequest {
  action: ActionIntentType;
  title: string;
  summaryPairs: { label: string; value: string }[];
  payload: Record<string, unknown>;
  /** For streaming Excel export instead of standard JSON confirm */
  excelExport?: { from: string; to: string; filters?: Record<string, string> };
  onComplete?: (result: unknown) => void;
}

export interface RestrictionCreateInput {
  type: RestrictionType;
  expiresAt?: string;
}
