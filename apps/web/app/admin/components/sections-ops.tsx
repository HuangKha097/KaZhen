"use client";

import { useAdminRequestScope } from "../use-admin-request";
import { AdminIdentityCell, AdminLoadError } from "./admin-primitives";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  CreditCard,
  Download,
  FileSpreadsheet,
  HardDrive,
  KeyRound,
  Mail,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserPlus,
  Webhook,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatCredit, RemainingEnergy } from "../../ui/remaining-energy";
import { CreditMonitor } from "./credit-monitor";
import {
  adminReads,
  type AdminApiError,
  type IntentDraftRequest,
} from "../admin-api";
import {
  bytesFmt,
  formatShortDateTime,
  intFmt,
  summarizeMediaStorage,
} from "../admin-metrics";
import type {
  AbuseRuleConfig,
  AdminAbuseCaseDetail,
  AdminAbuseCaseRow,
  AdminActionIntent,
  AdminAiAccountDetail,
  AdminAiAccountRow,
  AdminAiFeedbackRow,
  AdminAiHealth,
  AdminAuditEventRow,
  AdminAuditVerifyResult,
  AdminConsoleSessionRow,
  AdminMailOutboxRow,
  AdminMediaOrphanRow,
  AdminMediaStats,
  AdminPaymentOrderRow,
  AdminPaymentsOverview,
  AdminPaymentTransactionRow,
  AdminPrincipalRow,
  AdminRole,
  AdminSecurityOverview,
  AdminSystemSettings,
  AdminUserRisk,
  AdminWebhookReceiptRow,
  PagedResponse,
  RestrictionType,
} from "../admin-types";
import {
  KpiStrip,
  PaginationBar,
  RangeCalendarPopover,
  RankedBarRow,
  ScrubBarChart,
  SegmentedShareBar,
  SkeletonRows,
  SlideOverDrawer,
  StatusChip,
} from "./admin-primitives";
import type { SectionSharedProps } from "./sections-core";

export interface OpsSectionProps extends SectionSharedProps {
  openIntent: (draft: IntentDraftRequest) => void;
}

// ────────────────────────── 6. MEDIA & STORAGE ──────────────────────────

export function MediaSection({
  locale,
  getToken,
  openIntent,
  onError,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [stats, setStats] = useState<AdminMediaStats | null>(null);
  const [orphans, setOrphans] = useState<PagedResponse<AdminMediaOrphanRow> | null>(null);
  const [graceHours, setGraceHours] = useState(24);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      const [s, o] = await Promise.all([
        adminReads.mediaStats(getToken, request.signal),
        adminReads.mediaOrphans(getToken, { graceHours, page, limit: 20 }, request.signal),
      ]);
      if (!request.current()) return;
      setStats(s);
      setOrphans(o);
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load media stats.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, graceHours, onError, page]);

  useEffect(() => {
    void load();

    return () => listRequest.cancel();
  }, [load]);

  const sum = summarizeMediaStorage(stats);

  return (
    <div className="space-y-4">
      <KpiStrip
        loading={loading && !stats}
        items={[
          {
            id: "totalBytes",
            label: locale === "vi" ? "Tổng dung lượng" : "Total storage",
            value: stats ? bytesFmt(sum.totalBytes) : null,
            exactTip: `${intFmt(sum.totalBytes)} bytes (${intFmt(sum.lessonCount + sum.submissionCount)} assets)`,
            icon: <HardDrive size={15} strokeWidth={1.3} />,
          },
          {
            id: "eligible",
            label: locale === "vi" ? "Mồ côi sẵn sàng dọn" : "Eligible orphans",
            value: stats?.eligibleOrphansCount ?? null,
            exactTip: `${intFmt(stats?.eligibleOrphansCount ?? 0)} orphans (>24h, no holds, no fence)`,
            tone: stats && stats.eligibleOrphansCount > 0 ? "warn" : "default",
            icon: <Trash2 size={15} strokeWidth={1.3} />,
          },
          {
            id: "holds",
            label: "Backup holds",
            value: stats?.backupHoldsCount ?? null,
            exactTip: `${intFmt(stats?.backupHoldsCount ?? 0)} assets protected by backupHolds`,
            icon: <Shield size={15} strokeWidth={1.3} />,
          },
          {
            id: "reserved",
            label: locale === "vi" ? "Upload đang giữ chỗ" : "Reserved intents",
            value: stats?.reservedIntents.count ?? null,
            exactTip: stats ? `${intFmt(stats.reservedIntents.count)} intents · ${bytesFmt(stats.reservedIntents.reservedBytes)}` : "—",
            baseline: stats ? bytesFmt(stats.reservedIntents.reservedBytes) : undefined,
            icon: <RefreshCw size={15} strokeWidth={1.3} />,
          },
        ]}
      />

      <section className="adm-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">{locale === "vi" ? "Phân bổ dung lượng" : "Storage split"}</h2>
          {hasPerm("admin.media.manage") && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="adm-btn-ghost"
                onClick={() =>
                  openIntent({
                    action: "media_cleanup",
                    title: locale === "vi" ? "Chạy thử dọn media mồ côi (Dry-run · L3)" : "Dry-run orphan cleanup (L3)",
                    payload: { batchSize: 50, graceHours: Math.max(24, graceHours), dryRun: true },
                    summaryPairs: [
                      { label: "Mode", value: "Dry-run" },
                      { label: "Batch", value: "50" },
                      { label: "Grace", value: `${Math.max(24, graceHours)}h` },
                    ],
                    onComplete: () => void load(),
                  })
                }
              >
                Dry-run (L3)
              </button>
              <button
                type="button"
                className="adm-btn-primary"
                onClick={() =>
                  openIntent({
                    action: "media_cleanup",
                    title: locale === "vi" ? "Dọn dẹp media mồ côi (L3)" : "Cleanup orphan media (L3)",
                    payload: { batchSize: 50, graceHours: Math.max(24, graceHours), dryRun: false },
                    summaryPairs: [
                      { label: "Mode", value: "Delete eligible" },
                      { label: "Batch", value: "50" },
                      { label: "Grace", value: `${Math.max(24, graceHours)}h` },
                    ],
                    onComplete: () => void load(),
                  })
                }
              >
                <Trash2 size={14} /> {locale === "vi" ? "Dọn media (L3)" : "Cleanup (L3)"}
              </button>
            </div>
          )}
        </div>
        <SegmentedShareBar
          total={sum.totalBytes}
          unit="B"
          parts={[
            { key: "lesson", label: "Lesson audio", value: sum.lessonBytes, color: "var(--adm-accent)" },
            { key: "submission", label: "Submission media", value: sum.submissionBytes, color: "var(--adm-up)" },
          ]}
        />
      </section>

      <div className="adm-card overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--adm-line)" }}>
          <h3 className="text-[14px] font-semibold">{locale === "vi" ? "Danh sách asset mồ côi" : "Orphan assets"}</h3>
          <div className="adm-segmented">
            {[24, 72, 168].map(h => (
              <button
                key={h}
                type="button"
                className="adm-segmented-item"
                aria-pressed={graceHours === h}
                onClick={() => {
                  setPage(1);
                  setGraceHours(h);
                }}
              >
                ≥{h}h
              </button>
            ))}
          </div>
        </div>
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
          <SkeletonRows rows={4} cols={5} />
        ) : !orphans || orphans.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không có asset mồ côi vượt ngưỡng thời gian." : "No orphan assets past grace window."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Asset ID</th>
                  <th>Kind</th>
                  <th className="text-right">Size</th>
                  <th>Backup holds</th>
                  <th>{locale === "vi" ? "Trạng thái dọn" : "Cleanup"}</th>
                </tr>
              </thead>
              <tbody>
                {orphans.data.map(row => (
                  <tr key={row.id}>
                    <td className="adm-tnum font-mono text-[12px]">{row.id}</td>
                    <td>{row.kind} · {row.format || "—"}</td>
                    <td className="adm-tnum text-right">{bytesFmt(row.bytes)}</td>
                    <td className="adm-tnum">{row.backupHoldsCount}</td>
                    <td>
                      <StatusChip
                        tone={row.eligibleForCleanup ? "warn" : "muted"}
                        label={row.eligibleForCleanup ? "Eligible" : row.hasDeletionFence ? "Fenced" : "Held"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {orphans && <PaginationBar busy={loading} page={orphans.meta.page} totalPages={orphans.meta.totalPages} total={orphans.meta.total} onPage={setPage} locale={locale} />}
      </div>
    </div>
  );
}

// ────────────────────────── 7. AI TUTOR ──────────────────────────

export function AiSection({
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);
  const detailRequest = useAdminRequestScope();
  const [detailError, setDetailError] = useState(false);

  const [tab, setTab] = useState<"accounts" | "feedback" | "credits">("accounts");
  const [health, setHealth] = useState<AdminAiHealth | null>(null);
  const [query, setQuery] = useState("");
  const [plan, setPlan] = useState("");
  const [page, setPage] = useState(1);
  const [accounts, setAccounts] = useState<PagedResponse<AdminAiAccountRow> | null>(null);
  const [feedback, setFeedback] = useState<PagedResponse<AdminAiFeedbackRow> | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminAiAccountDetail | null>(null);
  const [deltaInput, setDeltaInput] = useState("");
  const [creditType, setCreditType] = useState<"tutor" | "pdf">("tutor");
  const delta = creditType === "pdf" ? Math.round(Number(deltaInput) * 1000) : Number(deltaInput);
  const validDelta = delta !== 0 && Number.isSafeInteger(delta) && Math.abs(delta) <= (creditType === "pdf" ? 100_000_000 : 100_000) &&
    (creditType === "pdf" ? /^-?\d+(?:\.\d{1,3})?$/.test(deltaInput) : /^-?\d+$/.test(deltaInput));
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    if (tab === "credits") return;
    setLoading(true);
    try {
      const [h, data] = await Promise.all([
        adminReads.aiHealth(getToken, request.signal),
        tab === "accounts"
          ? adminReads.aiAccounts(getToken, { query: query.trim() || undefined, plan: plan || undefined, page, limit: 20 }, request.signal)
          : adminReads.aiFeedback(getToken, { page, limit: 20 }, request.signal),
      ]);
      if (!request.current()) return;
      setHealth(h);
      if (tab === "accounts") setAccounts(data as PagedResponse<AdminAiAccountRow>);
      else setFeedback(data as PagedResponse<AdminAiFeedbackRow>);
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load AI Tutor data.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, onError, page, plan, query, tab]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 150);
    return () => { clearTimeout(t); listRequest.cancel(); };
  }, [load]);

  const loadDetail = useCallback(
    async (uid: string, reset = false) => {
      const request = detailRequest.start();
      setDetailError(false);
      setSelectedUserId(uid);
      setDetail(null);
      if (reset) { setDeltaInput(""); setCreditType("tutor"); }
      try {
        { const result = await adminReads.aiAccountDetail(getToken, uid, request.signal); if (!request.current()) return; setDetail(result); }
      } catch (cause) {
      if (!request.current()) return;
      setDetailError(true);
        onError((cause as AdminApiError)?.message || "Could not load AI account.");
      }
    },
    [getToken, onError],
  );

  return (
    <div className="space-y-4">
      <div className="adm-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <Cpu size={16} style={{ color: "var(--adm-muted)" }} aria-hidden="true" />
          <span className="font-medium">AI Service Gateway</span>
          <StatusChip
            tone={health?.status === "healthy" ? "ok" : health?.status === "degraded" ? "warn" : health?.status === "unreachable" ? "down" : "muted"}
            label={health?.status ?? "—"}
          />
          {health?.latencyMs !== null && health?.latencyMs !== undefined && (
            <span className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>
              {health.latencyMs}ms
            </span>
          )}
          {health && health.models.length > 0 && (
            <span className="text-[12px]" style={{ color: "var(--adm-muted)" }}>
              {health.models.join(" · ")}
            </span>
          )}
        </div>
        <div className="adm-segmented">
          <button
            type="button"
            className="adm-segmented-item"
            aria-pressed={tab === "accounts"}
            onClick={() => {
              setPage(1);
              setTab("accounts");
            }}
          >
            {locale === "vi" ? "Tài khoản & Hạn mức" : "Accounts & Quota"}
          </button>
          <button type="button" className="adm-segmented-item" aria-pressed={tab === "credits"} onClick={() => setTab("credits")}>
            {locale === "vi" ? "Credit & Mức sử dụng" : "Credits & Usage"}
          </button>
          <button
            type="button"
            className="adm-segmented-item"
            aria-pressed={tab === "feedback"}
            onClick={() => {
              setPage(1);
              setTab("feedback");
            }}
          >
            {locale === "vi" ? "Phản hồi ẩn danh" : "Feedback"}
          </button>
        </div>
      </div>

      {tab === "credits" ? <CreditMonitor getToken={getToken} locale={locale} /> : tab === "accounts" ? (
        <>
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
                placeholder="Clerk User ID…"
              />
            </div>
            <div className="adm-segmented">
              {[
                { v: "", l: locale === "vi" ? "Tất cả" : "All" },
                { v: "free", l: "Free" },
                { v: "student_plus", l: "Student Plus" },
                { v: "teacher_pro", l: "Teacher Pro" },
              ].map(opt => (
                <button
                  key={opt.v || "all"}
                  type="button"
                  className="adm-segmented-item"
                  aria-pressed={plan === opt.v}
                  onClick={() => {
                    setPage(1);
                    setPlan(opt.v);
                  }}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>

          <div className="adm-card overflow-hidden">
            {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
              <SkeletonRows rows={5} cols={5} />
            ) : !accounts || accounts.data.length === 0 ? (
              <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
                {locale === "vi" ? "Không có tài khoản AI Tutor phù hợp." : "No AI accounts found."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>{locale === "vi" ? "Tài khoản" : "Account"}</th>
                      <th>{locale === "vi" ? "Gói" : "Plan"}</th>
                      <th className="text-right">AI Tutor</th>
                      <th className="text-right">PDF</th>
                      <th className="hidden md:table-cell text-right">{locale === "vi" ? "Chu kỳ UTC" : "UTC cycle"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.data.map(row => (
                      <tr
                        key={row.userId}
                        data-selected={selectedUserId === row.userId}
                      >
                        <td><AdminIdentityCell name={row.displayName} id={row.userId} locale={locale} onOpen={() => void loadDetail(row.userId, true)} />
                          {row.status && <span className="block text-xs">{row.status}</span>}</td>
                        <td>
                          <StatusChip tone={row.paid ? "accent" : "muted"} label={row.plan.name} />
                        </td>
                        <td className="adm-tnum text-right font-medium">{intFmt(row.credits.available)}<span className="block text-xs">{intFmt(row.credits.used)} {locale === "vi" ? "đã dùng" : "used"}</span></td>
                        <td className="adm-tnum text-right">{row.pdf && row.pdf.configured ? formatCredit(row.pdf.available, locale, true) : "—"}
                          {row.pdf?.configured && <span className="block text-xs">{formatCredit(row.pdf.used, locale, true)} {locale === "vi" ? "đã dùng" : "used"}</span>}</td>
                        <td className="hidden md:table-cell adm-tnum text-right" style={{ color: "var(--adm-muted)" }}>
                          {row.pdf?.period ?? row.paidPeriod ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {accounts && <PaginationBar busy={loading} page={accounts.meta.page} totalPages={accounts.meta.totalPages} total={accounts.meta.total} onPage={setPage} locale={locale} />}
          </div>
        </>
      ) : (
        <div className="adm-card overflow-hidden">
          {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
            <SkeletonRows rows={5} cols={4} />
          ) : !feedback || feedback.data.length === 0 ? (
            <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
              {locale === "vi" ? "Chưa có phản hồi AI Tutor nào." : "No AI feedback reports yet."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>User Ref (HMAC)</th>
                    <th>Reason</th>
                    <th>Topic</th>
                    <th className="text-right">At</th>
                  </tr>
                </thead>
                <tbody>
                  {feedback.data.map(row => (
                    <tr key={row.requestId}>
                      <td className="adm-tnum font-mono text-[12px]">{row.requestId.slice(0, 12)}</td>
                      <td className="adm-tnum font-mono text-[12px]" style={{ color: "var(--adm-muted)" }}>{row.userRefHmac}</td>
                      <td><StatusChip tone="warn" label={row.reason} /></td>
                      <td>{row.topic ?? "—"}</td>
                      <td className="adm-tnum text-right" style={{ color: "var(--adm-muted)" }}>{formatShortDateTime(row.feedbackAt, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {feedback && <PaginationBar busy={loading} page={feedback.meta.page} totalPages={feedback.meta.totalPages} total={feedback.meta.total} onPage={setPage} locale={locale} />}
        </div>
      )}

      <SlideOverDrawer
        open={Boolean(selectedUserId)}
        title={selectedUserId || ""}
        subtitle={detail ? [detail.profile?.displayName, detail.entitlement.plan.name, detail.profile?.status].filter(Boolean).join(" · ") : undefined}
        onClose={() => { detailRequest.cancel(); setSelectedUserId(null); }}
      >
        {detailError ? (<AdminLoadError locale={locale} onRetry={() => { if (selectedUserId) void loadDetail(selectedUserId); }} />) : !detail ? (
          <SkeletonRows rows={4} cols={2} />
        ) : (
          <div className="space-y-5 text-[13px]">
            <h3 className="font-semibold">AI Tutor · {detail.entitlement.period}</h3>
            <dl className="grid grid-cols-3 gap-2 rounded-xl border p-3.5 text-center" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Remaining</dt>
                <dd className="adm-tnum text-[18px] font-semibold">{intFmt(detail.entitlement.credits.available)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Bonus</dt>
                <dd className="adm-tnum text-[18px] font-semibold">{intFmt(detail.bonusCredits)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Used</dt>
                <dd className="adm-tnum text-[18px] font-semibold">
                  {intFmt(detail.entitlement.credits.used)} / {intFmt(detail.entitlement.credits.granted)}
                </dd>
              </div>
            </dl>
            <RemainingEnergy {...detail.entitlement.credits} unit="turn" locale={locale}
              label={locale === "vi" ? "Lượt Trợ lý AI" : "AI Chatbot Quota"} t={(vi, en) => locale === "vi" ? vi : en} />
            {detail.pdf && <div className="space-y-1 border-t border-line pt-3">
              <h3 className="font-semibold">{locale === "vi" ? "Credit soạn bài PDF" : "PDF generation credits"} · {detail.pdf.period}</h3>
              {detail.pdf.configured ? <RemainingEnergy {...detail.pdf} frozen={detail.pdf.frozenAmount} unit="credit" locale={locale}
                label={locale === "vi" ? "Credit soạn bài AI" : "AI Lesson Credits"} t={(vi, en) => locale === "vi" ? vi : en} />
                : <p>{locale === "vi" ? "Chưa cấu hình hạn mức" : "Allowance not configured"}</p>}
            </div>}

            {hasPerm("admin.ai.manage") && (
              <div className="space-y-3 rounded-xl border p-4" style={{ borderColor: "var(--adm-line)" }}>
                <div className="font-medium">{locale === "vi" ? "Điều chỉnh sổ cái hạn mức (L2)" : "Entitlement ledger adjustment (L2)"}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-xs">{locale === "vi" ? "Loại Credit" : "Credit type"}
                    <select className="adm-input" value={creditType} onChange={event => { setDeltaInput(""); setCreditType(event.target.value === "pdf" ? "pdf" : "tutor"); }}>
                      <option value="tutor">AI Tutor</option>
                      {detail.pdf?.configured && detail.profile?.status === "active" && <option value="pdf">PDF</option>}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[12px]" style={{ color: "var(--adm-muted)" }}>{locale === "vi" ? "Số cấp hoặc thu hồi" : "Amount to grant or withdraw"}</span>
                    <input type="number" step={creditType === "pdf" ? 0.001 : 1} className="adm-input adm-tnum" value={deltaInput} onChange={e => setDeltaInput(e.target.value)} />
                  </label>
                </div>
                <p className="text-xs">{locale === "vi" ? "Cấp gói ưu đãi trong mục Người dùng." : "Grant promotions in User Management."}</p>
                <button
                  type="button"
                  className="adm-btn-primary w-full"
                  disabled={!validDelta || creditType === "pdf" && !!detail.pdf?.frozen}
                  onClick={() => {
                    const kind = creditType === "pdf" ? "PDF" : "AI Tutor";
                    const target = encodeURIComponent(detail.userId);
                    const path = creditType === "pdf" ? `/admin/ai/hybrid/accounts/${target}/adjustments` : `/admin/ai/accounts/${target}/entitlement-adjustments`;
                    openMutation({
                      title: locale === "vi" ? `Điều chỉnh Credit ${kind}` : `Adjust ${kind} credits`,
                      actionLabel: locale === "vi" ? "Ghi sổ cái" : "Apply adjustment",
                      stepUpLabel: "L2",
                      summaryPairs: [
                        { label: "User", value: detail.userId },
                        { label: kind, value: formatCredit(delta, locale, creditType === "pdf") },
                      ],
                      onSubmit: async (reason, operationKey) => {
                        await mutate(path, "POST", {
                          delta,
                          reason,
                          operationKey,
                        });
                        onToast(locale === "vi" ? "Đã ghi nhận điều chỉnh hạn mức AI." : "AI entitlement updated.");
                        await Promise.all([load(), loadDetail(detail.userId)]);
                      },
                    });
                  }}
                >
                  {locale === "vi" ? "Áp dụng điều chỉnh (L2)" : "Apply adjustment (L2)"}
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>
                {locale === "vi" ? "Lịch sử điều chỉnh" : "Adjustment ledger"}
              </div>
              {detail.adjustments.length === 0 ? (
                <p className="text-[12px]" style={{ color: "var(--adm-muted)" }}>—</p>
              ) : (
                <ul className="divide-y rounded-xl border" style={{ borderColor: "var(--adm-line)" }}>
                  {detail.adjustments.slice().reverse().map(adj => (
                    <li key={adj.id} className="p-3 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="adm-tnum font-medium">
                          {adj.delta >= 0 ? `+${adj.delta}` : adj.delta} {adj.plan ? `· ${adj.plan}` : ""}
                        </span>
                        <span className="adm-tnum text-[11px]" style={{ color: "var(--adm-muted)" }}>
                          {formatShortDateTime(adj.at, locale)}
                        </span>
                      </div>
                      <div className="text-[12px]" style={{ color: "var(--adm-ink-2)" }}>{adj.reason}</div>
                      {(adj.before != null || adj.after != null) && <div className="text-xs">{adj.actorId} · {adj.before ?? "—"} → {adj.after ?? "—"}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

// ────────────────────────── 8. OPS (MAIL OUTBOX & WEBHOOK RECEIPTS) ──────────────────────────

export function OpsSection({
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [tab, setTab] = useState<"mail" | "webhooks">("mail");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [mailList, setMailList] = useState<PagedResponse<AdminMailOutboxRow> | null>(null);
  const [webhooks, setWebhooks] = useState<PagedResponse<AdminWebhookReceiptRow> | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      if (tab === "mail") {
        { const result = await adminReads.mailOutbox(getToken, { status: status || undefined, page, limit: 20 }, request.signal); if (!request.current()) return; setMailList(result); }
      } else {
        { const result = await adminReads.webhookReceipts(getToken, { status: status || undefined, page, limit: 20 }, request.signal); if (!request.current()) return; setWebhooks(result); }
      }
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load ops queue.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, onError, page, status, tab]);

  useEffect(() => {
    void load();

    return () => listRequest.cancel();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="adm-segmented">
          <button
            type="button"
            className="adm-segmented-item inline-flex items-center gap-1.5"
            aria-pressed={tab === "mail"}
            onClick={() => {
              setPage(1);
              setStatus("");
              setTab("mail");
            }}
          >
            <Mail size={13} /> Mail Outbox
          </button>
          <button
            type="button"
            className="adm-segmented-item inline-flex items-center gap-1.5"
            aria-pressed={tab === "webhooks"}
            onClick={() => {
              setPage(1);
              setStatus("");
              setTab("webhooks");
            }}
          >
            <Webhook size={13} /> Webhook Receipts
          </button>
        </div>

        <div className="adm-segmented">
          {(tab === "mail" ? ["", "failed", "queued", "sent"] : ["", "failed", "processed"]).map(st => (
            <button
              key={st || "all"}
              type="button"
              className="adm-segmented-item"
              aria-pressed={status === st}
              onClick={() => {
                setPage(1);
                setStatus(st);
              }}
            >
              {st || (locale === "vi" ? "Tất cả" : "All")}
            </button>
          ))}
        </div>
      </div>

      <div className="adm-card overflow-hidden">
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : tab === "mail" ? (
          !mailList || mailList.data.length === 0 ? (
            <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
              {locale === "vi" ? "Không có bản ghi mail outbox." : "No mail outbox entries."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>{locale === "vi" ? "Tiêu đề & Nguồn" : "Subject & Source"}</th>
                    <th className="hidden sm:table-cell">{locale === "vi" ? "Người nhận" : "Recipient"}</th>
                    <th>Status</th>
                    <th className="text-right">Attempts</th>
                    <th className="text-right">{locale === "vi" ? "Thao tác" : "Action"}</th>
                  </tr>
                </thead>
                <tbody>
                  {mailList.data.map(row => (
                    <tr key={row.id}>
                      <td>
                        <div className="font-medium truncate max-w-xs">{row.subject}</div>
                        <div className="text-[11px]" style={{ color: "var(--adm-muted)" }}>{row.source}</div>
                      </td>
                      <td className="hidden sm:table-cell adm-tnum">{row.recipientMasked ?? "—"}</td>
                      <td>
                        <StatusChip
                          tone={row.status === "sent" ? "ok" : row.status === "failed" ? "down" : "accent"}
                          label={row.status}
                          tip={row.lastError || undefined}
                        />
                      </td>
                      <td className="adm-tnum text-right">{row.attempts}</td>
                      <td className="text-right">
                        {hasPerm("admin.ops.manage") && row.status !== "sent" ? (
                          <button
                            type="button"
                            className="adm-btn-ghost"
                            onClick={() =>
                              openMutation({
                                title: locale === "vi" ? "Thử gửi lại email outbox" : "Retry mail outbox item",
                                actionLabel: locale === "vi" ? "Thử lại (L2)" : "Retry (L2)",
                                stepUpLabel: "L2",
                                summaryPairs: [
                                  { label: "Item", value: row.id },
                                  { label: "Source", value: row.source },
                                ],
                                onSubmit: async (reason, operationKey) => {
                                  await mutate(`/admin/ops/mail-outbox/${encodeURIComponent(row.id)}/retry`, "POST", {
                                    reason,
                                    operationKey,
                                  });
                                  onToast(locale === "vi" ? "Đã xếp lại hàng đợi gửi mail." : "Mail requeued.");
                                  await load();
                                },
                              })
                            }
                          >
                            {locale === "vi" ? "Thử lại" : "Retry"}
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
          )
        ) : !webhooks || webhooks.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Chưa có webhook receipt nào." : "No webhook receipts found."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Event ID</th>
                  <th>Status</th>
                  <th className="text-right">At</th>
                </tr>
              </thead>
              <tbody>
                {webhooks.data.map(row => (
                  <tr key={row.id}>
                    <td className="font-medium">{row.provider || (locale === "vi" ? "Thiếu dữ liệu" : "Unavailable")}</td>
                    <td className="adm-tnum font-mono text-[12px]">{row.eventId || (locale === "vi" ? "Chưa ghi nhận" : "Not recorded")}</td>
                    <td>
                      <StatusChip tone={row.status === "processed" ? "ok" : row.status === "failed" ? "down" : "warn"} label={row.status} />
                    </td>
                    <td className="adm-tnum text-right" style={{ color: "var(--adm-muted)" }}>
                      {formatShortDateTime(row.createdAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "mail" && mailList && (
          <PaginationBar busy={loading} page={mailList.meta.page} totalPages={mailList.meta.totalPages} total={mailList.meta.total} onPage={setPage} locale={locale} />
        )}
        {tab === "webhooks" && webhooks && (
          <PaginationBar busy={loading} page={webhooks.meta.page} totalPages={webhooks.meta.totalPages} total={webhooks.meta.total} onPage={setPage} locale={locale} />
        )}
      </div>
    </div>
  );
}

// ────────────────────────── 9. SECURITY & ABUSE ──────────────────────────

export function SecuritySection({
  locale,
  getToken,
  mutate,
  openMutation,
  openIntent,
  onError,
  onToast,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);
  const detailRequest = useAdminRequestScope();
  const [detailError, setDetailError] = useState(false);

  const [tab, setTab] = useState<"cases" | "risk" | "rules">("cases");
  const [overview, setOverview] = useState<AdminSecurityOverview | null>(null);
  const [caseStatus, setCaseStatus] = useState("open");
  const [severity, setSeverity] = useState("");
  const [page, setPage] = useState(1);
  const [cases, setCases] = useState<PagedResponse<AdminAbuseCaseRow> | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [caseDetail, setCaseDetail] = useState<AdminAbuseCaseDetail | null>(null);

  const [riskLookupId, setRiskLookupId] = useState("");
  const [userRisk, setUserRisk] = useState<AdminUserRisk | null>(null);
  const riskRequest = useAdminRequestScope();
  const [riskLoading, setRiskLoading] = useState(false);
  const [newRestrType, setNewRestrType] = useState<RestrictionType>("chat_cooldown");
  const [newRestrHours, setNewRestrHours] = useState("2");

  const [editingRule, setEditingRule] = useState<AbuseRuleConfig | null>(null);
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [ruleThresholds, setRuleThresholds] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      const [ov, cs] = await Promise.all([
        adminReads.securityOverview(getToken, request.signal),
        adminReads.securityCases(getToken, {
          status: caseStatus || undefined,
          severity: severity || undefined,
          page,
          limit: 20,
        }, request.signal),
      ]);
      if (!request.current()) return;
      setOverview(ov);
      setCases(cs);
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load security data.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [caseStatus, getToken, onError, page, severity]);

  useEffect(() => {
    void load();

    return () => listRequest.cancel();
  }, [load]);

  const loadCase = useCallback(
    async (id: string) => {
      const request = detailRequest.start();
      setDetailError(false);
      setSelectedCaseId(id);
      setCaseDetail(null);
      try {
        { const result = await adminReads.securityCaseDetail(getToken, id, request.signal); if (!request.current()) return; setCaseDetail(result); }
      } catch (cause) {
      if (!request.current()) return;
      setDetailError(true);
        onError((cause as AdminApiError)?.message || "Could not load case detail.");
      }
    },
    [getToken, onError],
  );

  const lookupRisk = useCallback(
    async (uid: string) => {
      if (!uid.trim()) return;
      const request = riskRequest.start();
      setRiskLoading(true);
      setUserRisk(null);
      try {
        const result = await adminReads.userRisk(getToken, uid.trim(), request.signal);
        if (!request.current()) return;
        setUserRisk(result);
        onError("");
      } catch (cause) {
        if (!request.current()) return;
        onError((cause as AdminApiError)?.message || "Could not load user risk.");
      } finally {
        if (request.current()) setRiskLoading(false);
      }
    },
    [getToken, onError],
  );

  const azpData = (overview?.azpTelemetry.missingAzpByDay ?? []).map(d => ({
    key: d.day,
    label: d.day.slice(5),
    value: Math.round(d.ratio * 1000) / 10,
    subValue: `${intFmt(d.missingAzpCount)} / ${intFmt(d.totalAuthRequests)}`,
    warn: d.ratio >= 0.1,
  }));

  const topRuleMax = Math.max(1, ...(overview?.topRules.map(r => r.caseCount) ?? [1]));
  const topRuleTotal = Math.max(1, (overview?.topRules ?? []).reduce((a, b) => a + b.caseCount, 0));

  return (
    <div className="space-y-4">
      <KpiStrip
        loading={loading && !overview}
        items={[
          {
            id: "open_total",
            label: locale === "vi" ? "Case đang mở" : "Open cases",
            value: overview?.openCases.total ?? null,
            exactTip: `${intFmt(overview?.openCases.total ?? 0)} open or acknowledged`,
            tone: overview && overview.openCases.total > 0 ? "warn" : "default",
            icon: <ShieldAlert size={15} strokeWidth={1.3} />,
          },
          {
            id: "high_sev",
            label: locale === "vi" ? "Mức cao (High)" : "High severity",
            value: overview?.openCases.bySeverity?.high ?? null,
            exactTip: `${intFmt(overview?.openCases.bySeverity?.high ?? 0)} high severity cases`,
            tone: overview && (overview.openCases.bySeverity?.high ?? 0) > 0 ? "down" : "default",
            icon: <Shield size={15} strokeWidth={1.3} />,
          },
          {
            id: "azp",
            label: "AUTH_REQUIRE_AZP",
            value: overview ? (overview.azpTelemetry.requireAzpEnabled ? "Enforced" : "Observe") : null,
            exactTip: overview?.azpTelemetry.requireAzpEnabled
              ? "Missing azp rejected with 401"
              : "Chưa áp dụng — chỉ ghi nhận tín hiệu token_missing_azp",
            baseline: overview?.azpTelemetry.requireAzpEnabled ? "401 active" : "Chưa áp dụng",
            icon: <KeyRound size={15} strokeWidth={1.3} />,
          },
          {
            id: "rules",
            label: locale === "vi" ? "Luật phát hiện" : "Active rules",
            value: overview ? overview.rules.filter(r => r.enabled).length : null,
            exactTip: `${overview?.rules.length ?? 0} total rules · rev ${overview?.settingsRevision ?? 0}`,
            baseline: `rev ${overview?.settingsRevision ?? 0}`,
            icon: <Sliders size={15} strokeWidth={1.3} />,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ScrubBarChart
            title={locale === "vi" ? "Tỉ lệ token thiếu azp (%)" : "Missing azp ratio (%)"}
            totalLabel={locale === "vi" ? "Theo ngày" : "Daily"}
            totalFormatted={
              azpData.length > 0 ? `${azpData[azpData.length - 1].value}%` : "0%"
            }
            data={azpData}
            formatVal={v => `${v}%`}
            emptyHint={locale === "vi" ? "Chưa có dữ liệu đo azp theo ngày." : "No daily azp telemetry yet."}
          />
        </div>
        <section className="adm-card p-5 lg:col-span-5">
          <h2 className="text-[15px] font-semibold">{locale === "vi" ? "Luật kích hoạt nhiều nhất" : "Top triggered rules"}</h2>
          <div className="mt-3 space-y-1">
            {!overview || overview.topRules.length === 0 ? (
              <p className="py-6 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
                {locale === "vi" ? "Chưa có luật nào kích hoạt." : "No active rule hits."}
              </p>
            ) : (
              overview.topRules.slice(0, 6).map(r => (
                <RankedBarRow
                  key={r.ruleId}
                  label={r.ruleId}
                  value={r.caseCount}
                  max={topRuleMax}
                  total={topRuleTotal}
                  tone="warn"
                />
              ))
            )}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="adm-segmented">
          <button type="button" className="adm-segmented-item" aria-pressed={tab === "cases"} onClick={() => setTab("cases")}>
            {locale === "vi" ? "Hàng đợi cảnh báo" : "Abuse cases"}
          </button>
          <button type="button" className="adm-segmented-item" aria-pressed={tab === "risk"} onClick={() => setTab("risk")}>
            {locale === "vi" ? "Rủi ro & Hạn chế user" : "User risk & limits"}
          </button>
          <button type="button" className="adm-segmented-item" aria-pressed={tab === "rules"} onClick={() => setTab("rules")}>
            {locale === "vi" ? "Ngưỡng luật (L3)" : "Rules (L3)"}
          </button>
        </div>

        {tab === "cases" && (
          <div className="flex flex-wrap gap-2">
            <div className="adm-segmented">
              {["open", "acknowledged", "resolved", "false_positive", ""].map(st => (
                <button
                  key={st || "all"}
                  type="button"
                  className="adm-segmented-item"
                  aria-pressed={caseStatus === st}
                  onClick={() => {
                    setPage(1);
                    setCaseStatus(st);
                  }}
                >
                  {st || (locale === "vi" ? "Tất cả" : "All")}
                </button>
              ))}
            </div>
            <div className="adm-segmented">
              {["", "high", "medium", "low"].map(sv => (
                <button
                  key={sv || "all"}
                  type="button"
                  className="adm-segmented-item"
                  aria-pressed={severity === sv}
                  onClick={() => {
                    setPage(1);
                    setSeverity(sv);
                  }}
                >
                  {sv || "All sev"}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {tab === "cases" && (
        <div className="adm-card overflow-hidden">
          {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
            <SkeletonRows rows={5} cols={5} />
          ) : !cases || cases.data.length === 0 ? (
            <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
              {locale === "vi" ? "Không có cảnh báo phù hợp." : "No matching abuse cases."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>User ID</th>
                    <th>Severity</th>
                    <th className="text-right">Risk</th>
                    <th className="hidden sm:table-cell">Rules</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {cases.data.map(row => (
                    <tr
                      key={row.id}
                      data-selected={selectedCaseId === row.id}
                      className="cursor-pointer"
                      onClick={() => void loadCase(row.id)}
                    >
                      <td className="adm-tnum font-mono text-[12px]"><button type="button" className="text-left hover:underline" onClick={event => { event.stopPropagation(); void loadCase(row.id); }}>{row.userId}</button></td>
                      <td>
                        <StatusChip tone={row.severity === "high" ? "down" : row.severity === "medium" ? "warn" : "muted"} label={row.severity} />
                      </td>
                      <td className="adm-tnum text-right font-semibold">{row.riskScore}</td>
                      <td className="hidden sm:table-cell text-[12px]" style={{ color: "var(--adm-ink-2)" }}>
                        {row.ruleIds.join(", ") || "—"}
                      </td>
                      <td>
                        <StatusChip
                          tone={row.status === "open" ? "warn" : row.status === "acknowledged" ? "accent" : "ok"}
                          label={row.status}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {cases && <PaginationBar busy={loading} page={cases.meta.page} totalPages={cases.meta.totalPages} total={cases.meta.total} onPage={setPage} locale={locale} />}
        </div>
      )}

      {tab === "risk" && (
        <div className="space-y-4">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={e => {
              e.preventDefault();
              void lookupRisk(riskLookupId);
            }}
          >
            <input
              type="text"
              className="adm-input max-w-sm"
              value={riskLookupId}
              onChange={e => { riskRequest.cancel(); setRiskLoading(false); setUserRisk(null); setRiskLookupId(e.target.value); }}
              placeholder="Clerk User ID…"
            />
            <button type="submit" className="adm-btn-primary" disabled={riskLoading || !riskLookupId.trim()}>
              {riskLoading ? (locale === "vi" ? "Đang tra cứu…" : "Loading…") : locale === "vi" ? "Tra cứu rủi ro" : "Lookup risk"}
            </button>
          </form>

          {userRisk && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="adm-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[12px]" style={{ color: "var(--adm-muted)" }}>{userRisk.userId}</div>
                    <div className="adm-tnum text-[24px] font-semibold">Risk {userRisk.riskScore}</div>
                  </div>
                  <StatusChip tone={userRisk.riskScore >= 60 ? "down" : userRisk.riskScore >= 30 ? "warn" : "ok"} label={userRisk.latestCaseStatus ?? "clean"} />
                </div>

                {hasPerm("admin.security.manage") && (
                  <div className="space-y-2.5 rounded-xl border p-3.5" style={{ borderColor: "var(--adm-line)" }}>
                    <div className="text-[12px] font-medium">{locale === "vi" ? "Thêm hạn chế tạm thời (L2)" : "Add restriction (L2)"}</div>
                    <div className="grid grid-cols-2 gap-2">
                      <select className="adm-input" value={newRestrType} onChange={e => setNewRestrType(e.target.value as RestrictionType)}>
                        {(["chat_cooldown", "chat_reduced_quota", "chat_disabled", "join_blocked", "upload_blocked", "request_slowdown"] as const).map(rt => (
                          <option key={rt} value={rt}>{rt}</option>
                        ))}
                      </select>
                      <input type="number" min={1} max={720} className="adm-input adm-tnum" value={newRestrHours} onChange={e => setNewRestrHours(e.target.value)} placeholder="Hours" />
                    </div>
                    <button
                      type="button"
                      className="adm-btn-primary w-full"
                      onClick={() => {
                        const hrs = Math.max(1, Number(newRestrHours) || 2);
                        const expiresAt = new Date(Date.now() + hrs * 3600_000).toISOString();
                        openMutation({
                          title: `${locale === "vi" ? "Áp hạn chế" : "Apply restriction"} · ${newRestrType}`,
                          actionLabel: locale === "vi" ? "Áp dụng (L2)" : "Apply (L2)",
                          stepUpLabel: "L2",
                          summaryPairs: [
                            { label: "User", value: userRisk.userId },
                            { label: "Type", value: newRestrType },
                            { label: "Duration", value: `${hrs}h` },
                          ],
                          onSubmit: async (reason, operationKey) => {
                            await mutate(`/admin/users/${encodeURIComponent(userRisk.userId)}/restrictions`, "POST", {
                              type: newRestrType,
                              expiresAt,
                              reason,
                              operationKey,
                            });
                            onToast(locale === "vi" ? "Đã áp dụng hạn chế tạm thời." : "Restriction applied.");
                            await lookupRisk(userRisk.userId);
                          },
                        });
                      }}
                    >
                      {locale === "vi" ? "Áp hạn chế" : "Apply restriction"}
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>
                    {locale === "vi" ? "Hạn chế đang hiệu lực" : "Active restrictions"}
                  </div>
                  {userRisk.activeRestrictions.length === 0 ? (
                    <p className="text-[13px]" style={{ color: "var(--adm-muted)" }}>—</p>
                  ) : (
                    <ul className="divide-y rounded-xl border" style={{ borderColor: "var(--adm-line)" }}>
                      {userRisk.activeRestrictions.map(r => (
                        <li key={r.id} className="flex items-center justify-between gap-2 p-3 text-[13px]">
                          <div>
                            <div className="font-medium">{r.type} · {r.source}</div>
                            <div className="adm-tnum text-[11px]" style={{ color: "var(--adm-muted)" }}>
                              {r.expiresAt ? formatShortDateTime(r.expiresAt, locale) : "Manual"}
                            </div>
                          </div>
                          {hasPerm("admin.security.manage") && (
                            <button
                              type="button"
                              className="adm-btn-ghost"
                              onClick={() =>
                                openMutation({
                                  title: locale === "vi" ? "Gỡ hạn chế sớm" : "Lift restriction early",
                                  actionLabel: locale === "vi" ? "Gỡ hạn chế" : "Lift restriction",
                                  stepUpLabel: "L2",
                                  summaryPairs: [{ label: "Type", value: r.type }],
                                  onSubmit: async (reason, operationKey) => {
                                    await mutate(
                                      `/admin/users/${encodeURIComponent(userRisk.userId)}/restrictions/${encodeURIComponent(r.id)}`,
                                      "DELETE",
                                      { reason, operationKey },
                                    );
                                    onToast(locale === "vi" ? "Đã gỡ hạn chế." : "Restriction lifted.");
                                    await lookupRisk(userRisk.userId);
                                  },
                                })
                              }
                            >
                              {locale === "vi" ? "Gỡ" : "Remove"}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="adm-card p-5 space-y-2">
                <h3 className="text-[14px] font-semibold">{locale === "vi" ? "Tín hiệu gần đây (ẩn danh)" : "Recent signals"}</h3>
                {userRisk.recentSignals.length === 0 ? (
                  <p className="text-[13px]" style={{ color: "var(--adm-muted)" }}>—</p>
                ) : (
                  <ul className="divide-y text-[12px]" style={{ borderColor: "var(--adm-line)" }}>
                    {userRisk.recentSignals.slice(0, 12).map(s => (
                      <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <span className="font-medium">{s.type}</span>
                          <span className="ml-2 font-mono text-[11px]" style={{ color: "var(--adm-muted)" }}>{s.routeTemplate}</span>
                        </div>
                        <span className="adm-tnum shrink-0" style={{ color: "var(--adm-muted)" }}>{formatShortDateTime(s.at, locale)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {tab === "rules" && overview && (
        <div className="adm-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Rule ID</th>
                  <th>Severity</th>
                  <th className="text-right">Score Δ</th>
                  <th>Thresholds</th>
                  <th>State</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {overview.rules.map(rule => (
                  <tr key={rule.ruleId}>
                    <td className="font-mono text-[12px] font-medium">{rule.ruleId}</td>
                    <td><StatusChip tone={rule.severity === "high" ? "down" : "warn"} label={rule.severity} /></td>
                    <td className="adm-tnum text-right">+{rule.scoreDelta}</td>
                    <td className="adm-tnum text-[12px]" style={{ color: "var(--adm-ink-2)" }}>
                      {Object.entries(rule.thresholds).map(([k, v]) => `${k}=${v}`).join(" · ")}
                    </td>
                    <td><StatusChip tone={rule.enabled ? "ok" : "muted"} label={rule.enabled ? "Enabled" : "Disabled"} /></td>
                    <td className="text-right">
                      {hasPerm("admin.security.manage") ? (
                        <button
                          type="button"
                          className="adm-btn-ghost"
                          onClick={() => {
                            setEditingRule(rule);
                            setRuleEnabled(rule.enabled);
                            setRuleThresholds(
                              Object.fromEntries(Object.entries(rule.thresholds).map(([k, v]) => [k, String(v)])),
                            );
                          }}
                        >
                          {locale === "vi" ? "Chỉnh (L3)" : "Edit (L3)"}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SlideOverDrawer
        open={Boolean(selectedCaseId)}
        title={caseDetail ? `Case · ${caseDetail.userId}` : ""}
        subtitle={caseDetail ? `rev ${caseDetail.revision} · risk ${caseDetail.riskScore}` : undefined}
        onClose={() => { detailRequest.cancel(); setSelectedCaseId(null); }}
      >
        {detailError ? (<AdminLoadError locale={locale} onRetry={() => { if (selectedCaseId) void loadCase(selectedCaseId); }} />) : !caseDetail ? (
          <SkeletonRows rows={4} cols={2} />
        ) : (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap gap-2">
              <StatusChip tone={caseDetail.severity === "high" ? "down" : "warn"} label={caseDetail.severity} />
              <StatusChip tone="accent" label={caseDetail.status} />
            </div>

            {hasPerm("admin.security.manage") && ["open", "acknowledged"].includes(caseDetail.status) && (
              <div className="flex flex-wrap gap-2">
                {caseDetail.status === "open" && (
                  <button
                    type="button"
                    className="adm-btn-ghost"
                    onClick={() =>
                      openMutation({
                        title: "Acknowledge case",
                        actionLabel: "Acknowledge (L2)",
                        stepUpLabel: "L2",
                        summaryPairs: [{ label: "Case", value: caseDetail.id }],
                        onSubmit: async (reason, operationKey) => {
                          await mutate(`/admin/security/cases/${encodeURIComponent(caseDetail.id)}/acknowledge`, "POST", {
                            expectedRevision: caseDetail.revision,
                            reason,
                            operationKey,
                          });
                          onToast("Case acknowledged.");
                          await Promise.all([load(), loadCase(caseDetail.id)]);
                        },
                      })
                    }
                  >
                    Acknowledge
                  </button>
                )}
                <button
                  type="button"
                  className="adm-btn-primary"
                  onClick={() =>
                    openMutation({
                      title: "Resolve case",
                      actionLabel: "Resolve (L2)",
                      stepUpLabel: "L2",
                      summaryPairs: [{ label: "Case", value: caseDetail.id }],
                      onSubmit: async (reason, operationKey) => {
                        await mutate(`/admin/security/cases/${encodeURIComponent(caseDetail.id)}/resolve`, "POST", {
                          expectedRevision: caseDetail.revision,
                          reason,
                          operationKey,
                        });
                        onToast("Case resolved.");
                        await Promise.all([load(), loadCase(caseDetail.id)]);
                      },
                    })
                  }
                >
                  Resolve
                </button>
                <button
                  type="button"
                  className="adm-btn-ghost"
                  onClick={() =>
                    openMutation({
                      title: locale === "vi" ? "Đánh dấu báo nhầm (hạ rủi ro & gỡ hạn chế tự động)" : "Mark false positive",
                      actionLabel: "False positive (L2)",
                      stepUpLabel: "L2",
                      summaryPairs: [{ label: "Case", value: caseDetail.id }],
                      onSubmit: async (reason, operationKey) => {
                        await mutate(`/admin/security/cases/${encodeURIComponent(caseDetail.id)}/false-positive`, "POST", {
                          expectedRevision: caseDetail.revision,
                          reason,
                          operationKey,
                        });
                        onToast(locale === "vi" ? "Đã đánh dấu báo nhầm." : "Marked false positive.");
                        await Promise.all([load(), loadCase(caseDetail.id)]);
                      },
                    })
                  }
                >
                  False positive
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>Signals ({caseDetail.signals.length})</div>
              <ul className="divide-y rounded-xl border text-[12px]" style={{ borderColor: "var(--adm-line)" }}>
                {caseDetail.signals.map(s => (
                  <li key={s.id} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">{s.type}</div>
                      <div className="font-mono text-[11px]" style={{ color: "var(--adm-muted)" }}>{s.routeTemplate}</div>
                    </div>
                    <span className="adm-tnum shrink-0" style={{ color: "var(--adm-muted)" }}>{formatShortDateTime(s.at, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(editingRule)}
        title={editingRule ? `Rule · ${editingRule.ruleId}` : ""}
        subtitle={`Settings rev ${overview?.settingsRevision ?? 0}`}
        onClose={() => setEditingRule(null)}
      >
        {editingRule && (
          <div className="space-y-4 text-[13px]">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={ruleEnabled} onChange={e => setRuleEnabled(e.target.checked)} />
              <span>{locale === "vi" ? "Bật luật phát hiện" : "Rule enabled"}</span>
            </label>
            {Object.entries(ruleThresholds).map(([k, v]) => (
              <label key={k} className="block space-y-1">
                <span className="font-mono text-[12px]" style={{ color: "var(--adm-muted)" }}>{k}</span>
                <input
                  type="number"
                  min={0}
                  className="adm-input adm-tnum"
                  value={v}
                  onChange={e => setRuleThresholds(prev => ({ ...prev, [k]: e.target.value }))}
                />
              </label>
            ))}
            <button
              type="button"
              className="adm-btn-primary w-full"
              onClick={() => {
                const numeric: Record<string, number> = {};
                for (const [k, v] of Object.entries(ruleThresholds)) numeric[k] = Number(v);
                openIntent({
                  action: "update_security_rule",
                  title: `Update rule ${editingRule.ruleId} (L3)`,
                  payload: {
                    ruleId: editingRule.ruleId,
                    enabled: ruleEnabled,
                    thresholds: numeric,
                    expectedRevision: overview?.settingsRevision ?? 0,
                  },
                  summaryPairs: [
                    { label: "Rule", value: editingRule.ruleId },
                    { label: "Enabled", value: String(ruleEnabled) },
                    { label: "Revision", value: String(overview?.settingsRevision ?? 0) },
                  ],
                  onComplete: () => {
                    setEditingRule(null);
                    void load();
                  },
                });
              }}
            >
              {locale === "vi" ? "Tạo L3 Intent cập nhật luật" : "Create L3 Intent"}
            </button>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

// ────────────────────────── 10. AUDIT LOG & EXCEL EXPORT ──────────────────────────

export function AuditSection({
  locale,
  getToken,
  openIntent,
  onError,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [actorId, setActorId] = useState("");
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<PagedResponse<AdminAuditEventRow> | null>(null);
  const [verify, setVerify] = useState<AdminAuditVerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [selected, setSelected] = useState<AdminAuditEventRow | null>(null);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      const fromIso = fromDay ? `${fromDay}T00:00:00.000Z` : undefined;
      const toIso = toDay ? `${toDay}T23:59:59.999Z` : undefined;
      { const result = await adminReads.auditEvents(getToken, {
          actorId: actorId.trim() || undefined,
          action: action.trim() || undefined,
          outcome: outcome || undefined,
          from: fromIso,
          to: toIso,
          page,
          limit: 25,
        }, request.signal); if (!request.current()) return; setList(result); }
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load audit events.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [action, actorId, fromDay, getToken, onError, outcome, page, toDay]);

  useEffect(() => {
    const t = setTimeout(() => void loadList(), 150);
    return () => { clearTimeout(t); listRequest.cancel(); };
  }, [loadList]);

  async function runVerify() {
    setVerifying(true);
    try {
      setVerify(await adminReads.auditVerify(getToken));
      onError("");
    } catch (cause) {
      onError((cause as AdminApiError)?.message || "Chain verification failed.");
    } finally {
      setVerifying(false);
    }
  }

  function startExcelExport() {
    const today = new Date().toISOString().slice(0, 10);
    const defaultFrom = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
    const expFrom = `${fromDay || defaultFrom}T00:00:00.000Z`;
    const expTo = `${toDay || today}T23:59:59.999Z`;
    const filters: Record<string, string> = {};
    if (actorId.trim()) filters.actorId = actorId.trim();
    if (action.trim()) filters.action = action.trim();
    if (outcome) filters.outcome = outcome;

    openIntent({
      action: "export_audit_events",
      title: locale === "vi" ? "Xuất nhật ký kiểm toán (.xlsx · L3)" : "Export audit log (.xlsx · L3)",
      payload: { from: expFrom, to: expTo, ...(Object.keys(filters).length > 0 ? { filters } : {}) },
      excelExport: { from: expFrom, to: expTo, filters },
      summaryPairs: [
        { label: "From", value: expFrom.slice(0, 10) },
        { label: "To", value: expTo.slice(0, 10) },
        { label: "Format", value: "Streaming .xlsx (≤200k rows)" },
        { label: "Retention", value: "365d TTL · local save" },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            className="adm-input w-44"
            value={actorId}
            onChange={e => {
              setPage(1);
              setActorId(e.target.value);
            }}
            placeholder="Actor ID…"
          />
          <input
            type="search"
            className="adm-input w-44"
            value={action}
            onChange={e => {
              setPage(1);
              setAction(e.target.value);
            }}
            placeholder="Action…"
          />
          <div className="adm-segmented">
            {["", "success", "denied"].map(o => (
              <button
                key={o || "all"}
                type="button"
                className="adm-segmented-item"
                aria-pressed={outcome === o}
                onClick={() => {
                  setPage(1);
                  setOutcome(o);
                }}
              >
                {o || (locale === "vi" ? "Tất cả" : "All")}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RangeCalendarPopover
            from={fromDay}
            to={toDay}
            locale={locale}
            onApply={(f, t) => {
              setPage(1);
              setFromDay(f);
              setToDay(t);
            }}
          />
          <button type="button" className="adm-pill" disabled={verifying} onClick={() => void runVerify()}>
            <ShieldCheck size={14} /> {verifying ? "…" : locale === "vi" ? "Kiểm chứng chuỗi" : "Verify chain"}
          </button>
          {hasPerm("admin.audit.export") && (
            <button type="button" className="adm-btn-primary" onClick={startExcelExport}>
              <FileSpreadsheet size={14} /> {locale === "vi" ? "Xuất .xlsx (L3)" : "Export .xlsx (L3)"}
            </button>
          )}
        </div>
      </div>

      {verify && (
        <div
          className="adm-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]"
          style={{
            borderColor: verify.valid
              ? "color-mix(in srgb, var(--adm-up) 35%, transparent)"
              : "color-mix(in srgb, var(--adm-down) 45%, transparent)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <StatusChip
              tone={verify.valid ? "ok" : "down"}
              label={verify.valid ? (locale === "vi" ? "Chuỗi băm toàn vẹn" : "Hash-chain valid") : `${verify.reason} (#${verify.brokenAtSeq})`}
            />
            <span className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>
              {intFmt(verify.checkedCount)} events · seq {verify.fromSeq ?? "—"}–{verify.toSeq ?? "—"}
              {verify.anchorCheckpointDay ? ` · anchor ${verify.anchorCheckpointDay}` : ""}
            </span>
          </div>
        </div>
      )}

      <div className="adm-card overflow-hidden">
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void loadList()} />) : loading ? (
          <SkeletonRows rows={6} cols={5} />
        ) : !list || list.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không có bản ghi kiểm toán trong khoảng này." : "No audit events match."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th className="w-16">Seq</th>
                  <th>Action</th>
                  <th className="hidden sm:table-cell">Actor</th>
                  <th>Outcome</th>
                  <th className="text-right">At</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map(row => (
                  <tr key={row.seq} className="cursor-pointer" onClick={() => setSelected(row)}>
                    <td className="adm-tnum font-mono text-[12px]"><button type="button" className="hover:underline" onClick={event => { event.stopPropagation(); setSelected(row); }}>#{row.seq}</button></td>
                    <td>
                      <div className="font-medium">{row.action}</div>
                      <div className="truncate max-w-xs text-[12px]" style={{ color: "var(--adm-muted)" }}>
                        {row.target.type}:{row.target.id}
                      </div>
                    </td>
                    <td className="hidden sm:table-cell adm-tnum font-mono text-[12px]">{row.actorId}</td>
                    <td>
                      <StatusChip tone={row.outcome === "success" ? "ok" : "down"} label={`${row.outcome} · ${row.stepUpLevel}`} />
                    </td>
                    <td className="adm-tnum text-right" style={{ color: "var(--adm-muted)" }}>
                      {formatShortDateTime(row.at, locale)}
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
        open={Boolean(selected)}
        title={selected ? `Audit #${selected.seq} · ${selected.action}` : ""}
        subtitle={selected ? `${selected.actorId} · ${selected.at}` : undefined}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-[13px]">
            <StatusChip tone={selected.outcome === "success" ? "ok" : "down"} label={`${selected.outcome} · ${selected.stepUpLevel}`} />
            <dl className="space-y-2.5 rounded-xl border p-3.5" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              <div><dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Target</dt><dd className="font-mono text-[12px]">{selected.target.type}:{selected.target.id}</dd></div>
              <div><dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Reason</dt><dd>{selected.reason}</dd></div>
              <div><dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Request ID</dt><dd className="font-mono text-[11px]">{selected.requestId}</dd></div>
              <div><dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>prevHash</dt><dd className="break-all font-mono text-[11px]">{selected.prevHash}</dd></div>
              <div><dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>hash</dt><dd className="break-all font-mono text-[11px]">{selected.hash}</dd></div>
            </dl>
            <div>
              <div className="mb-1 text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>Changes (non-PII)</div>
              <pre className="overflow-x-auto rounded-xl border p-3 font-mono text-[11px]" style={{ borderColor: "var(--adm-line)" }}>
                {JSON.stringify(selected.changes, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

// ────────────────────────── 11. ADMINS, SESSIONS & 4-EYES APPROVAL ──────────────────────────

const ALL_ADMIN_ROLES: AdminRole[] = [
  "super_admin",
  "ops_admin",
  "teacher_reviewer",
  "content_moderator",
  "support",
  "auditor",
];

export function AdminsSection({
  me,
  locale,
  getToken,
  mutate,
  openMutation,
  openIntent,
  onError,
  onToast,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [tab, setTab] = useState<"principals" | "sessions" | "approve">("principals");
  const [principals, setPrincipals] = useState<PagedResponse<AdminPrincipalRow> | null>(null);
  const [sessions, setSessions] = useState<PagedResponse<AdminConsoleSessionRow> | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [grantUserId, setGrantUserId] = useState("");
  const [grantRole, setGrantRole] = useState<AdminRole>("support");

  const [lookupIntentId, setLookupIntentId] = useState("");
  const [lookedIntent, setLookedIntent] = useState<AdminActionIntent | null>(null);
  const intentRequest = useAdminRequestScope();
  const [intentLoading, setIntentLoading] = useState(false);

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      if (tab === "principals") {
        { const result = await adminReads.admins(getToken, { page, limit: 20 }, request.signal); if (!request.current()) return; setPrincipals(result); }
      } else if (tab === "sessions" && hasPerm("admin.admins.manage")) {
        { const result = await adminReads.sessions(getToken, { activeOnly: true, page, limit: 20 }, request.signal); if (!request.current()) return; setSessions(result); }
      }
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load admins.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, hasPerm, onError, page, tab]);

  useEffect(() => {
    if (tab !== "approve") void load();

    return () => listRequest.cancel();
  }, [load, tab]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="adm-segmented">
          <button type="button" className="adm-segmented-item" aria-pressed={tab === "principals"} onClick={() => { setPage(1); setTab("principals"); }}>
            {locale === "vi" ? "Quản trị viên" : "Principals"}
          </button>
          {hasPerm("admin.admins.manage") && (
            <>
              <button type="button" className="adm-segmented-item" aria-pressed={tab === "sessions"} onClick={() => { setPage(1); setTab("sessions"); }}>
                {locale === "vi" ? "Phiên console" : "Sessions"}
              </button>
              <button type="button" className="adm-segmented-item" aria-pressed={tab === "approve"} onClick={() => setTab("approve")}>
                {locale === "vi" ? "Duyệt 4 mắt (L3)" : "4-Eyes Approve"}
              </button>
            </>
          )}
        </div>
      </div>

      {tab === "principals" && (
        <>
          {hasPerm("admin.admins.manage") && (
            <div className="adm-card flex flex-wrap items-end gap-2.5 p-4">
              <label className="min-w-[200px] flex-1 space-y-1">
                <span className="text-[12px]" style={{ color: "var(--adm-muted)" }}>Clerk User ID</span>
                <input type="text" className="adm-input" value={grantUserId} onChange={e => setGrantUserId(e.target.value)} placeholder="user_..." />
              </label>
              <label className="w-44 space-y-1">
                <span className="text-[12px]" style={{ color: "var(--adm-muted)" }}>Admin Role</span>
                <select className="adm-input" value={grantRole} onChange={e => setGrantRole(e.target.value as AdminRole)}>
                  {ALL_ADMIN_ROLES.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="adm-btn-primary"
                disabled={!grantUserId.trim() || grantUserId.trim() === me.adminId}
                onClick={() =>
                  openIntent({
                    action: "grant_admin_role",
                    title: locale === "vi" ? "Cấp vai trò quản trị (4 mắt · L3)" : "Grant admin role (4-eyes · L3)",
                    payload: { targetUserId: grantUserId.trim(), role: grantRole },
                    summaryPairs: [
                      { label: "Target", value: grantUserId.trim() },
                      { label: "Role", value: grantRole },
                      { label: "Approval", value: "2nd admin required" },
                    ],
                    onComplete: () => {
                      setGrantUserId("");
                      void load();
                    },
                  })
                }
              >
                <UserPlus size={14} /> {locale === "vi" ? "Cấp quyền (L3)" : "Grant role (L3)"}
              </button>
            </div>
          )}

          <div className="adm-card overflow-hidden">
            {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
              <SkeletonRows rows={4} cols={4} />
            ) : !principals || principals.data.length === 0 ? (
              <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>—</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Admin ID</th>
                      <th>Roles</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {principals.data.map(row => (
                      <tr key={row.adminId}>
                        <td>
                          <AdminIdentityCell name={row.displayName} id={row.adminId} locale={locale} />
                          <div className="text-[11px]" style={{ color: "var(--adm-muted)" }}>rev {row.revision} · by {row.grantedBy}</div>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {row.roles.map(r => (
                              <StatusChip key={r} tone={r === "super_admin" ? "warn" : "accent"} label={r} />
                            ))}
                          </div>
                        </td>
                        <td><StatusChip tone={row.status === "active" ? "ok" : "down"} label={row.status} /></td>
                        <td className="text-right">
                          {hasPerm("admin.admins.manage") && row.status === "active" && row.adminId !== me.adminId ? (
                            <button
                              type="button"
                              className="adm-btn-ghost"
                              style={{ color: "var(--adm-down)" }}
                              onClick={() =>
                                openIntent({
                                  action: "revoke_admin",
                                  title: locale === "vi" ? "Thu hồi toàn bộ quyền admin (L3)" : "Revoke admin principal (L3)",
                                  payload: { targetUserId: row.adminId, expectedRevision: row.revision },
                                  summaryPairs: [
                                    { label: "Target", value: row.adminId },
                                    { label: "Roles", value: row.roles.join(", ") },
                                    { label: "Revision", value: String(row.revision) },
                                  ],
                                  onComplete: () => void load(),
                                })
                              }
                            >
                              {locale === "vi" ? "Thu hồi (L3)" : "Revoke (L3)"}
                            </button>
                          ) : (
                            <span style={{ color: "var(--adm-muted)" }}>{row.adminId === me.adminId ? "You" : "—"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {principals && <PaginationBar busy={loading} page={principals.meta.page} totalPages={principals.meta.totalPages} total={principals.meta.total} onPage={setPage} locale={locale} />}
          </div>
        </>
      )}

      {tab === "sessions" && (
        <div className="adm-card overflow-hidden">
          {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
            <SkeletonRows rows={4} cols={4} />
          ) : !sessions || sessions.data.length === 0 ? (
            <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>—</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Session ID</th>
                    <th>Admin</th>
                    <th className="text-right">Last seen</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.data.map(row => (
                    <tr key={row.sid}>
                      <td className="adm-tnum font-mono text-[12px]">{row.sid}</td>
                      <td><AdminIdentityCell name={row.displayName} id={row.adminId} locale={locale} /></td>
                      <td className="adm-tnum text-right" style={{ color: "var(--adm-muted)" }}>{formatShortDateTime(row.lastSeenAt, locale)}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="adm-btn-ghost"
                          style={{ color: "var(--adm-down)" }}
                          onClick={() =>
                            openMutation({
                              title: locale === "vi" ? "Thu hồi phiên console" : "Revoke console session",
                              actionLabel: locale === "vi" ? "Thu hồi (L2)" : "Revoke (L2)",
                              tone: "danger",
                              stepUpLabel: "L2",
                              summaryPairs: [{ label: "SID", value: row.sid }],
                              onSubmit: async (reason, operationKey) => {
                                await mutate(`/admin/sessions/${encodeURIComponent(row.sid)}/revoke`, "POST", { reason, operationKey });
                                onToast(locale === "vi" ? "Đã thu hồi phiên." : "Session revoked.");
                                await load();
                              },
                            })
                          }
                        >
                          {locale === "vi" ? "Thu hồi" : "Revoke"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {sessions && <PaginationBar busy={loading} page={sessions.meta.page} totalPages={sessions.meta.totalPages} total={sessions.meta.total} onPage={setPage} locale={locale} />}
        </div>
      )}

      {tab === "approve" && (
        <div className="adm-card p-5 space-y-4">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async e => {
              e.preventDefault();
              if (!lookupIntentId.trim()) return;
              const request = intentRequest.start();
              setLookedIntent(null);
              setIntentLoading(true);
              try {
                const result = await adminReads.intent(getToken, lookupIntentId.trim(), request.signal);
                if (!request.current()) return;
                setLookedIntent(result);
                onError("");
              } catch (cause) {
                if (!request.current()) return;
                setLookedIntent(null);
                onError((cause as AdminApiError)?.message || "Intent not found.");
              } finally {
                if (request.current()) setIntentLoading(false);
              }
            }}
          >
            <input
              type="text"
              className="adm-input max-w-sm font-mono"
              value={lookupIntentId}
              onChange={e => { intentRequest.cancel(); setIntentLoading(false); setLookedIntent(null); setLookupIntentId(e.target.value); }}
              placeholder="24-char Intent ID…"
            />
            <button type="submit" className="adm-btn-primary" disabled={intentLoading || !lookupIntentId.trim()}>
              {intentLoading ? (locale === "vi" ? "Đang tra cứu…" : "Loading…") : locale === "vi" ? "Tra cứu Intent" : "Lookup Intent"}
            </button>
          </form>

          {lookedIntent && (
            <div className="space-y-3 rounded-xl border p-4 text-[13px]" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{lookedIntent.action}</span>
                <StatusChip tone={lookedIntent.status === "approved" ? "ok" : lookedIntent.status === "pending" ? "warn" : "muted"} label={lookedIntent.status} />
              </div>
              <div className="text-[12px]" style={{ color: "var(--adm-muted)" }}>
                Actor: <code>{lookedIntent.actorId}</code> · Reason: {lookedIntent.reason}
              </div>
              <pre className="rounded-lg border p-2.5 font-mono text-[11px]" style={{ borderColor: "var(--adm-line)", background: "var(--adm-card)" }}>
                {JSON.stringify(lookedIntent.payload, null, 2)}
              </pre>
              {lookedIntent.status === "pending" && lookedIntent.actorId !== me.adminId && (
                <button
                  type="button"
                  className="adm-btn-primary"
                  onClick={() =>
                    openMutation({
                      title: locale === "vi" ? "Phê duyệt 4 mắt (L3)" : "Two-person approval (L3)",
                      actionLabel: locale === "vi" ? "Phê duyệt (L3)" : "Approve (L3)",
                      stepUpLabel: "L3",
                      summaryPairs: [
                        { label: "Intent", value: lookedIntent.id },
                        { label: "Action", value: lookedIntent.action },
                        { label: "Actor", value: lookedIntent.actorId },
                      ],
                      onSubmit: async (reason, operationKey) => {
                        const updated = await mutate<AdminActionIntent>(
                          `/admin/action-intents/${encodeURIComponent(lookedIntent.id)}/approve`,
                          "POST",
                          { reason, operationKey },
                        );
                        setLookedIntent(updated);
                        onToast(locale === "vi" ? "Đã phê duyệt Action Intent." : "Intent approved.");
                      },
                    })
                  }
                >
                  <CheckCircle2 size={14} /> {locale === "vi" ? "Phê duyệt cấp quyền (L3)" : "Approve grant (L3)"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ────────────────────────── 12. SYSTEM SETTINGS (L3) ──────────────────────────

export function SettingsSection({
  locale,
  getToken,
  openIntent,
  onError,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [settings, setSettings] = useState<AdminSystemSettings | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [flags, setFlags] = useState<{ key: string; value: boolean }[]>([]);
  const [newFlagKey, setNewFlagKey] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      const s = await adminReads.systemSettings(getToken, request.signal);
      if (!request.current()) return;
      setSettings(s);
      setMaintenanceMode(s.maintenanceMode);
      setMaintenanceMessage(s.maintenanceMessage);
      setFlags(Object.entries(s.featureFlags ?? {}).map(([key, value]) => ({ key, value: Boolean(value) })));
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load system settings.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [getToken, onError]);

  useEffect(() => {
    void load();

    return () => listRequest.cancel();
  }, [load]);

  if (loadError) return <div className="adm-card"><AdminLoadError locale={locale} onRetry={() => void load()} /></div>;

  if (loading && !settings) {
    return (
      <div className="adm-card p-6">
        <SkeletonRows rows={4} cols={2} />
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-4">
      <section className="adm-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings size={16} style={{ color: "var(--adm-muted)" }} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold">{locale === "vi" ? "Cấu hình hệ thống" : "System configuration"}</h2>
          </div>
          <span className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>
            rev {settings?.revision ?? 0}
          </span>
        </div>

        <label className="flex items-center justify-between rounded-xl border px-4 py-3" style={{ borderColor: "var(--adm-line)" }}>
          <div>
            <div className="font-medium">{locale === "vi" ? "Chế độ bảo trì" : "Maintenance mode"}</div>
            <div className="text-[12px]" style={{ color: "var(--adm-muted)" }}>maintenanceMode</div>
          </div>
          <input type="checkbox" checked={maintenanceMode} onChange={e => setMaintenanceMode(e.target.checked)} />
        </label>

        <label className="block space-y-1.5">
          <span className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Thông báo bảo trì" : "Maintenance message"}
          </span>
          <textarea
            className="adm-textarea"
            rows={2}
            maxLength={500}
            value={maintenanceMessage}
            onChange={e => setMaintenanceMessage(e.target.value)}
          />
        </label>

        <div className="space-y-2 border-t pt-4" style={{ borderColor: "var(--adm-line)" }}>
          <div className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>Feature Flags</div>
          {flags.map((f, idx) => (
            <div key={f.key} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: "var(--adm-line)" }}>
              <code className="text-[12px]">{f.key}</code>
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={f.value}
                  onChange={e =>
                    setFlags(prev => prev.map((item, i) => (i === idx ? { ...item, value: e.target.checked } : item)))
                  }
                />
                <button
                  type="button"
                  className="adm-btn-ghost"
                  style={{ height: 28, padding: "0 8px" }}
                  onClick={() => setFlags(prev => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <input
              type="text"
              className="adm-input font-mono"
              value={newFlagKey}
              onChange={e => setNewFlagKey(e.target.value)}
              placeholder="new_flag_key"
            />
            <button
              type="button"
              className="adm-btn-ghost"
              disabled={!/^[a-zA-Z0-9_.-]{1,64}$/.test(newFlagKey.trim())}
              onClick={() => {
                const k = newFlagKey.trim();
                if (!flags.some(f => f.key === k)) setFlags(prev => [...prev, { key: k, value: false }]);
                setNewFlagKey("");
              }}
            >
              <Plus size={14} /> Add
            </button>
          </div>
        </div>

        <div className="flex justify-end border-t pt-4" style={{ borderColor: "var(--adm-line)" }}>
          <button
            type="button"
            className="adm-btn-primary"
            onClick={() => {
              const flagMap: Record<string, boolean> = {};
              for (const f of flags) flagMap[f.key] = f.value;
              openIntent({
                action: "update_system_settings",
                title: locale === "vi" ? "Cập nhật cấu hình hệ thống (L3)" : "Update system settings (L3)",
                payload: {
                  expectedRevision: settings?.revision ?? 0,
                  maintenanceMode,
                  maintenanceMessage: maintenanceMessage.trim(),
                  featureFlags: flagMap,
                },
                summaryPairs: [
                  { label: "Maintenance", value: String(maintenanceMode) },
                  { label: "Flags", value: String(flags.length) },
                  { label: "Revision", value: String(settings?.revision ?? 0) },
                ],
                onComplete: () => void load(),
              });
            }}
          >
            {locale === "vi" ? "Lưu cấu hình (L3 Intent)" : "Save settings (L3 Intent)"}
          </button>
        </div>
      </section>
    </div>
  );
}

// ────────────────────────── 12. PAYMENTS & SEPAY RECONCILIATION ──────────────────────────

export function PaymentsSection({
  locale,
  getToken,
  mutate,
  openMutation,
  onError,
  onToast,
  hasPerm,
}: OpsSectionProps) {
  const listRequest = useAdminRequestScope();
  const [loadError, setLoadError] = useState(false);

  const [tab, setTab] = useState<"orders" | "reconciliation">("orders");
  const [overview, setOverview] = useState<AdminPaymentsOverview | null>(null);
  const [orders, setOrders] = useState<PagedResponse<AdminPaymentOrderRow> | null>(null);
  const [txList, setTxList] = useState<PagedResponse<AdminPaymentTransactionRow> | null>(null);
  const [query, setQuery] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [txStatus, setTxStatus] = useState("REQUIRES_ACTION");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [selectedOrder, setSelectedOrder] = useState<AdminPaymentOrderRow | null>(null);
  const [selectedTx, setSelectedTx] = useState<AdminPaymentTransactionRow | null>(null);
  const [targetOrderIdInput, setTargetOrderIdInput] = useState("");

  const load = useCallback(async () => {
    const request = listRequest.start();
    setLoadError(false);
    setLoading(true);
    try {
      const fromIso = fromDate ? `${fromDate}T00:00:00.000Z` : undefined;
      const toIso = toDate ? `${toDate}T23:59:59.999Z` : undefined;
      const [ov, listRes] = await Promise.all([
        adminReads.paymentsOverview(getToken),
        tab === "orders"
          ? adminReads.paymentOrders(getToken, {
              query: query.trim() || undefined,
              status: orderStatus || undefined,
              planId: planFilter || undefined,
              from: fromIso,
              to: toIso,
              page,
              limit: 20,
            }, request.signal)
          : adminReads.paymentTransactions(getToken, {
              query: query.trim() || undefined,
              processingStatus: txStatus || undefined,
              from: fromIso,
              to: toIso,
              page,
              limit: 20,
            }, request.signal),
      ]);
      if (!request.current()) return;
      setOverview(ov);
      if (tab === "orders") setOrders(listRes as PagedResponse<AdminPaymentOrderRow>);
      else setTxList(listRes as PagedResponse<AdminPaymentTransactionRow>);
      onError("");
    } catch (cause) {
      if (!request.current()) return;
      setLoadError(true);
      onError((cause as AdminApiError)?.message || "Could not load payment records.");
    } finally {
      if (request.current()) { setLoading(false); }
    }
  }, [fromDate, getToken, onError, orderStatus, page, planFilter, query, tab, toDate, txStatus]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 150);
    return () => { clearTimeout(t); listRequest.cancel(); };
  }, [load]);

  const vnd = (val: number) => `${intFmt(val)} ₫`;

  const orderTone = (st: string) =>
    st === "PAID" ? ("ok" as const) : st === "PENDING" ? ("accent" as const) : st === "NEEDS_REVIEW" ? ("warn" as const) : ("muted" as const);

  const txTone = (st: string) =>
    st === "PROCESSED" || st === "RECONCILED"
      ? ("ok" as const)
      : st === "NEEDS_REVIEW" || st === "UNMATCHED"
        ? ("warn" as const)
        : ("muted" as const);

  return (
    <div className="space-y-4">
      <KpiStrip
        loading={loading && !overview}
        items={[
          {
            id: "revenue",
            label: locale === "vi" ? "Doanh thu đã xác nhận" : "Confirmed revenue",
            value: overview ? vnd(overview.confirmedRevenueVnd) : null,
            exactTip: overview
              ? `Confirmed orders: ${intFmt(overview.confirmedPaymentsCount)} · Incoming bank total: ${vnd(overview.totalIncomingBankAmountVnd)}`
              : "—",
            baseline: overview ? `${intFmt(overview.confirmedPaymentsCount)} orders` : undefined,
            tone: "ok",
            icon: <CreditCard size={15} strokeWidth={1.5} />,
          },
          {
            id: "bankIn",
            label: locale === "vi" ? "Tổng tiền ngân hàng nhận" : "Bank incoming total",
            value: overview ? vnd(overview.totalIncomingBankAmountVnd) : null,
            exactTip: overview
              ? `All incoming bank webhooks (${overview.activeEnvironment}) · Excludes free trials & pending orders`
              : "—",
            baseline: overview ? `Env: ${overview.activeEnvironment}` : undefined,
            icon: <ReceiptText size={15} strokeWidth={1.5} />,
          },
          {
            id: "activeSubs",
            label: locale === "vi" ? "Gói trả phí hoạt động" : "Active paid plans",
            value: overview?.activePaidSubscriptions ?? null,
            exactTip: overview
              ? `${intFmt(overview.activePaidSubscriptions)} paid · ${intFmt(overview.trialSubscriptions)} trial accounts (0 ₫ revenue)`
              : "—",
            baseline: overview ? `${intFmt(overview.trialSubscriptions)} trial` : undefined,
            icon: <CheckCircle2 size={15} strokeWidth={1.5} />,
          },
          {
            id: "pending",
            label: locale === "vi" ? "Đơn đang chờ" : "Pending orders",
            value: overview?.pendingOrders ?? null,
            exactTip: overview ? `${intFmt(overview.pendingOrders)} active VietQR checkouts` : "—",
            baseline: overview?.gatewayReady ? "SePay Ready" : "SePay Disabled",
            baselineDot: overview?.gatewayReady ? "ok" : "warn",
            icon: <Clock size={15} strokeWidth={1.5} />,
          },
          {
            id: "reconcile",
            label: locale === "vi" ? "Cần đối soát" : "Needs reconciliation",
            value: overview?.reconciliationRequiredCount ?? null,
            exactTip: overview
              ? `${intFmt(overview.unmatchedTransactions)} unmatched · ${intFmt(overview.needsReviewOrders)} review orders`
              : "—",
            baseline: overview ? `${intFmt(overview.unmatchedTransactions)} unmatched` : undefined,
            tone: overview && overview.reconciliationRequiredCount > 0 ? "warn" : "default",
            icon: <AlertTriangle size={15} strokeWidth={1.5} />,
          },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="adm-segmented">
          <button
            type="button"
            className="adm-segmented-item"
            aria-pressed={tab === "orders"}
            onClick={() => {
              setPage(1);
              setTab("orders");
            }}
          >
            {locale === "vi" ? "Đơn hàng (Orders)" : "Payment Orders"}
          </button>
          <button
            type="button"
            className="adm-segmented-item"
            aria-pressed={tab === "reconciliation"}
            onClick={() => {
              setPage(1);
              setTab("reconciliation");
            }}
          >
            {locale === "vi" ? "Giao dịch & Đối soát" : "Bank Tx & Reconciliation"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RangeCalendarPopover
            from={fromDate}
            to={toDate}
            locale={locale}
            onApply={(f, t) => {
              setPage(1);
              setFromDate(f);
              setToDate(t);
            }}
          />
          <button type="button" className="adm-pill" onClick={() => void load()}>
            <RefreshCw size={13} aria-hidden="true" />
            <span>{locale === "vi" ? "Làm mới" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Filters Row */}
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
            placeholder={
              tab === "orders"
                ? locale === "vi"
                  ? "Mã KZ..., Order ID, Clerk ID…"
                  : "Payment code, Order ID, User ID…"
                : locale === "vi"
                  ? "SePay Tx ID, mã tham chiếu, mã KZ…"
                  : "Provider Tx ID, ref code, KZ code…"
            }
          />
        </div>

        {tab === "orders" ? (
          <>
            <div className="adm-segmented">
              {[
                { v: "", l: locale === "vi" ? "Mọi TT" : "All" },
                { v: "PAID", l: "PAID" },
                { v: "PENDING", l: "PENDING" },
                { v: "NEEDS_REVIEW", l: "REVIEW" },
                { v: "EXPIRED", l: "EXPIRED" },
              ].map(opt => (
                <button
                  key={opt.v || "all"}
                  type="button"
                  className="adm-segmented-item"
                  aria-pressed={orderStatus === opt.v}
                  onClick={() => {
                    setPage(1);
                    setOrderStatus(opt.v);
                  }}
                >
                  {opt.l}
                </button>
              ))}
            </div>
            <div className="adm-segmented">
              {[
                { v: "", l: locale === "vi" ? "Mọi gói" : "All plans" },
                { v: "student_plus", l: "Student Plus" },
                { v: "teacher_pro", l: "Teacher Pro" },
              ].map(opt => (
                <button
                  key={opt.v || "all"}
                  type="button"
                  className="adm-segmented-item"
                  aria-pressed={planFilter === opt.v}
                  onClick={() => {
                    setPage(1);
                    setPlanFilter(opt.v);
                  }}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="adm-segmented">
            {[
              { v: "REQUIRES_ACTION", l: locale === "vi" ? "Cần đối soát" : "Needs action" },
              { v: "", l: locale === "vi" ? "Tất cả" : "All" },
              { v: "UNMATCHED", l: "UNMATCHED" },
              { v: "NEEDS_REVIEW", l: "NEEDS_REVIEW" },
              { v: "PROCESSED", l: "PROCESSED" },
              { v: "RECONCILED", l: "RECONCILED" },
            ].map(opt => (
              <button
                key={opt.v || "all"}
                type="button"
                className="adm-segmented-item"
                aria-pressed={txStatus === opt.v}
                onClick={() => {
                  setPage(1);
                  setTxStatus(opt.v);
                }}
              >
                {opt.l}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Data Table */}
      <div className="adm-card overflow-hidden">
        {loadError ? (<AdminLoadError locale={locale} onRetry={() => void load()} />) : loading ? (
          <SkeletonRows rows={6} cols={6} />
        ) : tab === "orders" ? (
          !orders || orders.data.length === 0 ? (
            <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
              {locale === "vi" ? "Không có đơn thanh toán phù hợp." : "No payment orders match the filter."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>User</th>
                    <th>Plan</th>
                    <th className="text-right">Expected</th>
                    <th>Status</th>
                    <th className="hidden md:table-cell text-right">Created</th>
                    <th className="hidden lg:table-cell text-right">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data.map(row => (
                    <tr
                      key={row.id}
                      data-selected={selectedOrder?.id === row.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedOrder(row)}
                    >
                      <td className="adm-tnum font-mono font-semibold text-[12px]"><button type="button" className="hover:underline" onClick={event => { event.stopPropagation(); setSelectedOrder(row); }}>{row.paymentCode}</button></td>
                      <td>
                        <AdminIdentityCell name={row.userDisplayName} id={row.userId} locale={locale} />
                      </td>
                      <td>
                        <div>{row.planName}</div>
                        <div className="text-[11px]" style={{ color: "var(--adm-muted)" }}>
                          {row.billingInterval} {row.welcomeOfferApplied ? "· Welcome" : ""}
                        </div>
                      </td>
                      <td className="adm-tnum text-right font-semibold">{vnd(row.finalAmountVnd)}</td>
                      <td>
                        <StatusChip tone={orderTone(row.status)} label={row.status} tip={row.reviewReason || undefined} />
                      </td>
                      <td className="hidden md:table-cell adm-tnum text-right text-[12px]" style={{ color: "var(--adm-muted)" }}>
                        {formatShortDateTime(row.createdAt, locale)}
                      </td>
                      <td className="hidden lg:table-cell adm-tnum text-right text-[12px]" style={{ color: "var(--adm-muted)" }}>
                        {row.paidAt ? formatShortDateTime(row.paidAt, locale) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !txList || txList.data.length === 0 ? (
          <div className="p-8 text-center text-[13px]" style={{ color: "var(--adm-muted)" }}>
            {locale === "vi" ? "Không có giao dịch ngân hàng cần xử lý." : "No bank transactions found."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>SePay Tx</th>
                  <th>Gateway</th>
                  <th>Code</th>
                  <th className="text-right">Amount</th>
                  <th>Status</th>
                  <th>Reason</th>
                  <th className="hidden md:table-cell text-right">Time</th>
                </tr>
              </thead>
              <tbody>
                {txList.data.map(tx => (
                  <tr
                    key={tx.id}
                    data-selected={selectedTx?.id === tx.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedTx(tx);
                      setTargetOrderIdInput(tx.paymentOrderId ?? "");
                    }}
                  >
                    <td className="adm-tnum font-mono text-[12px]">#{tx.providerTransactionId}</td>
                    <td>
                      <div>{tx.gateway}</div>
                      <div className="adm-tnum font-mono text-[11px]" style={{ color: "var(--adm-muted)" }}>
                        {tx.accountNumberMasked}
                      </div>
                    </td>
                    <td className="adm-tnum font-mono text-[12px]">{tx.extractedPaymentCode ?? "—"}</td>
                    <td className="adm-tnum text-right font-semibold">{vnd(tx.amountVnd)}</td>
                    <td>
                      <StatusChip tone={txTone(tx.processingStatus)} label={tx.processingStatus} />
                    </td>
                    <td className="max-w-[180px] truncate text-[12px]" style={{ color: "var(--adm-ink-2)" }}>
                      {tx.reconciliationReason ?? "—"}
                    </td>
                    <td className="hidden md:table-cell adm-tnum text-right text-[12px]" style={{ color: "var(--adm-muted)" }}>
                      {formatShortDateTime(tx.transactionTimestamp, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "orders" && orders && (
          <PaginationBar busy={loading} page={orders.meta.page} totalPages={orders.meta.totalPages} total={orders.meta.total} onPage={setPage} locale={locale} />
        )}
        {tab === "reconciliation" && txList && (
          <PaginationBar busy={loading} page={txList.meta.page} totalPages={txList.meta.totalPages} total={txList.meta.total} onPage={setPage} locale={locale} />
        )}
      </div>

      {/* Order Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedOrder)}
        title={selectedOrder ? `${selectedOrder.paymentCode}` : ""}
        subtitle={selectedOrder ? `Order ${selectedOrder.id}` : undefined}
        onClose={() => setSelectedOrder(null)}
      >
        {selectedOrder && (
          <div className="space-y-4 text-[13px]">
            <dl className="grid grid-cols-2 gap-2.5 rounded-xl border p-3.5" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Status</dt>
                <dd className="mt-0.5"><StatusChip tone={orderTone(selectedOrder.status)} label={selectedOrder.status} /></dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Final Amount</dt>
                <dd className="adm-tnum mt-0.5 font-semibold">{vnd(selectedOrder.finalAmountVnd)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Plan &amp; Cycle</dt>
                <dd className="mt-0.5 font-medium">{selectedOrder.planName} · {selectedOrder.billingInterval}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Environment</dt>
                <dd className="mt-0.5 font-mono text-[12px]">{selectedOrder.provider} ({selectedOrder.environment})</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Order ID (for reconciliation)</dt>
                <dd className="adm-tnum mt-0.5 font-mono text-[12px] break-all">{selectedOrder.id}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>User</dt>
                <dd className="adm-tnum mt-0.5 font-mono text-[12px]">{selectedOrder.userId} ({selectedOrder.userRole})</dd>
              </div>
              {selectedOrder.providerTransactionId && (
                <div className="col-span-2">
                  <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>SePay Transaction ID</dt>
                  <dd className="adm-tnum mt-0.5 font-mono text-[12px]">#{selectedOrder.providerTransactionId}</dd>
                </div>
              )}
              {selectedOrder.reviewReason && (
                <div className="col-span-2">
                  <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Review Note</dt>
                  <dd className="mt-0.5 text-[12px]" style={{ color: "var(--adm-warn)" }}>{selectedOrder.reviewReason}</dd>
                </div>
              )}
            </dl>
            <p className="text-[12px]" style={{ color: "var(--adm-muted)" }}>
              {locale === "vi"
                ? "Lưu ý: Không hỗ trợ đánh dấu Đã thanh toán thủ công khi không có giao dịch ngân hàng thực. Để cấp quyền miễn phí không tính doanh thu, hãy dùng mục AI Tutor → Điều chỉnh sổ cái hạn mức."
                : "Note: Arbitrary Mark-as-Paid without a real bank transaction is disabled. For non-revenue complimentary grants, use AI Tutor → Entitlement ledger adjustment."}
            </p>
          </div>
        )}
      </SlideOverDrawer>

      {/* Bank Transaction & Manual Reconciliation Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedTx)}
        title={selectedTx ? `SePay #${selectedTx.providerTransactionId}` : ""}
        subtitle={selectedTx ? `${selectedTx.gateway} · ${vnd(selectedTx.amountVnd)}` : undefined}
        onClose={() => setSelectedTx(null)}
      >
        {selectedTx && (
          <div className="space-y-4 text-[13px]">
            <dl className="grid grid-cols-2 gap-2.5 rounded-xl border p-3.5" style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Status</dt>
                <dd className="mt-0.5"><StatusChip tone={txTone(selectedTx.processingStatus)} label={selectedTx.processingStatus} /></dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Amount</dt>
                <dd className="adm-tnum mt-0.5 font-semibold">{vnd(selectedTx.amountVnd)}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Reference Code</dt>
                <dd className="adm-tnum mt-0.5 font-mono text-[12px]">{selectedTx.referenceCode ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Extracted Code</dt>
                <dd className="adm-tnum mt-0.5 font-mono text-[12px]">{selectedTx.extractedPaymentCode ?? "—"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Content Snippet</dt>
                <dd className="mt-0.5 font-mono text-[12px] break-words">{selectedTx.contentSnippet || "—"}</dd>
              </div>
              {selectedTx.reconciliationReason && (
                <div className="col-span-2">
                  <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Reconciliation Reason</dt>
                  <dd className="mt-0.5 font-medium" style={{ color: "var(--adm-warn)" }}>{selectedTx.reconciliationReason}</dd>
                </div>
              )}
              {selectedTx.reconciledBy && (
                <div className="col-span-2">
                  <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>Reconciled By</dt>
                  <dd className="mt-0.5 text-[12px]">
                    {selectedTx.reconciledBy} · {formatShortDateTime(selectedTx.reconciledAt, locale)}
                    {selectedTx.reconcileNote ? ` — "${selectedTx.reconcileNote}"` : ""}
                  </dd>
                </div>
              )}
            </dl>

            {hasPerm("admin.ops.manage") && ["UNMATCHED", "NEEDS_REVIEW"].includes(selectedTx.processingStatus) && (
              <div className="space-y-3 rounded-xl border p-4" style={{ borderColor: "var(--adm-line)" }}>
                <div className="font-medium">
                  {locale === "vi" ? "Đối soát giao dịch thực (L2 Audit)" : "Reconcile real bank transaction (L2 Audit)"}
                </div>
                <label className="block space-y-1">
                  <span className="text-[12px]" style={{ color: "var(--adm-muted)" }}>
                    {locale === "vi" ? "Order ID đối chiếu (24 ký tự hex)" : "Target Order ID (24-char hex)"}
                  </span>
                  <input
                    type="text"
                    className="adm-input font-mono text-[12px]"
                    value={targetOrderIdInput}
                    onChange={e => setTargetOrderIdInput(e.target.value)}
                    placeholder="676..."
                  />
                </label>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    className="adm-btn-primary"
                    disabled={!/^[a-fA-F0-9]{24}$/.test(targetOrderIdInput.trim())}
                    onClick={() => {
                      const oid = targetOrderIdInput.trim();
                      openMutation({
                        title: locale === "vi" ? "Đối chiếu & Kích hoạt gói (L2)" : "Match order & Activate plan (L2)",
                        actionLabel: locale === "vi" ? "Đối chiếu & Kích hoạt" : "Approve & Activate",
                        stepUpLabel: "L2",
                        summaryPairs: [
                          { label: "SePay Tx", value: `#${selectedTx.providerTransactionId}` },
                          { label: "Bank Amount", value: vnd(selectedTx.amountVnd) },
                          { label: "Order ID", value: oid },
                        ],
                        onSubmit: async (reason, operationKey) => {
                          await mutate(`/admin/payments/transactions/${encodeURIComponent(selectedTx.id)}/reconcile`, "POST", {
                            action: "approve_and_activate",
                            paymentOrderId: oid,
                            reason,
                            operationKey,
                          });
                          onToast(locale === "vi" ? "Đã đối soát giao dịch và kích hoạt gói." : "Transaction reconciled and plan activated.");
                          setSelectedTx(null);
                          await load();
                        },
                      });
                    }}
                  >
                    {locale === "vi" ? "Khớp đơn & Kích hoạt" : "Match & Activate"}
                  </button>

                  <button
                    type="button"
                    className="adm-btn-ghost"
                    onClick={() => {
                      openMutation({
                        title: locale === "vi" ? "Đóng đối soát (Không cấp gói · L2)" : "Mark resolved without activation (L2)",
                        actionLabel: locale === "vi" ? "Đánh dấu đã xử lý" : "Mark resolved",
                        stepUpLabel: "L2",
                        summaryPairs: [
                          { label: "SePay Tx", value: `#${selectedTx.providerTransactionId}` },
                          { label: "Amount", value: vnd(selectedTx.amountVnd) },
                          { label: "Outcome", value: "No activation" },
                        ],
                        onSubmit: async (reason, operationKey) => {
                          await mutate(`/admin/payments/transactions/${encodeURIComponent(selectedTx.id)}/reconcile`, "POST", {
                            action: "mark_resolved",
                            reason,
                            operationKey,
                          });
                          onToast(locale === "vi" ? "Đã đóng bản ghi đối soát." : "Marked transaction resolved.");
                          setSelectedTx(null);
                          await load();
                        },
                      });
                    }}
                  >
                    {locale === "vi" ? "Đóng (Không kích hoạt)" : "Resolve (No plan)"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

export const _opsIcons = { Download };
