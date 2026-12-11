"use client";

import { useEffect, useState } from "react";
import { formatCredit } from "../../ui/remaining-energy";
import { adminGetData, type TokenGetter } from "../admin-api";
import { formatShortDateTime, intFmt } from "../admin-metrics";
import type { AdminCreditKind, AdminCreditOverview, AdminCreditTransaction, AdminPdfUsage, AdminTutorUsage } from "../admin-types";
import { PaginationBar, SkeletonRows } from "./admin-primitives";

type MonitorRow = AdminCreditTransaction | AdminPdfUsage | AdminTutorUsage;
const pdfKinds = ["GRANT", "RESERVE", "COMMIT", "RELEASE", "ADJUST"] as const;

function costVnd(value: number | null | undefined, locale: string) {
  return value == null ? "—" : value.toLocaleString(locale, { style: "currency", currency: "VND" });
}

export function CreditMonitor({ getToken, locale }: { getToken: TokenGetter; locale: "vi" | "en" }) {
  const t = (vi: string, en: string) => locale === "vi" ? vi : en;
  const [tab, setTab] = useState<"overview" | "ledger" | "jobs" | "tutor-usage">("overview");
  const [overview, setOverview] = useState<AdminCreditOverview>();
  const [data, setData] = useState<{ items: MonitorRow[]; total: number }>();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [owner, setOwner] = useState("");
  const [kind, setKind] = useState<AdminCreditKind | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [jobFilters, setJobFilters] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const limit = 20;
  const invalidRange = !!from && !!to && from > to;

  useEffect(() => {
    if (tab === "overview" || invalidRange) return;
    const controller = new AbortController();
    setError(false);
    setData(undefined);
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (owner.trim()) query.set("ownerId", owner.trim());
    if (kind && tab === "ledger") query.set("kind", kind);
    if (tab === "jobs") for (const [key, value] of Object.entries(jobFilters)) if (value) query.set(key, value);
    if (from) query.set("from", new Date(`${from}T00:00:00+07:00`).toISOString());
    if (to) query.set("to", new Date(`${to}T23:59:59.999+07:00`).toISOString());
    const timer = setTimeout(() => {
      void adminGetData<{ items: MonitorRow[]; total: number }>(getToken, `/admin/ai/hybrid/${tab}?${query}`, controller.signal)
        .then(value => { if (!controller.signal.aborted) setData(value); })
        .catch(() => { if (!controller.signal.aborted) setError(true); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [from, getToken, invalidRange, jobFilters, kind, owner, page, retry, tab, to]);

  useEffect(() => {
    if (tab !== "overview") return;
    const controller = new AbortController();
    setError(false);
    void adminGetData<AdminCreditOverview>(getToken, "/admin/ai/hybrid/overview", controller.signal)
      .then(value => { if (!controller.signal.aborted) setOverview(value); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [getToken, retry, tab]);

  const tabs = [["overview", t("Tổng quan", "Overview")], ["ledger", t("Sổ Credit PDF", "PDF credit ledger")],
    ["jobs", t("Tác vụ PDF", "PDF jobs")], ["tutor-usage", t("AI Tutor Local", "Local AI Tutor")]] as const;
  const kinds = { GRANT: t("Cấp", "Grant"), RESERVE: t("Tạm giữ", "Reserve"), COMMIT: t("Đã dùng", "Commit"), RELEASE: t("Giải phóng", "Release"), ADJUST: t("Điều chỉnh", "Adjustment") };
  const filters = [
    { field: "provider", title: "Provider", options: [["gemini", "Gemini"], ["qwen", "Qwen"], ["paddleocr", "PaddleOCR"]] },
    { field: "plan", title: t("Gói", "Plan"), options: [["free", "Free"], ["teacher_pro", "Teacher Pro"], ["student_plus", "Student Plus"]] },
    { field: "feature", title: t("Tính năng", "Feature"), options: [["lesson_pdf", t("Soạn bài PDF", "PDF lesson")], ["challenge_pdf", t("Thử thách PDF", "PDF challenge")],
      ["pdf_regenerate", t("Soạn lại bài", "Regenerate review")], ["pdf_edit_question", t("Soạn lại câu", "Revise question")]] },
    { field: "cacheStatus", title: "Cache", options: [["miss", t("Chưa có", "Miss")], ["partial", t("Một phần", "Partial")], ["knowledge", t("Kiến thức", "Knowledge")], ["result", t("Kết quả", "Result")]] },
    { field: "state", title: t("Trạng thái", "Status"), options: [["reserved", t("Tạm giữ", "Reserved")], ["completed", t("Hoàn tất", "Completed")], ["released", t("Giải phóng", "Released")]] },
  ];
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="adm-segmented flex-wrap">{tabs.map(([id, label]) => <button key={id} type="button" className="adm-segmented-item" aria-pressed={tab === id} onClick={() => { if (id !== tab) { setData(undefined); setTab(id); setPage(1); } }}>{label}</button>)}</div>
      <button type="button" className="adm-btn-secondary" onClick={() => setRetry(value => value + 1)}>{t("Làm mới dữ liệu", "Refresh data")}</button>
    </div>
    {tab !== "overview" && <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <label className="space-y-1 text-xs">{t("Tìm theo mã tài khoản", "Search by account ID")}<input type="search" maxLength={200} className="adm-input" value={owner} onChange={event => { setPage(1); setOwner(event.target.value); }} /></label>
      {tab === "ledger" && <label className="space-y-1 text-xs">{t("Giao dịch", "Transaction")}<select className="adm-input" value={kind} onChange={event => { setPage(1); setKind(event.target.value as AdminCreditKind | ""); }}>
        <option value="">{t("Tất cả", "All")}</option>{pdfKinds.map(value => <option key={value} value={value}>{kinds[value]}</option>)}</select></label>}
      <label className="space-y-1 text-xs">{t("Từ ngày", "From date")}<input type="date" className="adm-input" max={to || undefined} value={from} onChange={event => { setPage(1); setFrom(event.target.value); }} /></label>
      <label className="space-y-1 text-xs">{t("Đến ngày", "To date")}<input type="date" className="adm-input" min={from || undefined} value={to} onChange={event => { setPage(1); setTo(event.target.value); }} /></label>
      {tab === "jobs" && filters.map(({ field, title, options }) => <label key={field} className="min-w-0 space-y-1 text-xs">{title}
        <select className="adm-input" value={jobFilters[field] ?? ""} onChange={event => { setPage(1); setJobFilters(current => ({ ...current, [field]: event.target.value })); }}>
          <option value="">{t("Tất cả", "All")}</option>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>)}
    </div>}
    {tab !== "overview" && invalidRange ? <p role="alert">{t("Chọn ngày kết thúc từ ngày bắt đầu trở đi.", "Choose an end date on or after the start date.")}</p>
    : error ? <p role="alert">{t("Không tải được dữ liệu Credit. Hãy làm mới để thử lại.", "Could not load credit data. Refresh to retry.")}</p>
    : tab === "overview" ? (overview ? <CreditOverview overview={overview} locale={locale} /> : <SkeletonRows rows={4} cols={3} />)
    : !data ? <SkeletonRows rows={4} cols={3} />
    : !data.items.length ? <p className="adm-card p-4" role="status">{t("Không có giao dịch hoặc tác vụ phù hợp.", "No matching transactions or jobs.")}</p>
    : <div className="adm-card">
      <ul className="divide-y divide-line">{data.items.map(row => {
        const ledger = "kind" in row;
        const tutor = "userId" in row;
        const at = ledger ? row.at : tutor ? row.startedAt : row.createdAt;
        return <li key={row._id} className="px-4 py-2 text-sm">
          <details>
            <summary className="cursor-pointer break-all py-1"><strong>{ledger ? kinds[row.kind] : row.state}</strong> · {tutor ? row.userId : row.ownerId} · {formatShortDateTime(at, locale)}
              {ledger ? ` · ${formatCredit(row.amount, locale, true)}` : ""}</summary>
            {ledger ? <div className="space-y-1 break-all py-2 text-xs"><p>{t("Mã giao dịch", "Transaction ID")} {row._id}</p>
              <p>{t("Số dư sau giao dịch", "Balance after transaction")} {formatCredit(row.balance, locale, true)}{row.before != null && ` · ${t("Trước", "Before")} ${formatCredit(row.before, locale, true)}`}</p>
              <p>{t("Tài khoản Credit", "Credit account")} {row.accountId}</p>
              {row.jobId && <p>{t("Tác vụ", "Job")} {row.jobId}</p>}
              {row.actorId && <p>{t("Người thực hiện", "Actor")} {row.actorId} · {row.reason}</p>}</div>
            : tutor ? <div className="space-y-1 py-2 text-xs"><p>{t("Lượt đã tính", "Charged turns")} {row.creditCharged == null ? "—" : Number(row.creditCharged)} · {t("Thử lại", "Retries")} {row.retryCount}</p>
              <p>{t("Qwen Local", "Local Qwen")} · {t("Lần gọi", "Attempts")} {row.localUsage?.attempts ?? "—"} · {t("Token vào/ra", "Input/output tokens")} {row.localUsage?.measured ? `${intFmt(row.localUsage.inputTokens)} / ${intFmt(row.localUsage.outputTokens)}` : "—"}</p></div>
            : <PdfJobDetail job={row} locale={locale} />}
          </details>
        </li>;
      })}</ul>
      <PaginationBar page={page} totalPages={Math.ceil(data.total / limit)} total={data.total} onPage={setPage} locale={locale} />
    </div>}
  </section>;
}

function PdfJobDetail({ job, locale }: { job: AdminPdfUsage; locale: "vi" | "en" }) {
  const t = (vi: string, en: string) => locale === "vi" ? vi : en;
  const credit = (value: number) => formatCredit(value, locale, true);
  const tokens = (value?: number) => value == null ? "—" : intFmt(value);
  const price = job.pricing;
  return <div className="space-y-2 py-2 text-xs">
    <p className="break-all">{t("Tác vụ", "Job")} {job._id}{job.requestId && ` · Request ${job.requestId}`}</p>
    <p>{job.plan ?? "—"} · {job.feature ?? "—"} · {job.period} · {job.pricingVersion}</p>
    <p>{t("Tạm giữ / quyết toán / giải phóng", "Reserved / settled / released")} {credit(job.reserved)} / {credit(job.committed)} / {credit(job.released)}</p>
    {price && <p>Cache {price.cacheStatus} · {t("Ước tính", "Estimate")} {credit(price.estimate)} ·
      {" "}{t("Dịch vụ / xử lý / tạo bài", "Service / processing / generation")} {credit(price.service)} / {credit(price.processing)} / {credit(price.generation)}
      {" · "}{t("Tiết kiệm", "Savings")} {credit(price.savings)}</p>}
    <p>{job.metrics?.route ?? "—"} · {t("Lần thử lại", "Retries")} {job.metrics?.retries ?? "—"} · OCR {job.usage.ocrPages}
      {job.metrics?.fallbackReason && ` · ${job.metrics.fallbackReason}`}{job.failureCode && ` · ${job.failureCode}`}</p>
    {job.metrics?.requested != null && <p>{t("Mục đạt kiểm định / yêu cầu", "Validated / requested items")} {job.metrics.verified ?? "—"} / {job.metrics.requested}
      {" · "}{t("Trang nguồn", "Source pages")} {job.metrics.route === "result_cache" ? "—" : job.metrics.sourcePages ?? "—"}</p>}
    {job.metrics?.calls?.length ? <div className="overflow-x-auto"><table className="adm-table">
      <thead><tr><th>Provider / model</th><th>{t("Công đoạn", "Stage")}</th><th>HTTP</th><th>{t("Kết quả", "Result")}</th>
        <th>{t("Token vào / ra / suy luận / cache", "Input / output / thinking / cached tokens")}</th><th>ms</th></tr></thead>
      <tbody>{job.metrics.calls.map((call, index) => <tr key={index}><td>{call.provider} · {call.model}</td><td>{call.stage}</td><td>{call.method}</td>
        <td>{call.httpStatus && `${call.httpStatus} · `}{call.result}</td><td>{tokens(call.inputTokens)} / {tokens(call.outputTokens)} / {tokens(call.thinkingTokens)} / {tokens(call.cachedTokens)}
          {" · "}{call.usageSource === "actual" ? t("Đo từ provider", "Provider reported") : t("Chưa có dữ liệu", "Unavailable")}</td><td>{call.latencyMs}</td></tr>)}</tbody>
    </table></div> : <p>{t("Chưa có bản ghi theo lần gọi provider.", "No per-call provider records.")}</p>}
    {!!job.metrics?.callsOmitted && <p>{t("Số lần gọi ngoài giới hạn bản ghi", "Calls outside the telemetry limit")} {job.metrics.callsOmitted}</p>}
    <p>{t("Chi phí ước tính", "Estimated operating costs")} · {t("Hạ tầng", "Infrastructure")} {costVnd(job.operatingCost?.infrastructureEstimateVnd, locale)}
      {" · "}{t("Suy luận local (nằm trong hạ tầng)", "Local inference (included in infrastructure)")} {costVnd(job.operatingCost?.localInferenceEstimateVnd, locale)}
      {" · "}{t("API ngoài", "External API")} {costVnd(job.operatingCost?.externalEstimateVnd, locale)}</p>
  </div>;
}

function CreditOverview({ overview, locale }: { overview: AdminCreditOverview; locale: "vi" | "en" }) {
  const t = (vi: string, en: string) => locale === "vi" ? vi : en;
  const pdf = (value: number) => formatCredit(value, locale, true);
  const statuses = { available: t("Khả dụng", "Available"), frozen: t("Đóng băng", "Frozen"), inactive: t("Ngoài gói hiện tại", "Outside current plan"), expired: t("Hết kỳ", "Expired") };
  const pdfUsed = (key: keyof Omit<AdminCreditOverview["states"][number], "_id">) => overview.states.reduce((total, state) => total + state[key], 0);
  const tutorUsed = (key: keyof Omit<AdminCreditOverview["tutorUsage"][number], "_id">) => overview.tutorUsage.reduce((total, state) => total + state[key], 0);
  const percent = (part: number, whole: number) => whole ? (part / whole).toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 }) : "—";
  const cost = overview.costEstimate;
  return <div className="space-y-4">
    <section className="adm-card space-y-2 p-4">
      <h3 className="font-semibold">{t("Hạn mức từ danh mục gói", "Plan catalog allowances")}</h3>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        {[{ plan: "Free", turns: overview.tutorPlanCatalog.trial, pdfPlan: overview.limits.free, monthly: false },
          { plan: "Student Plus", turns: overview.tutorPlanCatalog.student_plus.limit, pdfPlan: undefined, monthly: true },
          { plan: "Teacher Pro", turns: overview.tutorPlanCatalog.teacher_pro.limit, pdfPlan: overview.limits.teacher_pro, monthly: true }].map(row => <div key={row.plan}>
          <dt className="font-medium">{row.plan}</dt><dd>AI Tutor · {row.turns} {row.monthly ? t("lượt/tháng", "turns/month") : t("lượt dùng thử", "trial turns")}</dd>
          {row.pdfPlan && <dd>PDF · {row.pdfPlan.monthlyAllowance == null ? t("chưa cấu hình", "not configured") : `${pdf(row.pdfPlan.monthlyAllowance)} ${t("Credit/tháng", "credits/month")}`} · {row.pdfPlan.maxFiles} PDF / {row.pdfPlan.maxPages} {t("trang", "pages")}</dd>}
        </div>)}
      </dl>
    </section>
    <section className="adm-card space-y-2 p-4">
      <h3 className="font-semibold">{t("Sổ Credit PDF theo chu kỳ", "PDF credits by cycle")}</h3>
      <p className="text-sm" role="status">{t(`Đối soát ${overview.reconciliation.accounts} tài khoản, ${overview.reconciliation.mismatches} chênh lệch.`, `Reconciled ${overview.reconciliation.accounts} accounts, ${overview.reconciliation.mismatches} mismatches.`)} · {t("Đã giải phóng", "Released")} {pdf(pdfUsed("released"))}</p>
      {overview.credits.length ? <div className="overflow-x-auto"><table className="adm-table"><thead><tr>{[t("Kỳ", "Cycle"), t("Gói", "Plan"), t("Trạng thái", "Status"), t("Cấp", "Granted"), t("Dùng", "Used"), t("Giữ", "Reserved"), t("Điều chỉnh", "Adjusted"), t("Số dư", "Balance")].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{overview.credits.map(row => <tr key={Object.values(row._id).join(":")}><td>{row._id.period}</td><td>{row._id.plan === "teacher_pro" ? "Teacher Pro" : "Teacher Free"}</td><td>{statuses[row._id.status]}</td><td>{pdf(row.granted)}</td><td>{pdf(row.used)}</td><td>{pdf(row.reserved)}</td><td>{pdf(row.adjusted)}</td><td>{pdf(row.balance)}</td></tr>)}</tbody></table></div>
        : <p className="text-sm">{t("Chưa có Credit PDF được cấp vào sổ.", "No PDF credits have been recorded in the ledger yet.")}</p>}
    </section>
    <section className="adm-card space-y-2 p-4">
      <h3 className="font-semibold">{t("Hạn mức AI Tutor hiện tại", "Current AI Tutor balance")} · {overview.tutorCredits.period} UTC</h3>
      {overview.tutorCredits.plans.length ? <div className="overflow-x-auto"><table className="adm-table"><thead><tr>{[t("Gói", "Plan"), t("Tài khoản", "Accounts"), t("Cấp cơ bản", "Base grant"), t("Dùng cơ bản", "Base use"), t("Khả dụng", "Available"), t("Giữ", "Reserved"), t("Đóng băng", "Frozen"), t("Bonus còn lại", "Bonus remaining")].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{overview.tutorCredits.plans.map(row => <tr key={row.plan}><td>{({ free: "Free", student_plus: "Student Plus", teacher_pro: "Teacher Pro" } as Record<string, string>)[row.plan] ?? row.plan}</td><td>{intFmt(row.accounts)}</td><td>{intFmt(row.granted)}</td><td>{intFmt(row.used)}</td><td>{intFmt(row.available)}</td><td>{intFmt(row.reserved)}</td><td>{intFmt(row.frozen)}</td><td>{intFmt(row.bonus)}</td></tr>)}</tbody></table></div>
        : <p className="text-sm">{t("Chưa có tài khoản có hạn mức AI Tutor.", "No accounts with AI Tutor allowances yet.")}</p>}
      <p className="text-xs">{t("Hạn mức trả phí theo tháng UTC, lượt Free tính theo đợt dùng thử. Chưa đủ dữ liệu lượt đã hết hạn từ các kỳ cũ.", "Paid turns follow the UTC month and Free turns are a one-time trial. Expired turns from prior cycles are unavailable.")}</p>
    </section>
    <section className="adm-card space-y-2 p-4 text-sm">
      <h3 className="font-semibold">{t("Tài nguyên AI đã ghi nhận", "Recorded AI usage")}</h3>
      <p>{t("Credit soạn bài đã dùng", "Lesson credits consumed")} {pdf(pdfUsed("committed"))} · {t("Tạm giữ", "Reserved")} {pdf(pdfUsed("reserved"))}
        {" · "}{t("Tác vụ đã giải phóng", "Released jobs")} {intFmt(overview.states.find(row => row._id === "released")?.jobs ?? 0)}</p>
      {overview.tracked && <p>Cache {percent(overview.tracked.cacheHits, overview.tracked.completed)} · {t("Tiết kiệm", "Savings")} {pdf(overview.tracked.savings)} ·
        {" "}Fallback {percent(overview.tracked.fallbacks, overview.tracked.geminiRouted)}</p>}
      {overview.providerUsage?.map(row => <p key={row._id}>{row._id} · {t("Có dữ liệu token / lần gọi", "Calls with usage / attempts")} {row.withUsage} / {row.requests} ·
        {" "}{t("Token vào / ra / suy luận / cache", "Input / output / thinking / cached tokens")} {
          [[row.inputTokens, row.inputTokensReported], [row.outputTokens, row.outputTokensReported], [row.thinkingTokens, row.thinkingTokensReported],
            [row.cachedTokens, row.cachedTokensReported]].map(([value, present]) => present ? intFmt(value) : "—").join(" / ")}</p>)}
      <p>AI Tutor Local · {t("Lượt tính Credit đã ghi nhận", "Recorded charged turns")} {tutorUsed("charged")} / {tutorUsed("knownCharges")} {t("bản ghi có kết quả tính", "records with a charge outcome")} · {t("Lần gọi có token", "Calls with token counts")} {tutorUsed("measured")} / {tutorUsed("attempts")} · {t("Token vào/ra", "Input/output tokens")} {tutorUsed("measured") ? `${intFmt(tutorUsed("inputTokens"))} / ${intFmt(tutorUsed("outputTokens"))}` : "—"}</p>
      <p>{t("AI Tutor lỗi/hủy", "Failed/cancelled AI Tutor")} · {t("Lần gọi Local", "Local attempts")} {tutorUsed("internalAttempts")}</p>
      {cost && <p>{t("Chi phí ước tính", "Estimated operating costs")} · {t("Hạ tầng", "Infrastructure")} {costVnd(cost.infrastructureEstimated ? cost.infrastructureEstimateVnd : null, locale)}
        {" "}({cost.infrastructureEstimated}/{cost.operations}) · {t("API ngoài", "External API")} {costVnd(cost.externalEstimated ? cost.externalEstimateVnd : null, locale)}
        {" "}({cost.externalEstimated}/{cost.operations})</p>}
      {overview.providerCost == null && <p>{t("Chi phí thực thu của provider chưa có dữ liệu hóa đơn. Usage Tutor chỉ gồm bản ghi còn lưu.", "Actual provider billing is unavailable. Tutor usage covers retained records only.")}</p>}
    </section>
  </div>;
}
