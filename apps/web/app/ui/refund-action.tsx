"use client";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { requestApiData, type ApiError } from "../api-response";
import { getRefundEligibility, refundReasons, refundStatus, type RefundEligibility } from "../refunds-api";
import { useUi } from "../ui-provider";
import { Modal } from "./modal";
import "./refund.css";

export function RefundAction({ orderId, onStatus }: { orderId: string; onStatus?: (status: string) => void }) {
  const { getToken, userId } = useAuth();
  const { locale, t, refreshCredits } = useUi();
  const [data, setData] = useState<RefundEligibility | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(refundReasons[0][0]);
  const [description, setDescription] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const operation = useRef({ payload: "", key: "" });
  const statusCallback = useRef(onStatus); statusCallback.current = onStatus;
  useEffect(() => { setData(null); setOpen(false); setError(""); operation.current = { payload: "", key: "" }; }, [orderId, userId]);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void getRefundEligibility(getToken, orderId, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])).then(result => {
      if (!controller.signal.aborted) { setData(result); statusCallback.current?.(result.refunds[0]?.status ?? ""); }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [getToken, userId, orderId, version]);
  useEffect(() => {
    const refresh = () => setVersion(v => v + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const payment = data?.payment;
  const latest = data?.refunds[0];
  const date = (value: string) => new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
  const money = (value: number) => new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", { style: "currency", currency: "VND" }).format(value);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (locked.current || !consent || !data?.eligible || (reason === "OTHER" && !description.trim())) return;
    locked.current = true; setBusy(true); setError("");
    const payload = JSON.stringify({ reason, description: description.trim(), consent });
    if (operation.current.payload !== payload) operation.current = { payload, key: crypto.randomUUID() };
    try {
      await requestApiData(getToken, `/billing/orders/${encodeURIComponent(orderId)}/refunds`, { method: "POST",
        body: JSON.stringify({ ...JSON.parse(payload), operationKey: operation.current.key }) });
      setOpen(false); setData(null); setVersion(v => v + 1); refreshCredits();
    } catch (cause) {
      const code = (cause as ApiError).code;
      setError(code === "REFUND_ALREADY_EXISTS" ? t("Giao dịch đã có yêu cầu. Đóng hộp thoại và tải lại trạng thái.", "A request already exists. Close this dialog and refresh.")
        : t("Chưa xác nhận gửi thành công. Bạn có thể thử lại an toàn.", "Submission is unconfirmed. You can safely retry."));
    } finally { locked.current = false; setBusy(false); }
  }
  return <div className="refund-entry">
    {failed ? <button type="button" className="refund-link" onClick={() => setVersion(v => v + 1)}>{t("Tải lại thông tin hoàn tiền", "Retry refund information")}</button>
      : !data ? <span className="text-xs text-ink-muted" role="status">{t("Đang kiểm tra hoàn tiền…", "Checking refund status…")}</span> : <>
        {latest && <span className="refund-state" data-status={latest.status} role="status">{refundStatus(latest.status, locale)}</span>}
        {latest?.status === "REJECTED" && <p className="text-xs text-ink-muted">{latest.adminNote}</p>}
        {data.paidCreditFrozen && <p className="refund-notice">{t("Credit trả phí liên quan đến yêu cầu hoàn tiền đang được tạm khóa trong thời gian xét duyệt.", "Paid credits related to this refund are temporarily held during review.")}</p>}
        {data.eligible && <button type="button" className="plans-action checkout-btn-secondary" onClick={() => { setOpen(true); setError(""); setConsent(false); }}>{t("Yêu cầu hoàn tiền", "Request refund")}</button>}
        {!data.eligible && data.reason === "REFUND_LINEAGE_UNAVAILABLE" && <span className="text-xs text-ink-muted">{t("Cần hỗ trợ đối soát quyền lợi giao dịch này.", "This payment needs entitlement reconciliation support.")}</span>}
      </>}
    <Modal open={open} onOpenChange={value => { if (!busy) { setOpen(value); if (!value) setVersion(v => v + 1); } }} title={t("Yêu cầu hoàn tiền", "Request a refund")}
      subtitle={t("Hoàn toàn bộ số tiền của giao dịch đã chọn. Admin sẽ xét duyệt yêu cầu.", "Request the full amount for this payment. An admin will review it.")}
      closeLabel={t("Đóng", "Close")} closeOnly={busy}>
      {payment && <form className="refund-form" onSubmit={submit}>
        <dl className="refund-facts">
          {[[t("Mã giao dịch", "Payment code"), payment.paymentCode], [t("Gói thành viên", "Membership"), payment.planName],
            [t("Chu kỳ", "Interval"), payment.billingInterval === "YEARLY" ? t("Theo năm", "Yearly") : t("Theo tháng", "Monthly")],
            [t("Ngày thanh toán", "Paid at"), date(payment.paidAt)], [t("Số tiền yêu cầu", "Refund amount"), money(payment.amountVnd)],
            [t("Loại giao dịch", "Type"), payment.type === "RENEWAL" ? t("Gia hạn", "Renewal") : t("Mua mới", "Purchase")],
            [t("Thời hạn thuộc giao dịch", "Entitlement period"), `${date(payment.start)} → ${date(payment.end)}`]].map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <label>{t("Lý do hoàn tiền", "Reason")}<select value={reason} onChange={e => setReason(e.target.value)} disabled={busy}>
          {refundReasons.map(r => <option key={r[0]} value={r[0]}>{r[locale === "vi" ? 1 : 2]}</option>)}
        </select></label>
        <label>{t("Giải thích bổ sung", "Additional details")}{reason === "OTHER" ? " *" : ""}
          <textarea value={description} onChange={e => setDescription(e.target.value)} required={reason === "OTHER"} maxLength={2000} rows={3} disabled={busy} />
        </label>
        <p className="refund-notice">{t("Credit trả phí thuộc thời hạn này sẽ tạm khóa khi yêu cầu được tiếp nhận. Nếu là kỳ gia hạn chưa bắt đầu, credit của kỳ hiện tại vẫn được giữ nguyên. Yêu cầu được duyệt sẽ chờ xác nhận chuyển tiền.", "Paid credits in this period will be held after submission. A future renewal does not freeze the current period. Approved requests await a verified bank transfer.")}</p>
        <label className="refund-consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} disabled={busy} required />
          <span>{t("Tôi đồng ý gửi yêu cầu và tạm giữ quyền lợi liên quan trong thời gian xét duyệt.", "I agree to submit this request and hold its related entitlements during review.")}</span></label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" className="plans-action checkout-btn-primary" disabled={busy || !consent || (reason === "OTHER" && !description.trim())}>
          {busy ? t("Đang gửi…", "Submitting…") : t("Xác nhận gửi yêu cầu", "Confirm refund request")}
        </button>
      </form>}
    </Modal>
  </div>;
}
