import type {
  AdminAiHealth,
  AdminMediaStats,
  AdminOverview,
  AdminSecurityOverview,
  AdminSectionId,
} from "./admin-types";

/**
 * Pure dashboard-design number formatting, scaling, and monitoring selectors.
 * Kept dependency-free so node --test can independently verify every total and threshold.
 */

const compactFmt = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
  // Truncate toward zero so 999,999 renders "999.9K", never a rounded-up "1M".
  roundingMode: "trunc",
} as Intl.NumberFormatOptions);

export function compactTrunc(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 1000) return Math.trunc(n).toLocaleString("en");
  return compactFmt.format(n);
}

export function intFmt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en");
}

/** Share of a total: never "0.0%" for a tiny non-zero share. */
export function sharePct(part: number, total: number): string {
  if (!(total > 0) || !(part >= 0)) return "—";
  if (part === 0) return "0%";
  const pct = (part / total) * 100;
  if (pct < 0.1) return "<0.1%";
  if (pct < 1) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

export function bytesFmt(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  const truncated = Math.floor(val * 10) / 10;
  return `${truncated % 1 === 0 ? truncated.toFixed(0) : truncated.toFixed(1)} ${units[idx]}`;
}

/** Round Y-axis ticks starting at 0 in 1, 2, 2.5, 5 × 10^n steps. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => s >= raw) ?? raw;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => +(i * step).toFixed(10));
}

export function durationMinSec(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatShortDateTime(iso: string | null | undefined, locale: "vi" | "en" = "vi"): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function makeOperationKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix.replace(/[^a-zA-Z0-9_-]/g, "_")}_${rand}`.slice(0, 120);
}

export interface ClerkReverificationConfigHint {
  level: "first_factor" | "second_factor" | "multi_factor";
  afterMinutes: number;
}

/** Converts backend 403 STEP_UP_REQUIRED payload into @clerk/shared useReverification hint. */
export function toClerkReverificationHint(config: ClerkReverificationConfigHint) {
  return {
    clerk_error: {
      type: "forbidden" as const,
      reason: "reverification-error" as const,
      metadata: { reverification: config },
    },
  };
}

let adminEntryVerifiedAt = 0;

/** Marks a fresh 2FA entry verification in module memory (cannot be forged via Web Storage). */
export function markAdminEntryVerified(now = Date.now()) {
  adminEntryVerifiedAt = now;
}

/** Single-use check: returns true only within 30s of an explicit 2FA entry challenge in this SPA session. */
export function consumeAdminEntryVerified(now = Date.now()): boolean {
  const valid = adminEntryVerifiedAt > 0 && now - adminEntryVerifiedAt <= 30_000;
  adminEntryVerifiedAt = 0;
  return valid;
}

export interface AttentionItem {
  id: string;
  severity: "warn" | "down";
  labelVi: string;
  labelEn: string;
  count: number;
  actionVi: string;
  actionEn: string;
  targetSection: AdminSectionId;
}

export interface SystemHealthSummary {
  state: "operational" | "attention" | "degraded" | "unknown";
  totalSubmissions: number;
  deletedUsers: number;
  unknownUsers: number;
  totalAlerts: number;
  attentionItems: AttentionItem[];
}

/**
 * Computes consistent totals and attention items for the Overview Status Board.
 * Guarantees zero contradiction between KPI strip, status banner, and attention queue.
 */
export function computeSystemHealth(
  overview: AdminOverview | null,
  aiHealth: AdminAiHealth | null,
  security: AdminSecurityOverview | null,
  expected = { ai: true, security: true },
): SystemHealthSummary {
  if (!overview) {
    return {
      state: "unknown",
      totalSubmissions: 0,
      deletedUsers: 0,
      unknownUsers: 0,
      totalAlerts: 0,
      attentionItems: [],
    };
  }

  const totalSubmissions =
    overview.submissions.practiceCompleted +
    overview.submissions.challengeSubmitted +
    overview.submissions.openSubmissions;
  const deletedUsers = overview.users.deleted ?? 0;
  const unknownUsers = overview.users.unknown ?? Math.max(0,
    overview.users.total - overview.users.active - overview.users.suspended - deletedUsers);
  const openHighCases = security?.openCases.bySeverity?.high ?? 0;
  const openTotalCases = security?.openCases.total ?? 0;

  const attentionItems: AttentionItem[] = [];
  if (openHighCases > 0) {
    attentionItems.push({
      id: "high_abuse_cases",
      severity: "down",
      labelVi: "Cảnh báo an ninh mức cao",
      labelEn: "High-severity abuse cases",
      count: openHighCases,
      actionVi: "Xử lý",
      actionEn: "Review",
      targetSection: "security",
    });
  } else if (openTotalCases > 0) {
    attentionItems.push({
      id: "open_abuse_cases",
      severity: "warn",
      labelVi: "Hồ sơ bất thường đang mở",
      labelEn: "Open abuse cases",
      count: openTotalCases,
      actionVi: "Xem hàng đợi",
      actionEn: "Inspect",
      targetSection: "security",
    });
  }

  if (overview.ops.mailOutboxFailed > 0) {
    attentionItems.push({
      id: "mail_outbox_failed",
      severity: "down",
      labelVi: "Email outbox lỗi",
      labelEn: "Failed mail outbox",
      count: overview.ops.mailOutboxFailed,
      actionVi: "Thử lại",
      actionEn: "Retry",
      targetSection: "ops",
    });
  }

  if (overview.ops.webhookFailed > 0) {
    attentionItems.push({
      id: "webhook_failed",
      severity: "down",
      labelVi: "Webhook receipts lỗi",
      labelEn: "Failed webhooks",
      count: overview.ops.webhookFailed,
      actionVi: "Kiểm tra",
      actionEn: "Inspect",
      targetSection: "ops",
    });
  }

  if (aiHealth && (aiHealth.status === "unreachable" || aiHealth.status === "degraded")) {
    attentionItems.push({
      id: "ai_service_health",
      severity: aiHealth.status === "unreachable" ? "down" : "warn",
      labelVi: aiHealth.status === "unreachable" ? "AI Service mất kết nối" : "AI Service suy giảm",
      labelEn: aiHealth.status === "unreachable" ? "AI Service unreachable" : "AI Service degraded",
      count: 1,
      actionVi: "Kiểm tra AI",
      actionEn: "Check AI",
      targetSection: "ai",
    });
  }

  if (overview.audit.expiringWithin30Days > 0) {
    attentionItems.push({
      id: "audit_ttl_expiring",
      severity: "warn",
      labelVi: "Audit sắp hết hạn 30 ngày",
      labelEn: "Audit events expiring <30d",
      count: overview.audit.expiringWithin30Days,
      actionVi: "Xuất .xlsx",
      actionEn: "Export .xlsx",
      targetSection: "audit",
    });
  }

  const hasDown = attentionItems.some(item => item.severity === "down");
  const state: SystemHealthSummary["state"] = hasDown
    ? "degraded"
    : (expected.ai && !aiHealth) || (expected.security && !security)
      ? "unknown"
    : attentionItems.length > 0
      ? "attention"
      : "operational";

  const totalAlerts = overview.ops.mailOutboxFailed + overview.ops.webhookFailed + openTotalCases;

  return {
    state,
    totalSubmissions,
    deletedUsers,
    unknownUsers,
    totalAlerts,
    attentionItems,
  };
}

export function summarizeMediaStorage(stats: AdminMediaStats | null) {
  if (!stats) {
    return { lessonBytes: 0, lessonCount: 0, submissionBytes: 0, submissionCount: 0, totalBytes: 0 };
  }
  const lessonBytes = stats.lessonAudio.reduce((acc, r) => acc + r.totalBytes, 0);
  const lessonCount = stats.lessonAudio.reduce((acc, r) => acc + r.count, 0);
  const submissionBytes = stats.submissionMedia.reduce((acc, r) => acc + r.totalBytes, 0);
  const submissionCount = stats.submissionMedia.reduce((acc, r) => acc + r.count, 0);
  return {
    lessonBytes,
    lessonCount,
    submissionBytes,
    submissionCount,
    totalBytes: lessonBytes + submissionBytes,
  };
}
