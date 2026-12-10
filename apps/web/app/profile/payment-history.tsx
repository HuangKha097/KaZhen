"use client";

import { useAuth } from "@clerk/nextjs";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, ReceiptText, RotateCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchBillingOrders, type PaymentOrder, type PaymentOrdersPage } from "../billing-api";
import { useUi } from "../ui-provider";
import { RefundAction } from "../ui/refund-action";
import "../upgrade-plans/plans.css";

export function PaymentHistory() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [ordersPage, setOrdersPage] = useState<PaymentOrdersPage | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersFailed, setOrdersFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    setOrdersLoading(true);
    setOrdersFailed(false);
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Session required");
        const result = await fetchBillingOrders(token, { page, limit: 10 }, signal);
        if (!controller.signal.aborted) setOrdersPage(result);
      } catch {
        if (!controller.signal.aborted) setOrdersFailed(true);
      } finally {
        if (!controller.signal.aborted) setOrdersLoading(false);
      }
    })();
    return () => controller.abort();
  }, [getToken, userId, page, attempt]);
  const orders = ordersPage?.data ?? [];
  const intlLocale = locale === "vi" ? "vi-VN" : "en-US";
  const money = (amount: number) => new Intl.NumberFormat(intlLocale, { style: "currency", currency: "VND" }).format(amount);
  const dateTimeFormat = new Intl.DateTimeFormat(intlLocale, { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
  const renderOrderStatusBadge = (status: PaymentOrder["status"]) => {
    switch (status) {
      case "PAID":
        return (
          <span className="billing-status-chip" data-tone="ok">
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>{t("Đã thanh toán", "Paid")}</span>
          </span>
        );
      case "PENDING":
        return (
          <span className="billing-status-chip" data-tone="pending">
            <Clock size={13} aria-hidden="true" />
            <span>{t("Chờ chuyển khoản", "Pending")}</span>
          </span>
        );
      case "NEEDS_REVIEW":
        return (
          <span className="billing-status-chip" data-tone="warn">
            <AlertTriangle size={13} aria-hidden="true" />
            <span>{t("Chờ đối soát", "Needs review")}</span>
          </span>
        );
      case "CANCELLED":
        return (
          <span className="billing-status-chip" data-tone="muted">
            <XCircle size={13} aria-hidden="true" />
            <span>{t("Đã hủy", "Cancelled")}</span>
          </span>
        );
      case "EXPIRED":
      default:
        return (
          <span className="billing-status-chip" data-tone="muted">
            <Clock size={13} aria-hidden="true" />
            <span>{t("Hết hạn", "Expired")}</span>
          </span>
        );
    }
  };

  return (
    <section id="payment-history" className="billing-section-card" aria-labelledby="payment-history-heading">
          <div className="billing-section-head">
            <div>
              <h2 id="payment-history-heading">
                <ReceiptText size={20} aria-hidden="true" />
                <span>{t("Lịch sử đơn hàng & Thanh toán", "Payment History")}</span>
              </h2>
              <p className="billing-section-sub">
                {t("Theo dõi trạng thái đơn VietQR và mở lại đơn đang chờ chuyển khoản.", "Track your VietQR orders or resume any pending payment.")}
              </p>
            </div>
            <button
              type="button"
              className="checkout-copy-btn"
              disabled={ordersLoading}
              onClick={() => setAttempt(value => value + 1)}
            >
              <RotateCw size={13} className={ordersLoading ? "animate-spin" : ""} aria-hidden="true" />
              <span>{t("Làm mới", "Refresh")}</span>
            </button>
          </div>

          {ordersFailed ? (
            <div className="billing-history-empty" role="alert">
              {t("Không thể tải lịch sử thanh toán. Vui lòng nhấn Làm mới để thử lại.", "Could not load payment history. Select Refresh to try again.")}
            </div>
          ) : ordersLoading && orders.length === 0 ? (
            <div className="billing-history-empty">{t("Đang tải lịch sử đơn hàng…", "Loading payment history…")}</div>
          ) : orders.length === 0 ? (
            <div className="billing-history-empty">
              {t("Chưa có giao dịch thanh toán nào trên tài khoản của bạn.", "No payment orders recorded on your account yet.")}
            </div>
          ) : (
            <div className="billing-table-wrap">
              <table className="billing-history-table">
                <thead>
                  <tr>
                    <th>{t("Mã thanh toán", "Payment code")}</th>
                    <th>{t("Gói & Chu kỳ", "Plan & Cycle")}</th>
                    <th className="text-right">{t("Số tiền", "Amount")}</th>
                    <th>{t("Ngày tạo", "Created")}</th>
                    <th>{t("Trạng thái", "Status")}</th>
                    <th className="text-right">{t("Chi tiết", "Details")}</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(ord => (
                    <tr key={ord.id}>
                      <td className="font-mono font-bold">{ord.paymentCode}</td>
                      <td>
                        <strong>{ord.planName}</strong>
                        <span className="billing-cycle-sub">
                          {" · "}
                          {ord.billingInterval === "YEARLY" ? t("Theo năm", "Yearly") : t("Theo tháng", "Monthly")}
                        </span>
                      </td>
                      <td className="text-right tabular-nums font-bold">{money(ord.finalAmountVnd)}</td>
                      <td className="tabular-nums text-ink-muted">{dateTimeFormat.format(new Date(ord.createdAt))}</td>
                      <td>{renderOrderStatusBadge(ord.status)}</td>
                      <td className="text-right">
                        {ord.status === "PAID" && <RefundAction orderId={ord.id} />}
                        <Link
                          href={`/upgrade-plans/checkout/${encodeURIComponent(ord.id)}`}
                          className="billing-view-link"
                        >
                          <span>{ord.status === "PENDING" ? t("Tiếp tục", "Continue") : t("Xem đơn", "View")}</span>
                          <ExternalLink size={13} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {ordersPage && ordersPage.meta.totalPages > 1 && (
    <nav className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm" aria-label={t("Trang lịch sử", "History pages")}>
      <button className="secondary" disabled={page <= 1 || ordersLoading} onClick={() => setPage(page - 1)}>{t("Trang trước", "Previous")}</button>
      <span>{page} / {ordersPage.meta.totalPages}</span>
      <button className="secondary" disabled={page >= ordersPage.meta.totalPages || ordersLoading} onClick={() => setPage(page + 1)}>{t("Trang sau", "Next")}</button>
    </nav>
  )}
</section>
  );
}
