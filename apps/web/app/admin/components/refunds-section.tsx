"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { adminGetData, adminGetPaged, type AdminApiError } from "../admin-api";
import { refundReasons, refundStatus, type RefundDetail, type RefundRow, type RefundSnapshot, type RefundStatus } from "../../refunds-api";
import type { PagedResponse } from "../admin-types";
import type { SectionSharedProps } from "./sections-core";
import { AdminIdentityCell, KpiStrip, PaginationBar, SkeletonRows, SlideOverDrawer } from "./admin-primitives";

const statuses: RefundStatus[] = ["PENDING", "APPROVED", "REJECTED", "REFUNDED"];
interface Overview { total: number; refundedAmountVnd: number; statuses: { _id: RefundStatus; count: number }[] }
export function RefundsSection({ locale, getToken, mutate, openMutation, onError, onToast, hasPerm }: SectionSharedProps) {
  const t = (vi: string, en: string) => locale === "vi" ? vi : en;
  const params = useSearchParams();
  const [rows, setRows] = useState<PagedResponse<RefundRow> | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [detail, setDetail] = useState<RefundDetail | null>(null);
  const [selected, setSelected] = useState(params.get("refundId") ?? "");
  const [detailFailed, setDetailFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("desc");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [outgoing, setOutgoing] = useState("");
  const [verified, setVerified] = useState(false);
  const money = (n: number) => new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", { style: "currency", currency: "VND" }).format(n);
  const date = (s?: string | null) => s ? new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(s)) : t("Không còn kỳ trả phí", "No paid period");
  const number = (n: number | null | undefined) => n == null ? t("Không đủ dữ liệu", "Insufficient data") : n.toLocaleString(locale === "vi" ? "vi-VN" : "en-US");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setFailed(false);
    const query = new URLSearchParams({ page: String(page), limit: "20", sort, ...(search.trim() ? { search: search.trim() } : {}), ...(status ? { status } : {}) });
    const timer = setTimeout(() => {
      void Promise.all([adminGetPaged<RefundRow>(getToken, `/admin/payments/refunds?${query}`, controller.signal),
        adminGetData<Overview>(getToken, "/admin/payments/refunds/overview", controller.signal)]).then(([list, stats]) => {
          if (!controller.signal.aborted) { setRows(list); setOverview(stats); }
        }).catch(() => { if (!controller.signal.aborted) setFailed(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, search ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [getToken, page, search, status, sort, version]);
  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    const controller = new AbortController();
    setDetail(null); setDetailFailed(false); setOutgoing(""); setVerified(false);
    void adminGetData<RefundDetail>(getToken, `/admin/payments/refunds/${selected}`, controller.signal).then(d => {
      if (!controller.signal.aborted) setDetail(d);
    }).catch(() => { if (!controller.signal.aborted) setDetailFailed(true); });
    return () => controller.abort();
  }, [getToken, selected, version]);
  function review(action: "APPROVE" | "REJECT" | "SETTLE") {
    if (!detail || (action === "SETTLE" && (!verified || !/^[a-f0-9]{24}$/.test(outgoing.trim())))) return;
    const current = detail;
    const label = action === "APPROVE" ? t("Duyệt hoàn tiền", "Approve refund") : action === "REJECT" ? t("Từ chối yêu cầu", "Reject request") : t("Xác nhận đã hoàn tiền", "Confirm settlement");
    openMutation({ title: label, actionLabel: label, stepUpLabel: "L2", tone: action === "REJECT" ? "danger" : "primary",
      summaryPairs: [{ label: t("Giao dịch", "Payment"), value: current.live.payment.paymentCode },
        { label: t("Toàn bộ số tiền", "Full amount"), value: money(current.amountVnd) },
        { label: t("Phạm vi quyền lợi", "Entitlement period"), value: `${date(current.live.payment.start)} → ${date(current.live.payment.end)}` },
        { label: t("Hết hạn dự kiến sau hoàn", "Projected expiry after refund"), value: date(current.live.subscription.projectedEnd) }],
      onSubmit: async (reason, operationKey) => {
        try {
          await mutate(`/admin/payments/refunds/${current.id}/review`, "POST", { action, reason, operationKey,
            expectedRevision: current.revision, reviewToken: current.live.reviewToken,
            ...(action === "SETTLE" ? { settlementTransactionId: outgoing.trim(), settlementVerified: verified } : {}) });
          setVersion(v => v + 1); onToast(t("Đã cập nhật yêu cầu hoàn tiền.", "Refund updated."));
        } catch (cause) {
          const error = cause as AdminApiError;
          if (["REFUND_USAGE_CHANGED", "REFUND_CONCURRENT_CHANGE"].includes(error.code)) {
            setVersion(v => v + 1);
            throw { ...error, message: t("Dữ liệu đã thay đổi. Đóng xác nhận, xem lại báo cáo mới rồi quyết định.", "Data changed. Close confirmation, review the updated report, then decide.") };
          }
          if (error.code === "REFUND_SETTLEMENT_UNVERIFIED") throw { ...error, message: t("Giao dịch tiền ra chưa khớp số tiền, tài khoản, môi trường hoặc thời điểm duyệt.", "The outgoing transaction does not match amount, account, environment or approval time.") };
          if (error.code === "REFUND_AI_IN_FLIGHT") throw { ...error, message: t("Còn tác vụ AI đang xử lý. Làm mới báo cáo sau khi tác vụ kết thúc.", "AI work is in flight. Refresh after it finishes.") };
          throw cause;
        }
      } });
  }
  function report(snapshot: RefundSnapshot, title: string) {
    const c = snapshot.credit;
    return <section className="space-y-3 border-t pt-4" style={{ borderColor: "var(--adm-line)" }}>
      <h3 className="font-semibold">{title}</h3>
      <p className="text-xs">{date(snapshot.timestamp)} · {t("Chu kỳ credit tài khoản", "Account credit cycle")} {c.cycle} (UTC)</p>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm">
        {[[t("Hạn mức trả phí", "Paid limit"), c.limit], [t("Đã dùng trong chu kỳ", "Used this cycle"), c.paidUsed],
          [t("Chưa dùng", "Unused paid"), c.paidRemaining], [t("Đang xử lý", "Reserved"), c.pending],
          [t("PDF đang xử lý", "Pending PDF jobs"), c.pendingPdf ?? null],
          [t("Đang đóng băng", "Frozen paid"), c.frozen], [t("Khả dụng tài khoản", "Account available"), c.available],
          ["Bonus credits", c.bonus], [t("Trial đã dùng / được cấp", "Trial used / granted"), `${number(c.trialUsed)} / ${number(c.trialGranted)}`],
          [t("Credit của giao dịch", "Payment credit usage"), c.transactionPaidUsed], [t("Credit kỳ trước", "Historical paid usage"), c.historicalPaidUsed]].map(([label, value]) =>
            <div key={String(label)}><dt style={{ color: "var(--adm-muted)" }}>{label}</dt><dd className="mt-1 font-semibold">{typeof value === "string" ? value : number(value as number | null)}</dd></div>)}
      </dl>
      {c.limit != null && c.limit > 0 && c.paidUsed != null && <div>
        <label className="text-xs">{t("Mức dùng của tài khoản trong chu kỳ", "Account use this cycle")} · {Math.round(c.paidUsed / c.limit * 100)}%</label>
        <progress className="mt-1 w-full accent-orange-700" max={c.limit} value={Math.min(c.limit, c.paidUsed)} aria-label={t("Mức dùng credit tài khoản", "Account credit use")} />
      </div>}
      <p className="text-xs leading-relaxed" style={{ color: "var(--adm-muted)" }}>{snapshot.completeness.message}</p>
    </section>;
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">{t("Quản lý hoàn tiền", "Refund management")}</h2>
      <p className="mt-1 text-sm" style={{ color: "var(--adm-muted)" }}>{t("Xét duyệt theo giao dịch và đối soát tiền ra trước khi thu hồi quyền lợi.", "Review each payment and verify the outgoing transfer before revoking entitlements.")}</p></div>
      <button className="adm-btn-ghost" disabled={loading} onClick={() => setVersion(v => v + 1)}>{t("Làm mới", "Refresh")}</button></div>
    {overview && <KpiStrip items={[
      { label: t("Tổng yêu cầu", "Requests"), value: String(overview.total) },
      ...statuses.map(s => ({ label: refundStatus(s, locale), value: String(overview.statuses.find(r => r._id === s)?.count ?? 0) })),
      { label: t("Đã hoàn thực tế", "Settled amount"), value: money(overview.refundedAmountVnd) },
    ].map((item, index) => ({ ...item, id: `refund-${index}`, exactTip: `${item.label}: ${item.value}`, icon: <ReceiptText size={16} /> }))} />}
    <div className="flex flex-wrap gap-3">
      <input className="adm-input min-w-0 flex-1" aria-label={t("Tìm yêu cầu", "Search requests")} placeholder={t("Mã thanh toán, ID hoàn tiền, đơn hoặc người dùng", "Payment code, refund, order or user ID")} value={search} maxLength={100} onChange={e => { setSearch(e.target.value); setPage(1); }} />
      <select className="adm-input w-auto" aria-label={t("Trạng thái", "Status")} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">{t("Mọi trạng thái", "All statuses")}</option>{statuses.map(s => <option key={s} value={s}>{refundStatus(s, locale)}</option>)}</select>
      <select className="adm-input w-auto" aria-label={t("Thứ tự", "Sort")} value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="desc">{t("Mới nhất", "Newest")}</option><option value="asc">{t("Cũ nhất", "Oldest")}</option></select>
    </div>
    {failed ? <p role="alert">{t("Không tải được yêu cầu. Nhấn Làm mới để thử lại.", "Could not load requests. Select Refresh to retry.")}</p> : loading ? <SkeletonRows rows={5} /> : !rows?.data.length ? <p className="py-12 text-center">{t("Chưa có yêu cầu hoàn tiền phù hợp.", "No matching refund requests.")}</p> : <>
      <div className="overflow-x-auto"><table className="adm-table w-full"><thead><tr>{[t("Yêu cầu / Người dùng", "Request / User"), t("Gói / Giao dịch", "Plan / Payment"), t("Số tiền", "Amount"), t("Ngày gửi", "Requested"), t("Trạng thái", "Status"), t("Người xử lý", "Reviewer"), ""].map((h,i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rows.data.map(r => <tr key={r.id}><td><AdminIdentityCell name={r.userName} id={r.userId || ""} locale={locale} onOpen={() => setSelected(r.id)} /><span className="block text-xs">{r.id}</span></td>
          <td>{r.planId === "teacher_pro" ? "Teacher Pro" : "Student Plus"}<span className="block text-xs">{r.paymentCode || r.orderId} · {r.paymentType === "RENEWAL" ? t("Gia hạn", "Renewal") : t("Mua mới", "Purchase")}</span></td><td className="tabular-nums">{money(r.amountVnd)}</td><td>{date(r.createdAt)}</td><td>{refundStatus(r.status, locale)}</td><td>{r.reviewedBy ?? "—"}</td><td><button className="adm-btn-ghost" onClick={() => setSelected(r.id)}>{t("Chi tiết", "Details")}</button></td></tr>)}</tbody></table></div>
      <PaginationBar page={page} totalPages={rows.meta.totalPages} total={rows.meta.total} onPage={setPage} locale={locale} />
    </>}
    <SlideOverDrawer open={!!selected} title={t("Chi tiết hoàn tiền", "Refund detail")} onClose={() => setSelected("")}>
      {detailFailed ? <p role="alert">{t("Không tải được chi tiết.", "Could not load details.")} <button className="adm-btn-ghost" onClick={() => setVersion(v => v + 1)}>{t("Thử lại", "Retry")}</button></p> : !detail ? <SkeletonRows rows={6} /> : <div className="space-y-5">
        <header><p className="text-xs break-all">{detail.id}</p><h3 className="mt-2 text-lg font-semibold">{money(detail.amountVnd)}</h3><p>{refundStatus(detail.status, locale)}</p></header>
        <dl className="grid gap-2 text-sm">
          {[[t("Người dùng", "User"), `${detail.user?.displayName ?? "—"} · ${detail.userId}`],
            [t("Giao dịch", "Payment"), detail.live.payment.paymentCode], [t("Gói", "Plan"), detail.live.payment.planName],
            [t("Loại / Chu kỳ", "Type / Interval"), `${detail.live.payment.type === "RENEWAL" ? t("Gia hạn", "Renewal") : t("Mua mới", "Purchase")} · ${detail.live.payment.billingInterval === "YEARLY" ? t("Theo năm", "Yearly") : t("Theo tháng", "Monthly")}`],
            [t("Giá niêm yết lúc mua", "Original price"), money(detail.live.payment.originalAmountVnd)],
            [t("Ưu đãi", "Discount"), money(detail.live.payment.discountAmountVnd)], [t("Thanh toán lúc", "Paid at"), date(detail.live.payment.paidAt)],
            [t("Thời hạn của giao dịch", "Payment entitlement"), `${date(detail.live.payment.start)} → ${date(detail.live.payment.end)}`],
            [t("Hết hạn hiện tại", "Current expiry"), date(detail.live.subscription.expiresAt)],
            [t("Dự kiến sau hoàn", "Projected expiry"), date(detail.live.subscription.projectedEnd)],
            [t("Lý do", "Reason"), refundReasons.find(r => r[0] === detail.reason)?.[locale === "vi" ? 1 : 2] ?? detail.reason]].map(([k,v]) => <div key={k}><dt style={{ color: "var(--adm-muted)" }}>{k}</dt><dd className="mt-1 break-words font-medium">{v}</dd></div>)}
        </dl>
        {detail.description && <p className="whitespace-pre-wrap text-sm">{detail.description}</p>}
        <p className="rounded-lg p-3 text-sm" style={{ background: "var(--adm-soft)" }}>{detail.live.credit.paidCreditFrozen ? t("Credit trả phí liên quan đang tạm khóa.", "Related paid credits are frozen.") : t("Không đóng băng credit hiện tại. Kỳ tương lai có hold sẽ không tự kích hoạt.", "Current credits are not frozen. A held future period will not activate.")}</p>
        {detail.changedSinceRequest && <p role="status" className="text-sm">{t("Dữ liệu đã thay đổi từ lúc gửi. Quyết định sẽ dùng báo cáo mới bên dưới.", "Data changed since submission. Your decision uses the live report below.")}</p>}
        {report(detail.live, t("Đối soát hiện tại", "Current reconciliation"))}
        <details><summary className="cursor-pointer text-sm font-semibold">{t("Snapshot khi gửi và thay đổi", "Initial snapshot and changes")}</summary><div className="mt-3 space-y-2 text-sm">
          <p>{t("Đã dùng trong chu kỳ", "Cycle used")}: {number(detail.initialSnapshot.credit.paidUsed)} → {number(detail.live.credit.paidUsed)}</p>
          <p>{t("Đang xử lý", "Reserved")}: {detail.initialSnapshot.credit.pending} → {detail.live.credit.pending}</p>
          <p>{t("Hết hạn", "Expiry")}: {date(detail.initialSnapshot.subscription.expiresAt)} → {date(detail.live.subscription.expiresAt)}</p>
          {report(detail.initialSnapshot, t("Snapshot ban đầu (bất biến)", "Immutable initial snapshot"))}</div></details>
        <section className="space-y-2"><h3 className="font-semibold">{t("Usage và quyền lợi Premium", "Usage and premium entitlements")}</h3>
          <p className="text-xs">{t("Chỉ các request AI còn được lưu trong thời hạn gốc của giao dịch; không xác nhận usage thuộc giao dịch.", "Only retained AI requests in the original period; not payment-attributed usage.")}</p>
          {detail.live.ai.retained.map(r => <p className="text-sm" key={r._id}>{r._id}: {r.count} · {t("Câu trả lời AI", "Generated replies")}: {r.generated}</p>)}
          {!detail.live.ai.retained.length && <p className="text-sm">{t("Không có bản ghi còn lưu; không đồng nghĩa chưa sử dụng.", "No retained records; this does not establish zero usage.")}</p>}
          <p className="text-sm">{t("Lớp hiện tại (toàn tài khoản)", "Current classes (account)")}: {detail.planId === "student_plus" ? t("Không áp dụng", "Not applicable") : number(detail.live.premium.activeClasses)}</p>
          {detail.planId === "teacher_pro" && <dl className="grid grid-cols-2 gap-3 text-sm">
            {[[t("Lượt thành viên đã duyệt", "Approved memberships"), detail.live.premium.studentCount],
              [t("Bài giảng đang lưu", "Stored lessons"), detail.live.premium.lessons],
              [t("Số lớp vượt Free", "Classes above Free"), detail.live.premium.classesAboveFree],
              [t("Lớp vượt số học sinh Free", "Classes above Free student limit"), detail.live.premium.classesOverStudentLimit]].map(([k,v]) => <div key={String(k)}><dt>{k}</dt><dd className="font-semibold">{number(v as number | null)}</dd></div>)}
          </dl>}
          <p className="text-xs">{t("Số lớp, lượt thành viên và bài giảng là số hiện có của tài khoản, không phải mức dùng theo giao dịch. PDF, trang PDF, token và chi phí: không đủ dữ liệu đối soát.", "Classes, memberships and lessons are current account totals, not payment-attributed use. PDFs, pages, tokens and cost: insufficient reconciliation data.")}</p>
        </section>
        <section className="space-y-2"><h3 className="font-semibold">{t("Các kỳ quyền lợi", "Entitlement periods")}</h3>{detail.live.subscription.periods.map((p,i) => <p className="text-xs" key={i}>{p.orderId ?? t("Quyền lợi độc lập", "Independent entitlement")} · {date(p.start)} → {date(p.end)}{p.refundedAt ? " · Refunded" : p.holdId ? " · Hold" : ""}</p>)}</section>
        <section className="space-y-2"><h3 className="font-semibold">{t("Lịch sử xử lý", "Audit timeline")}</h3>{detail.timeline.map((e,i) => <p className="text-xs" key={i}>{date(e.at)} · {refundStatus(e.status, locale)} · {e.actorId}{e.note && <span className="block mt-1">{e.note}</span>}</p>)}</section>
        {hasPerm("admin.ops.manage") && detail.status === "PENDING" && <div className="flex flex-wrap gap-2"><button className="adm-btn-primary" onClick={() => review("APPROVE")}>{t("Duyệt hoàn tiền", "Approve refund")}</button><button className="adm-btn-ghost" onClick={() => review("REJECT")}>{t("Từ chối", "Reject")}</button></div>}
        {hasPerm("admin.ops.manage") && detail.status === "APPROVED" && <section className="space-y-3 border-t pt-4" style={{ borderColor: "var(--adm-line)" }}>
          <h3 className="font-semibold">{t("Xác nhận chuyển tiền", "Verify bank transfer")}</h3>
          <p className="text-sm">{t("Chuyển toàn bộ số tiền qua ngân hàng, đối chiếu người nhận rồi chọn ID bản ghi tiền ra từ mục Thanh toán. Thao tác này chỉ ghi nhận giao dịch đã chuyển.", "Transfer the full amount via your bank, verify the beneficiary, then enter the outgoing record ID from Payments. This records an existing transfer.")}</p>
          <label className="block text-sm">{t("ID giao dịch tiền ra", "Outgoing transaction ID")}<input className="adm-input mt-1" value={outgoing} maxLength={24} onChange={e => setOutgoing(e.target.value)} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} /><span>{t("Tôi đã đối chiếu người nhận, số tiền và chứng từ chuyển khoản cho yêu cầu này.", "I verified the beneficiary, amount and bank evidence for this request.")}</span></label>
          <button className="adm-btn-primary" disabled={!verified || !/^[a-f0-9]{24}$/.test(outgoing.trim()) || detail.live.credit.pending + (detail.live.credit.pendingPdf ?? 0) > 0} onClick={() => review("SETTLE")}>{t("Xác nhận đã hoàn tiền", "Confirm settlement")}</button>
          {detail.live.credit.pending + (detail.live.credit.pendingPdf ?? 0) > 0 && <p className="text-xs">{t("Chờ tác vụ AI đang chạy kết thúc, rồi làm mới báo cáo.", "Wait for in-flight AI work, then refresh.")}</p>}
        </section>}
      </div>}
    </SlideOverDrawer>
  </div>;
}
