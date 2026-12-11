"use client";

import { useAdminRequestScope } from "../use-admin-request";
import { AdminIdentityCell, AdminLoadError } from "./admin-primitives";

import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileCheck2,
  GraduationCap,
  KeyRound,
  Layers,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  adminDownloadTeacherProof,
  adminReads,
  type AdminApiError,
  type AdminMutateFn,
  type TokenGetter,
} from "../admin-api";
import {
  computeSystemHealth,
  formatShortDateTime,
  intFmt,
  sharePct,
} from "../admin-metrics";
import type {
  AdminAiHealth,
  AdminAuditEventRow,
  AdminClassDetail,
  AdminClassRow,
  AdminLessonRow,
  AdminMe,
  AdminOverview,
  AdminPermission,
  AdminSectionId,
  AdminSecurityOverview,
  AdminTeacherAppDetail,
  AdminTeacherAppRow,
  AdminUserDetail,
  AdminUserRow,
  PagedResponse,
} from "../admin-types";
import type { MutationDialogRequest } from "./admin-modals";
import { UserPromotions } from "./user-promotions";
import {
  DonutBreakdown,
  KpiStrip,
  PaginationBar,
  SegmentedShareBar,
  SkeletonRows,
  SlideOverDrawer,
  StatusChip,
} from "./admin-primitives";

export interface SectionSharedProps {
  me: AdminMe;
  locale: "vi" | "en";
  getToken: TokenGetter;
  mutate: AdminMutateFn;
  openMutation: (req: MutationDialogRequest) => void;
  onNavigate: (section: AdminSectionId) => void;
  onError: (msg: string) => void;
  onToast: (msg: string) => void;
  hasPerm: (perm: AdminPermission) => boolean;
}

// ────────────────────────── 1. OVERVIEW (STATUS BOARD) ──────────────────────────

export function OverviewSection({
  locale,
  getToken,
  onNavigate,
  onError,
  hasPerm,
}: SectionSharedProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [aiHealth, setAiHealth] = useState<AdminAiHealth | null>(null);
  const [security, setSecurity] = useState<AdminSecurityOverview | null>(null);
  const [recentEvents, setRecentEvents] = useState<AdminAuditEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewFailed, setOverviewFailed] = useState(false);
  const [auditUnavailable, setAuditUnavailable] = useState(false);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    if (overview) setRefreshing(true);
    else setLoading(true);
    try {
      const [ov, ai, sec, auditPage] = await Promise.all([
        adminReads.overview(getToken),
        hasPerm("admin.ai.read") ? adminReads.aiHealth(getToken).catch(() => null) : Promise.resolve(null),
        hasPerm("admin.security.read") ? adminReads.securityOverview(getToken).catch(() => null) : Promise.resolve(null),
        hasPerm("admin.audit.read")
          ? adminReads.auditEvents(getToken, { page: 1, limit: 4 }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (seq !== seqRef.current) return;
      setOverview(ov);
      setAiHealth(ai);
      setSecurity(sec);
      setRecentEvents(auditPage?.data ?? []);
      setOverviewFailed(false);
      setAuditUnavailable(hasPerm("admin.audit.read") && !auditPage);
      onError("");
    } catch (cause) {
      if (seq !== seqRef.current) return;
      setOverviewFailed(true);
      onError(
        (cause as AdminApiError)?.message ||
          (locale === "vi" ? "Chưa tải được dữ liệu tổng quan." : "Could not refresh overview."),
      );
    } finally {
      if (seq === seqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [getToken, hasPerm, locale, onError, overview]);

  useEffect(() => {
    void load();
    return () => { seqRef.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const health = computeSystemHealth(overview, aiHealth, security, {
    ai: hasPerm("admin.ai.read"), security: hasPerm("admin.security.read"),
  });
  if (overviewFailed) health.state = "unknown";
  const stateTone =
    health.state === "degraded" ? "down" : health.state === "operational" ? "ok" : "warn";
  const stateColor =
    stateTone === "down" ? "var(--adm-down)" : stateTone === "warn" ? "var(--adm-warn)" : "var(--adm-up)";
  const stateLabel =
    health.state === "unknown"
      ? locale === "vi" ? (loading ? "Đang tải trạng thái" : "Chưa đủ dữ liệu xác nhận") : (loading ? "Loading status" : "Status not fully verified")
      : health.state === "degraded"
      ? locale === "vi"
        ? "Cần xử lý ngay"
        : "Degraded · Action needed"
      : health.state === "attention"
        ? locale === "vi"
          ? "Có mục cần lưu ý"
          : "Attention needed"
        : locale === "vi"
          ? "Hệ thống hoạt động bình thường"
          : "All systems operational";

  const kpiItems = [
    {
      id: "users7d",
      label: locale === "vi" ? "Hoạt động 7 ngày" : "Active users (7d)",
      value: overview ? overview.users.active7d : null,
      exactTip: overview
        ? `${intFmt(overview.users.active7d)} / ${intFmt(overview.users.total)} (${sharePct(overview.users.active7d, overview.users.total)})`
        : "—",
      baseline: overview ? `${intFmt(overview.users.total)} ${locale === "vi" ? "tổng" : "total"}` : undefined,
      icon: <CalendarDays size={15} strokeWidth={1.5} />,
    },
    {
      id: "classes",
      label: locale === "vi" ? "Lớp đang hoạt động" : "Active classes",
      value: overview ? overview.classes.active : null,
      exactTip: overview
        ? `${intFmt(overview.classes.active)} active · ${intFmt(overview.classes.archived)} archived`
        : "—",
      baseline: overview ? `${intFmt(overview.classes.archived)} ${locale === "vi" ? "lưu trữ" : "archived"}` : undefined,
      icon: <Layers size={15} strokeWidth={1.5} />,
    },
    {
      id: "submissions",
      label: locale === "vi" ? "Bài hoàn thành" : "Submissions",
      value: overview ? health.totalSubmissions : null,
      exactTip: overview
        ? `Practice ${intFmt(overview.submissions.practiceCompleted)} · Challenge ${intFmt(overview.submissions.challengeSubmitted)} · Open ${intFmt(overview.submissions.openSubmissions)}`
        : "—",
      baseline: overview ? `${intFmt(overview.submissions.openSubmissions)} V3 open` : undefined,
      icon: <GraduationCap size={15} strokeWidth={1.5} />,
    },
    {
      id: "ai",
      label: locale === "vi" ? "Hàng đợi AI" : "AI in-flight",
      value: overview ? overview.aiQueue.inFlightRequests : null,
      exactTip: aiHealth
        ? `AI Service: ${aiHealth.status}${aiHealth.latencyMs !== null ? ` · ${aiHealth.latencyMs}ms` : ""}`
        : "AI Service",
      baseline: aiHealth ? aiHealth.status : undefined,
      baselineDot:
        aiHealth?.status === "healthy"
          ? ("ok" as const)
          : aiHealth?.status === "degraded"
            ? ("warn" as const)
            : aiHealth?.status === "unreachable"
              ? ("down" as const)
              : undefined,
      tone:
        aiHealth?.status === "unreachable"
          ? ("down" as const)
          : aiHealth?.status === "degraded"
            ? ("warn" as const)
            : ("default" as const),
      icon: <Activity size={15} strokeWidth={1.5} />,
    },
    {
      id: "alerts",
      label: locale === "vi" ? "Cảnh báo & Lỗi" : "Alerts & failures",
      value: overview ? health.totalAlerts : null,
      exactTip: overview
        ? `Mail failed ${overview.ops.mailOutboxFailed} · Webhook failed ${overview.ops.webhookFailed} · Open cases ${security?.openCases.total ?? 0}`
        : "—",
      baseline: overview ? `Audit <30d: ${intFmt(overview.audit.expiringWithin30Days)}` : undefined,
      tone:
        health.totalAlerts > 0
          ? ("down" as const)
          : overview && overview.audit.expiringWithin30Days > 0
            ? ("warn" as const)
            : ("default" as const),
      icon: <ShieldAlert size={15} strokeWidth={1.5} />,
      trailing:
        overview && health.totalAlerts === 0 ? (
          <span
            className="grid size-8 place-items-center rounded-xl"
            style={{
              background: "color-mix(in srgb, var(--adm-accent) 10%, var(--adm-card))",
              color: "var(--adm-accent)",
            }}
            aria-hidden="true"
          >
            <ShieldCheck size={16} strokeWidth={1.6} />
          </span>
        ) : undefined,
    },
  ];

  const quickActions: {
    id: AdminSectionId;
    perm: AdminPermission;
    vi: string;
    en: string;
    icon: ReactNode;
  }[] = [
    { id: "users", perm: "admin.users.read", vi: "Người dùng", en: "Users", icon: <Users size={18} strokeWidth={1.5} /> },
    { id: "teacher-applications", perm: "admin.teacher_reviews.read", vi: "Hồ sơ GV", en: "Teacher apps", icon: <FileCheck2 size={18} strokeWidth={1.5} /> },
    { id: "classes", perm: "admin.classes.read", vi: "Lớp học", en: "Classes", icon: <GraduationCap size={18} strokeWidth={1.5} /> },
    { id: "ops", perm: "admin.ops.read", vi: "Quản lý dịch vụ", en: "Operations", icon: <Layers size={18} strokeWidth={1.5} /> },
    { id: "lessons", perm: "admin.content.read", vi: "Bài công khai", en: "Public lessons", icon: <BookOpen size={18} strokeWidth={1.5} /> },
    { id: "audit", perm: "admin.audit.read", vi: "Kiểm toán", en: "Audit log", icon: <Clock size={18} strokeWidth={1.5} /> },
  ];
  const visibleQuickActions = quickActions.filter(a => hasPerm(a.perm)).slice(0, 4);

  return (
    <div className={`space-y-4 ${refreshing ? "adm-stale" : ""}`}>
      {/* Status Board Hero Banner */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
        style={{
          background: `color-mix(in srgb, ${stateColor} 8%, var(--adm-card))`,
          borderColor: `color-mix(in srgb, ${stateColor} 24%, transparent)`,
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 text-[13.5px] font-semibold" style={{ color: stateColor }}>
            {stateTone === "ok" ? (
              <CheckCircle2 size={17} strokeWidth={2} aria-hidden="true" />
            ) : stateTone === "warn" ? (
              <AlertTriangle size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <XCircle size={17} strokeWidth={2} aria-hidden="true" />
            )}
            <span>{stateLabel}</span>
          </div>
          <span className="hidden h-4 w-px sm:inline-block" style={{ background: "var(--adm-line-strong)" }} aria-hidden="true" />
          <span className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>
            {overview
              ? `${locale === "vi" ? "Cập nhật lúc" : "Updated"} ${formatShortDateTime(overview.generatedAt, locale)}`
              : "—"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span
            className="text-[12px]"
            style={{ color: "var(--adm-muted)" }}
            data-tip={
              locale === "vi"
                ? "Backend chưa có nguồn đọc trạng thái backup GitHub Actions"
                : "Backend has no live GitHub Actions backup source"
            }
          >
            Backup: <strong className="font-semibold" style={{ color: "var(--adm-ink-2)" }}>{overview?.backupStatus ?? "Chưa kiểm chứng"}</strong>
          </span>
          <button type="button" className="adm-pill" onClick={() => void load()} disabled={refreshing}>
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            <span>{locale === "vi" ? "Làm mới" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {overviewFailed && <AdminLoadError locale={locale} onRetry={() => void load()} />}
      {/* KPI Cards Row — 5 separate reporting cards */}
      <KpiStrip items={kpiItems} loading={loading} />

      {/* Above-the-fold Attention Queue + Service Status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="adm-card flex flex-col p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                size={16}
                strokeWidth={1.7}
                style={{ color: health.attentionItems.length > 0 ? "var(--adm-warn)" : "var(--adm-accent)" }}
                aria-hidden="true"
              />
              <h2 className="text-[15px] font-semibold">
                {locale === "vi" ? "Cần chú ý" : "Needs attention"}
              </h2>
            </div>
            <span
              className="adm-tnum inline-flex min-w-6 items-center justify-center rounded-md px-1.5 py-0.5 text-[12px] font-semibold"
              style={{
                background: "color-mix(in srgb, var(--adm-accent) 12%, var(--adm-card))",
                color: "var(--adm-accent)",
              }}
            >
              {health.attentionItems.length}
            </span>
          </div>

          {loading ? (
            <div className="mt-3.5 space-y-2.5">
              <div className="adm-skeleton h-11 w-full" />
              <div className="adm-skeleton h-11 w-full" />
            </div>
          ) : health.state === "unknown" ? (
            <div className="mt-3.5 rounded-xl p-4 text-[13px]" style={{ background: "var(--adm-soft)", color: "var(--adm-muted)" }}>
              {locale === "vi" ? "Chưa đủ dữ liệu để xác nhận tình trạng vận hành. Hãy làm mới để thử lại." : "Monitoring data is incomplete. Refresh to retry."}
            </div>
          ) : health.attentionItems.length === 0 ? (
            <div className="mt-3.5 flex flex-1 flex-col justify-between gap-2.5">
              <div
                className="flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] font-medium"
                style={{
                  background: "color-mix(in srgb, var(--adm-up) 8%, var(--adm-card))",
                  borderColor: "color-mix(in srgb, var(--adm-up) 20%, transparent)",
                  color: "var(--adm-up)",
                }}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {overview && overview.users.total === 0
                    ? locale === "vi"
                      ? "Chưa có dữ liệu vận hành."
                      : "No operational data recorded yet."
                    : locale === "vi"
                      ? "Không có sự cố tồn đọng."
                      : "No open incidents or failures."}
                </span>
              </div>

              {(hasPerm("admin.ops.read") || hasPerm("admin.audit.read")) && (
                <button
                  type="button"
                  onClick={() => onNavigate(hasPerm("admin.ops.read") ? "ops" : "audit")}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors hover:bg-[var(--adm-soft)]"
                  style={{ borderColor: "var(--adm-line)", background: "color-mix(in srgb, var(--adm-soft) 55%, var(--adm-card))" }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Activity size={16} strokeWidth={1.6} style={{ color: "var(--adm-muted)" }} aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold" style={{ color: "var(--adm-ink)" }}>
                        {locale === "vi" ? "Kiểm tra vận hành định kỳ" : "Routine operations check"}
                      </div>
                      <div className="truncate text-[12px]" style={{ color: "var(--adm-muted)" }}>
                        {locale === "vi" ? "Outbox, webhook & hàng đợi hệ thống" : "Outbox, webhooks & system queues"}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={15} className="shrink-0" style={{ color: "var(--adm-muted)" }} aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <ul className="mt-3 divide-y" style={{ borderColor: "var(--adm-line)" }}>
              {health.attentionItems.map(item => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <StatusChip tone={item.severity} label={intFmt(item.count)} />
                    <span className="truncate text-[13px] font-medium">
                      {locale === "vi" ? item.labelVi : item.labelEn}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="adm-btn-ghost shrink-0"
                    onClick={() => onNavigate(item.targetSection)}
                  >
                    {locale === "vi" ? item.actionVi : item.actionEn}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="adm-card p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers size={16} strokeWidth={1.7} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold">
                {locale === "vi" ? "Tình trạng dịch vụ" : "Service status"}
              </h2>
            </div>
            <span
              className="adm-tnum rounded-md px-2 py-0.5 text-[12px] font-medium"
              style={{ background: "var(--adm-soft)", color: "var(--adm-muted)" }}
            >
              {aiHealth?.latencyMs !== null && aiHealth?.latencyMs !== undefined ? `${aiHealth.latencyMs}ms` : "—"}
            </span>
          </div>
          <ul className="mt-3 divide-y text-[13px]" style={{ borderColor: "var(--adm-line)" }}>
            <li className="flex items-center justify-between py-2.5">
              <span className="font-medium">API &amp; MongoDB Replica Set</span>
              <StatusChip tone="ok" label={locale === "vi" ? "Hoạt động" : "Healthy"} />
            </li>
            <li className="flex items-center justify-between py-2.5">
              <span className="font-medium">AI Service ({aiHealth?.models.length ?? 0} models)</span>
              <StatusChip
                tone={
                  !aiHealth
                    ? "muted"
                    : aiHealth.status === "healthy"
                      ? "ok"
                      : aiHealth.status === "unconfigured"
                        ? "muted"
                        : aiHealth.status === "degraded"
                          ? "warn"
                          : "down"
                }
                label={aiHealth?.status ?? "—"}
              />
            </li>
            <li className="flex items-center justify-between py-2.5">
              <span className="font-medium">Mail &amp; Webhook Outbox</span>
              <StatusChip
                tone={
                  overview && overview.ops.mailOutboxFailed + overview.ops.webhookFailed > 0 ? "down" : "ok"
                }
                label={
                  overview
                    ? `${overview.ops.mailOutboxFailed + overview.ops.webhookFailed} ${locale === "vi" ? "lỗi" : "failed"}`
                    : "—"
                }
              />
            </li>
            <li className="flex items-center justify-between py-2.5">
              <span className="font-medium">GitHub Actions Backup</span>
              <StatusChip tone="muted" label={overview?.backupStatus ?? "Chưa kiểm chứng"} />
            </li>
          </ul>
        </section>
      </div>

      {/* Breakdowns: Account Donut + Submission Share Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="adm-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={16} strokeWidth={1.7} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold">
                {locale === "vi" ? "Phân bổ tài khoản" : "User breakdown"}
              </h2>
            </div>
            {hasPerm("admin.users.read") && (
              <button type="button" className="adm-btn-ghost" onClick={() => onNavigate("users")}>
                {locale === "vi" ? "Mở danh sách" : "View users"}
              </button>
            )}
          </div>
          <DonutBreakdown
            total={overview?.users.total ?? 0}
            centerLabel={locale === "vi" ? "Tổng" : "Total"}
            parts={[
              { key: "active", label: locale === "vi" ? "Hoạt động" : "Active", value: overview?.users.active ?? 0, color: "var(--adm-accent)" },
              { key: "suspended", label: locale === "vi" ? "Tạm khóa" : "Suspended", value: overview?.users.suspended ?? 0, color: "var(--adm-accent-soft)" },
              { key: "deleted", label: locale === "vi" ? "Đã xóa" : "Deleted", value: health.deletedUsers, color: "color-mix(in srgb, var(--adm-muted) 42%, var(--adm-card))" },
              { key: "unknown", label: locale === "vi" ? "Chưa xác định" : "Unknown", value: health.unknownUsers, color: "var(--adm-warn)" },
            ]}
          />
        </section>

        <section className="adm-card flex flex-col justify-between p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen size={16} strokeWidth={1.7} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold">
                {locale === "vi" ? "Phân bổ bài làm" : "Submission mix"}
              </h2>
            </div>
            {hasPerm("admin.classes.read") && (
              <button type="button" className="adm-btn-ghost" onClick={() => onNavigate("classes")}>
                {locale === "vi" ? "Xem lớp" : "View classes"}
              </button>
            )}
          </div>
          <div className="py-2">
            <SegmentedShareBar
              total={health.totalSubmissions}
              parts={[
                { key: "practice", label: "Practice", value: overview?.submissions.practiceCompleted ?? 0, color: "var(--adm-accent)" },
                { key: "challenge", label: "Challenge", value: overview?.submissions.challengeSubmitted ?? 0, color: "var(--adm-accent-soft)" },
                { key: "open", label: "V3 Open", value: overview?.submissions.openSubmissions ?? 0, color: "var(--adm-live)" },
              ]}
            />
          </div>
        </section>
      </div>

      {/* Bottom Row: Real Recent Audit Activity + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="adm-card p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock size={16} strokeWidth={1.7} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold">
                {locale === "vi" ? "Hoạt động gần đây" : "Recent activity"}
              </h2>
            </div>
            {hasPerm("admin.audit.read") && (
              <button
                type="button"
                className="text-[12.5px] font-semibold hover:underline"
                style={{ color: "var(--adm-accent)", minHeight: 28 }}
                onClick={() => onNavigate("audit")}
              >
                {locale === "vi" ? "Xem tất cả" : "View all"}
              </button>
            )}
          </div>

          {loading ? (
            <div className="mt-3 space-y-2">
              <div className="adm-skeleton h-9 w-full" />
              <div className="adm-skeleton h-9 w-full" />
              <div className="adm-skeleton h-9 w-full" />
            </div>
          ) : recentEvents.length === 0 ? (
            <div
              className="mt-3 rounded-xl px-3.5 py-5 text-center text-[13px]"
              style={{ background: "var(--adm-soft)", color: "var(--adm-muted)" }}
            >
              {auditUnavailable ? (locale === "vi" ? "Không tải được hoạt động gần đây. Hãy thử làm mới." : "Could not load recent activity. Refresh to retry.") : hasPerm("admin.audit.read")
                ? locale === "vi"
                  ? "Chưa có hoạt động kiểm toán gần đây."
                  : "No recent audit events recorded."
                : locale === "vi"
                  ? "Tài khoản không có quyền xem nhật ký kiểm toán."
                  : "Audit log permission required."}
            </div>
          ) : (
            <ul className="mt-2.5 divide-y text-[13px]" style={{ borderColor: "var(--adm-line)" }}>
              {recentEvents.map(ev => (
                <li key={ev.seq} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {ev.outcome === "success" ? (
                      <CheckCircle2 size={15} className="shrink-0" style={{ color: "var(--adm-up)" }} aria-hidden="true" />
                    ) : (
                      <XCircle size={15} className="shrink-0" style={{ color: "var(--adm-down)" }} aria-hidden="true" />
                    )}
                    <span className="truncate font-medium" data-tip={ev.reason || ev.action}>
                      {ev.action}
                      {ev.target?.id ? ` · ${ev.target.type}:${ev.target.id}` : ""}
                    </span>
                  </div>
                  <span className="adm-tnum shrink-0 text-[12px]" style={{ color: "var(--adm-muted)" }}>
                    {formatShortDateTime(ev.at, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="adm-card flex flex-col justify-between p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Zap size={16} strokeWidth={1.7} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold">
              {locale === "vi" ? "Thao tác nhanh" : "Quick actions"}
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            {visibleQuickActions.map(act => (
              <button
                key={act.id}
                type="button"
                className="adm-quick-tile"
                onClick={() => onNavigate(act.id)}
              >
                <span style={{ color: "var(--adm-accent)" }} aria-hidden="true">
                  {act.icon}
                </span>
                <span className="line-clamp-2 leading-snug">
                  {locale === "vi" ? act.vi : act.en}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// ────────────────────────── 2. USERS (LIST & DETAIL) ──────────────────────────

export function UsersSection({
  me,
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: SectionSharedProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);
  const detailRequest = useAdminRequestScope();
  const [detailError, setDetailError] = useState(false);

  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<PagedResponse<AdminUserRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [revealedPii, setRevealedPii] = useState<{ email: string; fullName: string; emailVerified: boolean } | null>(null);
  const seqRef = useRef(0);

  const loadList = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    const seq = ++seqRef.current;
    if (list) setStale(true);
    else setLoading(true);
    try {
      const res = await adminReads.users(getToken, { query: query.trim() || undefined, role: role || undefined, status: status || undefined, page, limit: 20 }, request.signal);
      if (!request.current()) return;
      if (seq !== seqRef.current) return;
      setList(res);
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      if (seq !== seqRef.current) return;
      const error = cause as AdminApiError;
      onError(locale === "vi" && error.code === "ADMIN_USER_SEARCH_TOO_BROAD" ? "Kết quả quá rộng. Nhập tên cụ thể hơn, email đầy đủ hoặc mã tài khoản."
        : locale === "vi" && error.code === "ADMIN_IDENTITY_SEARCH_UNAVAILABLE" ? "Nguồn thông tin tài khoản chưa phản hồi. Thử lại hoặc tìm bằng mã tài khoản."
        : error.message || "Could not load users.");
    } finally {
      if (seq === seqRef.current) {
        if (request.current()) { setLoading(false); }
        if (request.current()) { setStale(false); }
      }
    }
  }, [getToken, list, locale, onError, page, query, role, status]);

  useEffect(() => {
    const timer = setTimeout(() => void loadList(), 150);
    return () => { clearTimeout(timer); listRequest.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, role, status, page]);

  const loadDetail = useCallback(
    async (userId: string) => {
      const request = detailRequest.start();
      setDetailError(false);
      setSelectedId(userId);
      setDetail(null);
      setRevealedPii(null);
      try {
        const d = await adminReads.userDetail(getToken, userId, request.signal);
      if (!request.current()) return;
        setDetail(d);
      } catch (cause) {
      if (!request.current()) return;
      setDetailError(true);
        onError((cause as AdminApiError)?.message || "Could not load user detail.");
      }
    },
    [getToken, onError],
  );

  const isSelf = detail?.clerkUserId === me.adminId;
  const protectedAdmin = Boolean(detail?.isAdminPrincipal && !hasPerm("admin.admins.manage"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--adm-muted)" }} />
          <input
            type="search"
            className="adm-input"
            style={{ paddingLeft: 32 }}
            value={query}
            onChange={e => {
              setPage(1);
              setQuery(e.target.value);
            }}
            placeholder={locale === "vi" ? "Tìm theo tên, email hoặc Clerk ID…" : "Search name, email or Clerk ID…"}
          />
        </div>
        <div className="adm-segmented" role="group" aria-label="Role filter">
          {[
            { v: "", l: locale === "vi" ? "Tất cả" : "All" },
            { v: "student", l: locale === "vi" ? "Học viên" : "Student" },
            { v: "teacher", l: locale === "vi" ? "Giáo viên" : "Teacher" },
          ].map(opt => (
            <button
              key={opt.v}
              type="button"
              className="adm-segmented-item"
              aria-pressed={role === opt.v}
              onClick={() => {
                setPage(1);
                setRole(opt.v);
              }}
            >
              {opt.l}
            </button>
          ))}
        </div>
        <div className="adm-segmented" role="group" aria-label="Status filter">
          {[
            { v: "", l: locale === "vi" ? "Mọi trạng thái" : "Any status" },
            { v: "active", l: locale === "vi" ? "Hoạt động" : "Active" },
            { v: "suspended", l: locale === "vi" ? "Tạm khóa" : "Suspended" },
            { v: "deleted", l: locale === "vi" ? "Đã xóa" : "Deleted" },
          ].map(opt => (
            <button
              key={opt.v}
              type="button"
              className="adm-segmented-item"
              aria-pressed={status === opt.v}
              onClick={() => {
                setPage(1);
                setStatus(opt.v);
              }}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      <div className={`adm-card overflow-hidden ${stale ? "adm-stale" : ""}`}>
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void loadList()} />) : loading ? (
          <SkeletonRows rows={6} cols={5} />
        ) : !list || list.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không tìm thấy tài khoản phù hợp bộ lọc." : "No users match the current filter."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{locale === "vi" ? "Tài khoản" : "User"}</th>
                  <th className="hidden sm:table-cell">{locale === "vi" ? "Email đã che" : "Masked email"}</th>
                  <th>{locale === "vi" ? "Vai trò" : "Role"}</th>
                  <th>{locale === "vi" ? "Trạng thái" : "Status"}</th>
                  <th className="hidden md:table-cell text-right">{locale === "vi" ? "Ngày tạo" : "Created"}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map(row => {
                  const initials = row.displayName?.trim() ? row.displayName.trim().split(/\s+/).map(word => Array.from(word)[0]).slice(0, 2).join("").toUpperCase() : "?";
                  return (
                    <tr
                      key={row.clerkUserId}
                      data-selected={selectedId === row.clerkUserId}
                      className="cursor-pointer"
                      onClick={() => void loadDetail(row.clerkUserId)}
                    >
                      <td>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="hidden sm:grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-medium"
                            style={{
                              background: "color-mix(in srgb, var(--adm-accent) 12%, transparent)",
                              color: "var(--adm-ink)",
                            }}
                            aria-hidden="true"
                          >
                            {initials}
                          </span>
                          <div className="min-w-0">
                            <AdminIdentityCell name={row.displayName} id={row.clerkUserId} locale={locale} onOpen={() => void loadDetail(row.clerkUserId)} />
                            <div className="text-[12px] sm:hidden" style={{ color: "var(--adm-muted)" }}>{row.emailMasked || (locale === "vi" ? "Chưa có dữ liệu email" : "Email unavailable")}</div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden sm:table-cell adm-tnum" style={{ color: "var(--adm-ink-2)" }}>
                        {row.emailMasked || (locale === "vi" ? "Chưa có dữ liệu email" : "Email unavailable")}
                      </td>
                      <td>
                        <StatusChip tone="muted" label={locale === "vi" ? (row.role === "teacher" ? "Giáo viên" : "Học viên") : row.role} />
                      </td>
                      <td>
                        <StatusChip
                          tone={row.status === "active" ? "ok" : row.status === "deleted" ? "down" : "warn"}
                          label={locale === "vi" ? ({ active: "Hoạt động", suspended: "Tạm khóa", deleted: "Đã xóa", unknown: "Chưa xác định" }[row.status] ?? "Chưa xác định") : (["active", "suspended", "deleted"].includes(row.status) ? row.status : "Unknown")}
                        />
                      </td>
                      <td className="hidden md:table-cell text-right adm-tnum" style={{ color: "var(--adm-muted)" }}>
                        {formatShortDateTime(row.createdAt, locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {list && (
          <PaginationBar busy={loading}
            page={list.meta.page}
            totalPages={list.meta.totalPages}
            total={list.meta.total}
            onPage={setPage}
            locale={locale}
          />
        )}
      </div>

      <SlideOverDrawer
        open={Boolean(selectedId)}
        title={detail?.displayName || selectedId || ""}
        subtitle={detail ? `${detail.clerkUserId} · rev ${detail.revision}` : undefined}
        onClose={() => {
          detailRequest.cancel();
          setSelectedId(null);
          setRevealedPii(null);
        }}
      >
        {detailError ? (<AdminLoadError locale={locale} onRetry={() => { if (selectedId) void loadDetail(selectedId); }} />) : !detail ? (
          <SkeletonRows rows={4} cols={2} />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip
                tone={detail.status === "active" ? "ok" : detail.status === "deleted" ? "down" : "warn"}
                label={locale === "vi" ? ({ active: "Hoạt động", suspended: "Tạm khóa", deleted: "Đã xóa", unknown: "Chưa xác định" }[detail.status] ?? "Chưa xác định") : detail.status}
              />
              <StatusChip tone={detail.role === "teacher" ? "accent" : "muted"} label={detail.role} />
              {detail.isAdminPrincipal && <StatusChip tone="warn" label="Admin Principal" />}
            </div>

            <UserPromotions key={detail.clerkUserId} user={detail} locale={locale} getToken={getToken} mutate={mutate}
              openMutation={openMutation} canManage={!isSelf && !protectedAdmin && hasPerm("admin.ops.manage")} onSuccess={message => onToast(message)} />

            <dl
              className="grid grid-cols-2 gap-3 rounded-xl border p-3.5 text-[13px]"
              style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}
            >
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Total XP</dt>
                <dd className="adm-tnum text-[18px] font-semibold">{intFmt(detail.totalXp)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>
                  {locale === "vi" ? "Lớp (GV / HS)" : "Classes (Own / Member)"}
                </dt>
                <dd className="adm-tnum text-[18px] font-semibold">
                  {intFmt(detail.ownedClassesCount)} / {intFmt(detail.memberClassesCount)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Email</dt>
                <dd className="adm-tnum truncate font-medium">
                  {revealedPii ? revealedPii.email : (detail.emailMasked || (locale === "vi" ? "Chưa có dữ liệu email" : "Email unavailable"))}
                </dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>
                  {locale === "vi" ? "Hồ sơ GV" : "Teacher App"}
                </dt>
                <dd className="font-medium">{detail.teacherApplicationStatus === "NOT_APPLIED" ? (locale === "vi" ? "Chưa đăng ký" : "Not applied") : detail.teacherApplicationStatus}</dd>
              </div>
            </dl>

            <div className="space-y-2">
              {hasPerm("admin.users.pii.reveal") && !revealedPii && (
                <button
                  type="button"
                  className="adm-btn-ghost w-full justify-start"
                  onClick={() =>
                    openMutation({
                      title: locale === "vi" ? "Xem email đầy đủ (PII · L2)" : "Reveal full email (PII · L2)",
                      actionLabel: locale === "vi" ? "Xác nhận xem PII" : "Reveal PII",
                      stepUpLabel: "L2",
                      summaryPairs: [{ label: "User", value: detail.clerkUserId }],
                      onSubmit: async (reason, operationKey) => {
                        const isCurrent = detailRequest.capture();
                        const res = await mutate<{ email: string; fullName: string; emailVerified: boolean }>(
                          `/admin/users/${encodeURIComponent(detail.clerkUserId)}/pii/reveal`,
                          "POST",
                          { reason, operationKey },
                        );
                        if (isCurrent()) setRevealedPii(res);
                        onToast(locale === "vi" ? "Đã ghi kiểm toán lượt xem PII." : "PII access audited.");
                      },
                    })
                  }
                >
                  <Eye size={14} /> {locale === "vi" ? "Xem PII đầy đủ (L2)" : "Reveal PII (L2)"}
                </button>
              )}

              {hasPerm("admin.users.role") && detail.status !== "deleted" && !isSelf && !protectedAdmin && (
                <button
                  type="button"
                  className="adm-btn-ghost w-full justify-start"
                  onClick={() => {
                    const nextRole = detail.role === "teacher" ? "student" : "teacher";
                    openMutation({
                      title: locale === "vi" ? `Đổi vai trò → ${nextRole}` : `Change role → ${nextRole}`,
                      actionLabel: locale === "vi" ? `Đổi sang ${nextRole}` : `Switch to ${nextRole}`,
                      stepUpLabel: "L2",
                      summaryPairs: [
                        { label: "User", value: detail.clerkUserId },
                        { label: "Role", value: `${detail.role} → ${nextRole}` },
                        { label: "Revision", value: String(detail.revision) },
                      ],
                      onSubmit: async (reason, operationKey) => {
                        await mutate(`/admin/users/${encodeURIComponent(detail.clerkUserId)}/role`, "PATCH", {
                          role: nextRole,
                          expectedRevision: detail.revision,
                          reason,
                          operationKey,
                        });
                        onToast(locale === "vi" ? `Đã đổi vai trò thành ${nextRole}.` : `Role updated to ${nextRole}.`);
                        await Promise.all([loadList(), loadDetail(detail.clerkUserId)]);
                      },
                    });
                  }}
                >
                  <UserCheck size={14} />
                  {detail.role === "teacher"
                    ? locale === "vi"
                      ? "Hạ xuống Student (L2)"
                      : "Demote to Student (L2)"
                    : locale === "vi"
                      ? "Nâng lên Teacher (L2)"
                      : "Promote to Teacher (L2)"}
                </button>
              )}

              {hasPerm("admin.users.suspend") && detail.status !== "deleted" && !isSelf && !protectedAdmin && (
                <>
                  <button
                    type="button"
                    className="adm-btn-ghost w-full justify-start"
                    onClick={() =>
                      openMutation({
                        title: locale === "vi" ? "Buộc đăng xuất toàn bộ phiên Clerk" : "Force revoke Clerk sessions",
                        actionLabel: locale === "vi" ? "Thu hồi phiên" : "Revoke sessions",
                        stepUpLabel: "L2",
                        summaryPairs: [{ label: "User", value: detail.clerkUserId }],
                        onSubmit: async (reason, operationKey) => {
                          await mutate(`/admin/users/${encodeURIComponent(detail.clerkUserId)}/sessions/revoke`, "POST", {
                            reason,
                            operationKey,
                          });
                          onToast(locale === "vi" ? "Đã xếp hàng thu hồi phiên Clerk." : "Clerk session revocation queued.");
                        },
                      })
                    }
                  >
                    <LogOut size={14} /> {locale === "vi" ? "Buộc đăng xuất Clerk (L2)" : "Force logout Clerk (L2)"}
                  </button>

                  {detail.status === "suspended" ? (
                    <button
                      type="button"
                      className="adm-btn-primary w-full justify-start"
                      onClick={() =>
                        openMutation({
                          title: locale === "vi" ? "Mở khóa tài khoản" : "Unsuspend user",
                          actionLabel: locale === "vi" ? "Mở khóa" : "Unsuspend",
                          stepUpLabel: "L2",
                          summaryPairs: [{ label: "User", value: detail.clerkUserId }],
                          onSubmit: async (reason, operationKey) => {
                            await mutate(`/admin/users/${encodeURIComponent(detail.clerkUserId)}/unsuspend`, "POST", {
                              reason,
                              operationKey,
                            });
                            onToast(locale === "vi" ? "Đã mở khóa tài khoản." : "Account unsuspended.");
                            await Promise.all([loadList(), loadDetail(detail.clerkUserId)]);
                          },
                        })
                      }
                    >
                      <RotateCcw size={14} /> {locale === "vi" ? "Mở khóa tài khoản (L2)" : "Unsuspend account (L2)"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="adm-btn-danger w-full justify-start"
                      onClick={() =>
                        openMutation({
                          title: locale === "vi" ? "Tạm khóa tài khoản" : "Suspend user",
                          actionLabel: locale === "vi" ? "Tạm khóa & đăng xuất" : "Suspend & revoke",
                          tone: "danger",
                          stepUpLabel: "L2",
                          summaryPairs: [{ label: "User", value: detail.clerkUserId }],
                          onSubmit: async (reason, operationKey) => {
                            await mutate(`/admin/users/${encodeURIComponent(detail.clerkUserId)}/suspend`, "POST", {
                              reason,
                              operationKey,
                            });
                            onToast(locale === "vi" ? "Đã tạm khóa tài khoản." : "Account suspended.");
                            await Promise.all([loadList(), loadDetail(detail.clerkUserId)]);
                          },
                        })
                      }
                    >
                      <UserX size={14} /> {locale === "vi" ? "Tạm khóa tài khoản (L2)" : "Suspend account (L2)"}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

// ────────────────────────── 3. TEACHER APPLICATIONS ──────────────────────────

export function TeacherAppsSection({
  me,
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: SectionSharedProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);
  const detailRequest = useAdminRequestScope();
  const [detailError, setDetailError] = useState(false);

  const [status, setStatus] = useState("PENDING");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [rows, setRows] = useState<AdminTeacherAppRow[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminTeacherAppDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      const res = await adminReads.teacherApps(getToken, { status: status || undefined, after: cursor }, request.signal);
      if (!request.current()) return;
      setRows(res.items);
      setNextCursor(res.next);
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load teacher applications.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [cursor, getToken, onError, status]);

  useEffect(() => {
    void loadList();

    return () => listRequest.cancel();
  }, [loadList]);

  const loadDetail = useCallback(
    async (userId: string) => {
      const request = detailRequest.start();
      setDetailError(false);
      setSelectedId(userId);
      setDetail(null);
      try {
        { const result = await adminReads.teacherAppDetail(getToken, userId, request.signal); if (!request.current()) return; setDetail(result); }
      } catch (cause) {
      if (!request.current()) return;
      setDetailError(true);
        onError((cause as AdminApiError)?.message || "Could not load application detail.");
      }
    },
    [getToken, onError],
  );

  const reviewAction = (action: "APPROVED" | "NEEDS_REVISION" | "REJECTED" | "SUSPENDED", label: string, danger = false) => {
    if (!detail) return;
    openMutation({
      title: `${label} · ${detail.profile?.fullName || detail.id}`,
      actionLabel: label,
      tone: danger ? "danger" : "primary",
      stepUpLabel: "L2",
      summaryPairs: [
        { label: "Applicant", value: detail.id },
        { label: "Decision", value: action },
        { label: "Revision", value: String(detail.revision) },
      ],
      onSubmit: async (reason, operationKey) => {
        await mutate(`/admin/teacher-applications/${encodeURIComponent(detail.id)}/review`, "POST", {
          revision: detail.revision,
          action,
          note: reason,
          reason,
          operationKey,
        });
        onToast(locale === "vi" ? "Đã lưu quyết định xét duyệt." : "Review saved.");
        await Promise.all([loadList(), loadDetail(detail.id)]);
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="adm-segmented" role="group">
        {["PENDING", "APPROVED", "NEEDS_REVISION", "REJECTED", "SUSPENDED", ""].map(st => (
          <button
            key={st || "ALL"}
            type="button"
            className="adm-segmented-item"
            aria-pressed={status === st}
            onClick={() => {
              setCursor(undefined);
              setStatus(st);
            }}
          >
            {st || (locale === "vi" ? "Tất cả" : "All")}
          </button>
        ))}
      </div>

      <div className="adm-card overflow-hidden">
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void loadList()} />) : loading ? (
          <SkeletonRows rows={5} cols={4} />
        ) : !rows || rows.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không có hồ sơ giảng viên trong trạng thái này." : "No applications in this status."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{locale === "vi" ? "Ứng viên" : "Applicant"}</th>
                  <th>{locale === "vi" ? "Trạng thái" : "Status"}</th>
                  <th className="text-right">Rev</th>
                  <th className="text-right">{locale === "vi" ? "Ngày nộp" : "Submitted"}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr
                    key={row.id}
                    data-selected={selectedId === row.id}
                    className="cursor-pointer"
                    onClick={() => void loadDetail(row.id)}
                  >
                    <td>
                      <button type="button" className="text-left font-medium hover:underline" onClick={event => { event.stopPropagation(); void loadDetail(row.id); }}>{row.fullName || (locale === "vi" ? "Chưa cập nhật tên" : "Name unavailable")}</button>
                      <div className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>{row.id}</div>
                    </td>
                    <td>
                      <StatusChip
                        tone={row.status === "APPROVED" ? "ok" : row.status === "PENDING" ? "accent" : row.status === "NEEDS_REVISION" ? "warn" : "down"}
                        label={row.status}
                      />
                    </td>
                    <td className="adm-tnum text-right">#{row.revision}</td>
                    <td className="adm-tnum text-right" style={{ color: "var(--adm-muted)" }}>
                      {formatShortDateTime(row.submittedAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(cursor || nextCursor) && (
          <div className="flex justify-end gap-2 border-t px-4 py-2.5" style={{ borderColor: "var(--adm-line)" }}>
            {cursor && (
              <button type="button" className="adm-btn-ghost" onClick={() => setCursor(undefined)}>
                {locale === "vi" ? "Trang đầu" : "First"}
              </button>
            )}
            {nextCursor && (
              <button type="button" className="adm-btn-ghost" onClick={() => setCursor(nextCursor)}>
                {locale === "vi" ? "Trang tiếp" : "Next"}
              </button>
            )}
          </div>
        )}
      </div>

      <SlideOverDrawer
        open={Boolean(selectedId)}
        title={detail?.profile?.fullName || selectedId || ""}
        subtitle={detail ? `${detail.id} · #${detail.revision}` : undefined}
        onClose={() => { detailRequest.cancel(); setSelectedId(null); }}
      >
        {detailError ? (<AdminLoadError locale={locale} onRetry={() => { if (selectedId) void loadDetail(selectedId); }} />) : !detail ? (
          <SkeletonRows rows={4} cols={2} />
        ) : (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip
                tone={detail.status === "APPROVED" ? "ok" : detail.status === "PENDING" ? "accent" : "warn"}
                label={detail.status}
              />
              {detail.profile?.emailMasked && (
                <span className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>
                  {detail.profile.emailMasked}
                </span>
              )}
              {detail.mail && (
                <StatusChip
                  tone={detail.mail.status === "sent" ? "ok" : detail.mail.status === "failed" ? "down" : "muted"}
                  label={`Mail: ${detail.mail.status}`}
                />
              )}
            </div>

            <dl className="grid grid-cols-1 gap-2.5 rounded-xl border p-3.5" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              {Object.entries(detail.professional ?? {}).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] uppercase" style={{ color: "var(--adm-muted)" }}>{k}</dt>
                  <dd className="whitespace-pre-wrap break-words font-medium">{v || "—"}</dd>
                </div>
              ))}
            </dl>

            <div className="space-y-1.5">
              <div className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>
                {locale === "vi" ? "Minh chứng đính kèm" : "Proof documents"}
              </div>
              {detail.proofs.map(file => (
                <button
                  key={file.id}
                  type="button"
                  className="adm-btn-ghost w-full justify-between"
                  onClick={() =>
                    void adminDownloadTeacherProof(getToken, detail.id, file).catch(() =>
                      onError(locale === "vi" ? "Không tải được minh chứng." : "Proof download failed."),
                    )
                  }
                >
                  <span className="truncate">{file.name}</span>
                  <Download size={14} className="shrink-0" />
                </button>
              ))}
            </div>

            {hasPerm("admin.teacher_reviews.decide") && detail.id !== me.adminId && ["PENDING", "APPROVED"].includes(detail.status) && (
              <div className="flex flex-wrap gap-2 border-t pt-4" style={{ borderColor: "var(--adm-line)" }}>
                {detail.status === "PENDING" ? (
                  <>
                    <button type="button" className="adm-btn-primary" onClick={() => reviewAction("APPROVED", locale === "vi" ? "Duyệt" : "Approve")}>
                      {locale === "vi" ? "Duyệt hồ sơ (L2)" : "Approve (L2)"}
                    </button>
                    <button type="button" className="adm-btn-ghost" onClick={() => reviewAction("NEEDS_REVISION", locale === "vi" ? "Yêu cầu bổ sung" : "Request revision")}>
                      {locale === "vi" ? "Bổ sung" : "Needs revision"}
                    </button>
                    <button type="button" className="adm-btn-danger" onClick={() => reviewAction("REJECTED", locale === "vi" ? "Từ chối" : "Reject", true)}>
                      {locale === "vi" ? "Từ chối" : "Reject"}
                    </button>
                  </>
                ) : (
                  <button type="button" className="adm-btn-danger" onClick={() => reviewAction("SUSPENDED", locale === "vi" ? "Đình chỉ quyền GV" : "Suspend teacher", true)}>
                    {locale === "vi" ? "Đình chỉ quyền GV (L2)" : "Suspend teacher (L2)"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

// ────────────────────────── 4. CLASSES (METADATA ONLY) ──────────────────────────

export function ClassesSection({
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: SectionSharedProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);
  const detailRequest = useAdminRequestScope();
  const [detailError, setDetailError] = useState(false);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<PagedResponse<AdminClassRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminClassDetail | null>(null);

  const loadList = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      { const result = await adminReads.classes(getToken, { query: query.trim() || undefined, status: status || undefined, page, limit: 20 }, request.signal); if (!request.current()) return; setList(result); }
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load classes.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, onError, page, query, status]);

  useEffect(() => {
    const t = setTimeout(() => void loadList(), 150);
    return () => { clearTimeout(t); listRequest.cancel(); };
  }, [loadList]);

  const loadDetail = useCallback(
    async (classId: string) => {
      const request = detailRequest.start();
      setDetailError(false);
      setSelectedId(classId);
      setDetail(null);
      try {
        { const result = await adminReads.classDetail(getToken, classId, request.signal); if (!request.current()) return; setDetail(result); }
      } catch (cause) {
      if (!request.current()) return;
      setDetailError(true);
        onError((cause as AdminApiError)?.message || "Could not load class detail.");
      }
    },
    [getToken, onError],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--adm-muted)" }} />
          <input
            type="search"
            className="adm-input"
            style={{ paddingLeft: 32 }}
            value={query}
            onChange={e => {
              setPage(1);
              setQuery(e.target.value);
            }}
            placeholder={locale === "vi" ? "Tên lớp hoặc mã 6 ký tự…" : "Class name or 6-char code…"}
          />
        </div>
        <div className="adm-segmented">
          {[
            { v: "", l: locale === "vi" ? "Tất cả" : "All" },
            { v: "active", l: "Active" },
            { v: "archived", l: "Archived" },
          ].map(opt => (
            <button
              key={opt.v}
              type="button"
              className="adm-segmented-item"
              aria-pressed={status === opt.v}
              onClick={() => {
                setPage(1);
                setStatus(opt.v);
              }}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      <div className="adm-card overflow-hidden">
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void loadList()} />) : loading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : !list || list.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không có lớp học phù hợp." : "No matching classes."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{locale === "vi" ? "Lớp học" : "Class"}</th>
                  <th className="hidden sm:table-cell">{locale === "vi" ? "Giáo viên" : "Teacher"}</th>
                  <th className="text-right">{locale === "vi" ? "Thành viên" : "Members"}</th>
                  <th className="hidden md:table-cell text-right">{locale === "vi" ? "Hoạt động" : "Activities"}</th>
                  <th>{locale === "vi" ? "Trạng thái" : "Status"}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map(row => (
                  <tr
                    key={row.id}
                    data-selected={selectedId === row.id}
                    className="cursor-pointer"
                    onClick={() => void loadDetail(row.id)}
                  >
                    <td>
                      <button type="button" className="text-left font-medium hover:underline" onClick={event => { event.stopPropagation(); void loadDetail(row.id); }}>{row.name}</button>
                      <div className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>{row.code}</div>
                    </td>
                    <td className="hidden sm:table-cell"><AdminIdentityCell name={row.teacherDisplayName} id={row.teacherId} locale={locale} /></td>
                    <td className="adm-tnum text-right">{intFmt(row.memberCounts.approved ?? 0)}</td>
                    <td className="hidden md:table-cell adm-tnum text-right">
                      {intFmt(row.lessonCount + row.openActivityCount)}
                    </td>
                    <td>
                      <StatusChip tone={row.status === "active" ? "ok" : "muted"} label={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list && <PaginationBar busy={loading} page={list.meta.page} totalPages={list.meta.totalPages} total={list.meta.total} onPage={setPage} locale={locale} />}
      </div>

      <SlideOverDrawer
        open={Boolean(selectedId)}
        title={detail?.name || ""}
        subtitle={detail ? `${detail.code} · ${detail.teacherDisplayName || detail.teacherId}` : undefined}
        onClose={() => { detailRequest.cancel(); setSelectedId(null); }}
      >
        {detailError ? (<AdminLoadError locale={locale} onRetry={() => { if (selectedId) void loadDetail(selectedId); }} />) : !detail ? (
          <SkeletonRows rows={4} cols={2} />
        ) : (
          <div className="space-y-5 text-[13px]">
            <StatusChip tone={detail.status === "active" ? "ok" : "muted"} label={detail.status} />
            <div className="space-y-2">
              <div className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>
                {locale === "vi" ? "Thành viên theo trạng thái" : "Members by status"}
              </div>
              <SegmentedShareBar
                total={Object.values(detail.memberCounts).reduce((a, b) => a + b, 0)}
                parts={[
                  { key: "approved", label: "Approved", value: detail.memberCounts.approved ?? 0, color: "var(--adm-up)" },
                  { key: "pending", label: "Pending", value: detail.memberCounts.pending ?? 0, color: "var(--adm-accent)" },
                  { key: "revoked", label: "Revoked", value: detail.memberCounts.revoked ?? 0, color: "var(--adm-warn)" },
                  { key: "left", label: "Left", value: detail.memberCounts.left ?? 0, color: "var(--adm-muted)" },
                ]}
              />
            </div>

            <dl className="grid grid-cols-3 gap-2 rounded-xl border p-3.5 text-center" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Lessons</dt>
                <dd className="adm-tnum text-[18px] font-semibold">{intFmt(detail.activitiesCount.lessons)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Challenges</dt>
                <dd className="adm-tnum text-[18px] font-semibold">{intFmt(detail.activitiesCount.weeklyChallenges)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Open V3</dt>
                <dd className="adm-tnum text-[18px] font-semibold">{intFmt(detail.activitiesCount.openActivities)}</dd>
              </div>
            </dl>

            {hasPerm("admin.classes.moderate") && (
              <div className="border-t pt-4" style={{ borderColor: "var(--adm-line)" }}>
                {detail.status === "active" ? (
                  <button
                    type="button"
                    className="adm-btn-danger w-full"
                    onClick={() =>
                      openMutation({
                        title: locale === "vi" ? "Lưu trữ / khóa lớp học" : "Archive class",
                        actionLabel: locale === "vi" ? "Lưu trữ lớp" : "Archive class",
                        tone: "danger",
                        stepUpLabel: "L2",
                        summaryPairs: [{ label: "Class", value: `${detail.name} (${detail.code})` }],
                        onSubmit: async (reason, operationKey) => {
                          await mutate(`/admin/classes/${encodeURIComponent(detail.id)}/archive`, "POST", { reason, operationKey });
                          onToast(locale === "vi" ? "Đã lưu trữ lớp học." : "Class archived.");
                          await Promise.all([loadList(), loadDetail(detail.id)]);
                        },
                      })
                    }
                  >
                    <Archive size={14} /> {locale === "vi" ? "Lưu trữ lớp học (L2)" : "Archive class (L2)"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="adm-btn-primary w-full"
                    onClick={() =>
                      openMutation({
                        title: locale === "vi" ? "Khôi phục lớp học" : "Restore class",
                        actionLabel: locale === "vi" ? "Khôi phục" : "Restore",
                        stepUpLabel: "L2",
                        summaryPairs: [{ label: "Class", value: `${detail.name} (${detail.code})` }],
                        onSubmit: async (reason, operationKey) => {
                          await mutate(`/admin/classes/${encodeURIComponent(detail.id)}/restore`, "POST", { reason, operationKey });
                          onToast(locale === "vi" ? "Đã khôi phục lớp học." : "Class restored.");
                          await Promise.all([loadList(), loadDetail(detail.id)]);
                        },
                      })
                    }
                  >
                    <RotateCcw size={14} /> {locale === "vi" ? "Khôi phục lớp học (L2)" : "Restore class (L2)"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

// ────────────────────────── 5. PUBLIC LESSONS ──────────────────────────

export function LessonsSection({
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: SectionSharedProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("published");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<PagedResponse<AdminLessonRow> | null>(null);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      { const result = await adminReads.lessons(getToken, { query: query.trim() || undefined, status: status || undefined, page, limit: 20 }, request.signal); if (!request.current()) return; setList(result); }
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load public lessons.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, onError, page, query, status]);

  useEffect(() => {
    const t = setTimeout(() => void loadList(), 150);
    return () => { clearTimeout(t); listRequest.cancel(); };
  }, [loadList]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--adm-muted)" }} />
          <input
            type="search"
            className="adm-input"
            style={{ paddingLeft: 32 }}
            value={query}
            onChange={e => {
              setPage(1);
              setQuery(e.target.value);
            }}
            placeholder={locale === "vi" ? "Tìm bài học công khai…" : "Search public lessons…"}
          />
        </div>
        <div className="adm-segmented">
          {[
            { v: "published", l: "Published" },
            { v: "archived", l: "Archived" },
            { v: "draft", l: "Draft" },
            { v: "", l: locale === "vi" ? "Tất cả" : "All" },
          ].map(opt => (
            <button
              key={opt.v || "all"}
              type="button"
              className="adm-segmented-item"
              aria-pressed={status === opt.v}
              onClick={() => {
                setPage(1);
                setStatus(opt.v);
              }}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      <div className="adm-card overflow-hidden">
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void loadList()} />) : loading ? (
          <SkeletonRows rows={5} cols={4} />
        ) : !list || list.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không có bài học công khai nào." : "No public lessons found."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{locale === "vi" ? "Bài học (public)" : "Public lesson"}</th>
                  <th className="hidden sm:table-cell">Version</th>
                  <th>{locale === "vi" ? "Trạng thái" : "Status"}</th>
                  <th className="text-right">{locale === "vi" ? "Thao tác" : "Action"}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map(row => (
                  <tr key={row.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <BookOpen size={14} style={{ color: "var(--adm-muted)" }} aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{row.title}</div>
                          <div className="adm-tnum truncate text-[12px]" style={{ color: "var(--adm-muted)" }}>
                            {row.slug} · {row.teacherId}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden sm:table-cell adm-tnum">
                      v{row.publishedVersion ?? row.currentVersion}
                    </td>
                    <td>
                      <StatusChip
                        tone={row.status === "published" ? "ok" : row.status === "archived" ? "warn" : "muted"}
                        label={row.status}
                      />
                    </td>
                    <td className="text-right">
                      {hasPerm("admin.content.moderate") && row.status === "published" ? (
                        <button
                          type="button"
                          className="adm-btn-ghost"
                          style={{ color: "var(--adm-down)" }}
                          onClick={() =>
                            openMutation({
                              title: locale === "vi" ? "Gỡ xuất bản bài học công khai" : "Unpublish public lesson",
                              actionLabel: locale === "vi" ? "Gỡ xuất bản" : "Unpublish",
                              tone: "danger",
                              stepUpLabel: "L2",
                              summaryPairs: [
                                { label: "Lesson", value: row.title },
                                { label: "Versions", value: locale === "vi" ? "Giữ nguyên (BR-05)" : "Preserved (BR-05)" },
                              ],
                              onSubmit: async (reason, operationKey) => {
                                await mutate(`/admin/lessons/${encodeURIComponent(row.id)}/unpublish`, "POST", {
                                  reason,
                                  operationKey,
                                });
                                onToast(locale === "vi" ? "Đã gỡ xuất bản bài học." : "Lesson unpublished.");
                                await loadList();
                              },
                            })
                          }
                        >
                          {locale === "vi" ? "Gỡ xuất bản" : "Unpublish"}
                        </button>
                      ) : (
                        <span style={{ color: "var(--adm-muted)" }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list && <PaginationBar busy={loading} page={list.meta.page} totalPages={list.meta.totalPages} total={list.meta.total} onPage={setPage} locale={locale} />}
      </div>
    </div>
  );
}

// Re-export unused icons check clean
export const _coreIcons = { AlertTriangle, KeyRound, ShieldCheck };
