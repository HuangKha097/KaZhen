"use client";

import { useAuth } from "@clerk/nextjs";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HelpCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelBillingOrder,
  fetchBillingOrder,
  type BillingApiError,
  type PaymentOrder,
} from "../../../billing-api";
import { useUi } from "../../../ui-provider";
import { RefundAction } from "../../../ui/refund-action";
import "../../plans.css";

export default function CheckoutOrderPage() {
  const params = useParams<{ orderId: string }>();
  const orderId = typeof params?.orderId === "string" ? params.orderId : "";
  const router = useRouter();
  const { t, locale, refreshCredits: refreshAccount } = useUi();
  const { isLoaded, isSignedIn, getToken } = useAuth();

  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [refundStatus, setRefundStatus] = useState("");
  useEffect(() => setRefundStatus(""), [orderId]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [pollingError, setPollingError] = useState(false);
  const [checkingManual, setCheckingManual] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);

  const refreshedAccountRef = useRef(false);
  const latestLoadRef = useRef(0);
  const clockOffsetRef = useRef(0);
  const consecutiveErrorsRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const moneyFmt = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US");
  const money = (v: number) => `${moneyFmt.format(v)}${t("đ", " ₫")}`;

  const loadOrder = useCallback(
    async (isBackgroundPoll = false, signal?: AbortSignal) => {
      if (!orderId) return null;
      const loadId = ++latestLoadRef.current;
      if (!isBackgroundPoll) {
        setLoading(true);
        setLoadError("");
      }
      try {
        const token = await getTokenRef.current();
        if (!token) {
          router.replace(`/sign-in?redirect_url=${encodeURIComponent(`/upgrade-plans/checkout/${orderId}`)}`);
          return null;
        }
        const res = await fetchBillingOrder(token, orderId, signal);
        if (signal?.aborted || loadId !== latestLoadRef.current) return null;
        if (res.order.serverNow) {
          clockOffsetRef.current = new Date(res.order.serverNow).getTime() - Date.now();
          setNowMs(Date.now() + clockOffsetRef.current);
        }
        setOrder(res.order);
        setPollingError(false);
        consecutiveErrorsRef.current = 0;

        if (res.order.status === "PAID" && !refreshedAccountRef.current) {
          refreshedAccountRef.current = true;
          refreshAccount();
        }
        return res.order;
      } catch (err) {
        if (signal?.aborted || loadId !== latestLoadRef.current) return null;
        consecutiveErrorsRef.current += 1;
        if (isBackgroundPoll) {
          setPollingError(true);
        } else {
          const apiErr = err as BillingApiError;
          setLoadError(
            apiErr?.statusCode === 404
              ? t("Không tìm thấy đơn thanh toán hoặc bạn không có quyền truy cập.", "Payment order not found or access denied.")
              : apiErr?.message || t("Không thể tải thông tin thanh toán. Vui lòng thử lại.", "Could not load checkout details."),
          );
        }
        return null;
      } finally {
        if (!isBackgroundPoll && !signal?.aborted && loadId === latestLoadRef.current) setLoading(false);
      }
    },
    [orderId, refreshAccount, router, t],
  );

  // Initial load on mount
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      router.replace(`/sign-in?redirect_url=${encodeURIComponent(`/upgrade-plans/checkout/${orderId}`)}`);
      return;
    }
    const ac = new AbortController();
    void loadOrder(false, ac.signal);
    return () => ac.abort();
  }, [isLoaded, isSignedIn, loadOrder, orderId, router]);

  useEffect(() => {
    refreshedAccountRef.current = false;
    setQrFailed(false);
    return () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); };
  }, [orderId]);

  // 1-second countdown clock purely driven by server expiresAt
  useEffect(() => {
    if (!order || order.status !== "PENDING") return;
    const timer = setInterval(() => setNowMs(Date.now() + clockOffsetRef.current), 1_000);
    return () => clearInterval(timer);
  }, [order]);

  // Lightweight single-loop polling (4s visible, paused/slowed when hidden, exponential backoff on network errors, stops on terminal state)
  useEffect(() => {
    if (!order || order.status !== "PENDING") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let currentAbort: AbortController | null = null;

    const scheduleNext = () => {
      if (!active) return;
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      const errCount = consecutiveErrorsRef.current;
      const baseMs = hidden ? 15_000 : 4_000;
      const delayMs = errCount > 0 ? Math.min(30_000, baseMs * Math.pow(1.6, Math.min(errCount, 4))) : baseMs;

      timer = setTimeout(async () => {
        if (!active) return;
        const request = new AbortController();
        currentAbort = request;
        const latest = await loadOrder(true, request.signal);
        if (!active || request.signal.aborted) return;
        if (!latest || latest.status === "PENDING") {
          scheduleNext();
        }
      }, delayMs);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible" && active) {
        if (timer) clearTimeout(timer);
        currentAbort?.abort();
        const request = new AbortController();
        currentAbort = request;
        void loadOrder(true, request.signal).then(latest => {
          if (active && !request.signal.aborted && (!latest || latest.status === "PENDING")) scheduleNext();
        });
      }
    };

    scheduleNext();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      currentAbort?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadOrder, order?.id, order?.status]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedField(null), 2_000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleManualCheck = async () => {
    if (checkingManual) return;
    setCheckingManual(true);
    try {
      await loadOrder(true);
    } finally {
      setCheckingManual(false);
    }
  };

  const handleCancelOrder = async () => {
    if (cancelling || !order || order.status !== "PENDING") return;
    setCancelling(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await cancelBillingOrder(token, order.id);
      latestLoadRef.current++;
      setOrder(res.order);
    } catch {
      // Refresh real state from server if cancel failed due to concurrent payment
      await loadOrder(true);
    } finally {
      setCancelling(false);
    }
  };

  const remainingSec = order
    ? Math.max(0, Math.floor((new Date(order.expiresAt).getTime() - nowMs) / 1000))
    : 0;
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  // Trigger immediate server refresh once countdown reaches 0 so server transitions PENDING -> EXPIRED cleanly
  useEffect(() => {
    if (order?.status === "PENDING" && remainingSec === 0) {
      void loadOrder(true);
    }
  }, [loadOrder, order?.status, remainingSec]);

  if (!isLoaded || loading) {
    return (
      <div className="checkout-page" aria-busy="true">
        <div className="checkout-skeleton-header" />
        <div className="checkout-grid">
          <div className="checkout-skeleton-card" />
          <div className="checkout-skeleton-card" />
        </div>
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <div className="checkout-page">
        <div className="checkout-card checkout-error-state" role="alert">
          <AlertTriangle size={28} aria-hidden="true" />
          <h1>{t("Không thể mở trang thanh toán", "Unable to open checkout")}</h1>
          <p>{loadError || t("Đơn hàng không tồn tại.", "Order does not exist.")}</p>
          <div className="checkout-actions-row">
            <button type="button" className="plans-action checkout-btn-secondary" onClick={() => void loadOrder(false)}>
              {t("Thử lại", "Retry")}
            </button>
            <Link href="/upgrade-plans" className="plans-action checkout-btn-primary">
              {t("Quay lại bảng giá", "Back to plans")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const bt = order.bankTransfer;
  const isPending = order.status === "PENDING" && remainingSec > 0;
  const isPaid = order.status === "PAID";
  const isExpired = order.status === "EXPIRED" || (order.status === "PENDING" && remainingSec === 0);
  const isCancelled = order.status === "CANCELLED";
  const isNeedsReview = order.status === "NEEDS_REVIEW";

  return (
    <div className="checkout-page">
      {/* Checkout Header */}
      <header className="checkout-header">
        <Link href="/upgrade-plans" className="checkout-back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{t("Quay lại gói nâng cấp", "Back to plans")}</span>
        </Link>
        <div className="checkout-header-main">
          <div>
            <h1>{t("Thanh toán gói thành viên", "Membership Checkout")}</h1>
            <p className="checkout-subtitle">
              {t("Mã đơn thanh toán:", "Payment code:")}{" "}
              <strong className="font-mono">{order.paymentCode}</strong>
            </p>
          </div>
          <div className="checkout-secure-pill">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{t("Xác thực chuyển khoản VietQR · SePay", "Verified VietQR Transfer · SePay")}</span>
          </div>
        </div>
      </header>

      <div className="checkout-grid">
        {/* Left Column: VietQR & Bank Transfer Instructions */}
        <section className="checkout-card" aria-labelledby="checkout-qr-heading">
          <div className="checkout-card-head">
            <h2 id="checkout-qr-heading">
              {isPaid ? <CheckCircle2 size={19} aria-hidden="true" /> : <QrCode size={19} aria-hidden="true" />}
              <span>{isPaid ? t("Thông tin giao dịch đã thanh toán", "Payment receipt") : t("Quét mã VietQR để chuyển khoản", "Scan VietQR to pay")}</span>
            </h2>
            {isPending && (
              <span className="checkout-timer-pill" aria-label={t("Thời gian giữ đơn còn lại", "Order time remaining")}>
                <Clock size={14} aria-hidden="true" />
                <span className="tabular-nums">{mm}:{ss}</span>
              </span>
            )}
          </div>

          {/* Payment Status Banner */}
          <div
            role="status"
            aria-live="polite"
            className="checkout-status-banner"
            data-status={isPaid ? "PAID" : isNeedsReview ? "NEEDS_REVIEW" : isExpired ? "EXPIRED" : isCancelled ? "CANCELLED" : "PENDING"}
          >
            {isPaid ? (
              <>
                <CheckCircle2 size={20} aria-hidden="true" />
                <div>
                  <strong>
                    {refundStatus === "REFUNDED" ? t("Giao dịch đã được hoàn tiền.", "This payment has been refunded.") : t(
                      "Thanh toán thành công! Gói thành viên của bạn đã được kích hoạt.",
                      "Payment confirmed! Your membership plan is now active.",
                    )}
                  </strong>
                  <p>
                    {refundStatus === "REFUNDED" ? t("Quyền lợi thuộc giao dịch đã được cập nhật sau hoàn tiền.", "Entitlements for this payment have been updated.") : t(
                      "Quyền lợi AI Tutor và lớp học đã được cập nhật ngay trên tài khoản của bạn.",
                      "Your AI Tutor quota and classroom entitlements are active immediately.",
                    )}
                  </p>
                </div>
              </>
            ) : isNeedsReview ? (
              <>
                <AlertTriangle size={20} aria-hidden="true" />
                <div>
                  <strong>{t("Giao dịch đang chờ đối soát", "Transaction requires reconciliation")}</strong>
                  <p>
                    {t(
                      "Hệ thống đã ghi nhận biến động giao dịch nhưng cần kiểm tra thêm (lệch số tiền hoặc chuyển sau hạn). Vui lòng giữ mã đơn để đội ngũ KaZhen đối soát.",
                      "We recorded a bank transfer discrepancy (amount mismatch or late transfer). Keep your payment code for support reconciliation.",
                    )}
                  </p>
                </div>
              </>
            ) : isExpired ? (
              <>
                <Clock size={20} aria-hidden="true" />
                <div>
                  <strong>{t("Đơn thanh toán đã hết thời hạn chờ", "Order has expired")}</strong>
                  <p>
                    {t(
                      "Vui lòng không chuyển khoản vào mã QR đã hết hạn. Nếu bạn vừa chuyển tiền, hệ thống vẫn tự động ghi nhận khi ngân hàng báo về.",
                      "Please do not transfer to an expired QR code. If you already transferred before expiry, it will still be processed when the bank notifies us.",
                    )}
                  </p>
                </div>
              </>
            ) : isCancelled ? (
              <>
                <XCircle size={20} aria-hidden="true" />
                <div>
                  <strong>{t("Đơn thanh toán đã hủy", "Order cancelled")}</strong>
                  <p>
                    {t(
                      "Bạn có thể quay lại trang bảng giá để chọn gói mới bất cứ lúc nào.",
                      "You can return to the pricing page to create a new order anytime.",
                    )}
                  </p>
                </div>
              </>
            ) : (
              <>
                <RefreshCw size={19} className={checkingManual ? "animate-spin" : "checkout-pulse-icon"} aria-hidden="true" />
                <div>
                  <strong>
                    {checkingManual
                      ? t("Đang kiểm tra trạng thái giao dịch…", "Verifying transaction status…")
                      : t("KaZhen đang chờ xác nhận giao dịch của bạn.", "KaZhen is waiting for your bank transfer confirmation.")}
                  </strong>
                  <p>
                    {pollingError
                      ? t("Kết nối mạng đang chập chờn. Hệ thống đang tự động thử kết nối lại…", "Network connection unstable. Retrying automatically…")
                      : t("Mở ứng dụng ngân hàng bất kỳ, quét mã VietQR bên dưới và giữ nguyên nội dung chuyển khoản.", "Open any banking app, scan the VietQR below, and keep the exact transfer content.")}
                  </p>
                </div>
              </>
            )}
          </div>

          {isPending && bt && (
            <div className="checkout-qr-layout">
              <div className="checkout-qr-frame">
                {bt.qrImageUrl && !qrFailed ? (
                  <img
                    src={bt.qrImageUrl}
                    alt={t(`Mã VietQR thanh toán ${order.paymentCode}`, `VietQR code for ${order.paymentCode}`)}
                    className="checkout-qr-img"
                    onError={() => setQrFailed(true)}
                  />
                ) : (
                  <div className="checkout-qr-fallback">
                    <QrCode size={36} aria-hidden="true" />
                    <p>
                      {t(
                        "Không tải được ảnh QR tự động. Vui lòng chuyển khoản thủ công theo đúng thông tin bên cạnh.",
                        "QR image unavailable. Please transfer manually using the exact bank details shown.",
                      )}
                    </p>
                  </div>
                )}
              </div>

              <dl className="checkout-bank-details">
                <div className="checkout-bank-row">
                  <dt>{t("Ngân hàng nhận", "Receiving bank")}</dt>
                  <dd><strong>{bt.bankName}</strong></dd>
                </div>

                <div className="checkout-bank-row">
                  <dt>{t("Chủ tài khoản", "Account holder")}</dt>
                  <dd><strong>{bt.accountName}</strong></dd>
                </div>

                <div className="checkout-bank-row">
                  <div>
                    <dt>{t("Số tài khoản", "Account number")}</dt>
                    <dd className="font-mono font-bold">{bt.accountNumber}</dd>
                  </div>
                  <button
                    type="button"
                    className="checkout-copy-btn"
                    onClick={() => void copyValue("acc", bt.accountNumber)}
                    aria-label={t("Sao chép số tài khoản", "Copy account number")}
                  >
                    {copiedField === "acc" ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedField === "acc" ? t("Đã chép", "Copied") : t("Sao chép", "Copy")}</span>
                  </button>
                </div>

                <div className="checkout-bank-row">
                  <div>
                    <dt>{t("Số tiền chính xác", "Exact amount")}</dt>
                    <dd className="checkout-highlight-amount tabular-nums">{money(bt.amountVnd)}</dd>
                  </div>
                  <button
                    type="button"
                    className="checkout-copy-btn"
                    onClick={() => void copyValue("amt", String(bt.amountVnd))}
                    aria-label={t("Sao chép số tiền", "Copy amount")}
                  >
                    {copiedField === "amt" ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedField === "amt" ? t("Đã chép", "Copied") : t("Sao chép", "Copy")}</span>
                  </button>
                </div>

                <div className="checkout-bank-row checkout-bank-row--code">
                  <div>
                    <dt>{t("Nội dung chuyển khoản (Bắt buộc)", "Transfer content (Required)")}</dt>
                    <dd className="checkout-highlight-code font-mono">{bt.paymentContent}</dd>
                  </div>
                  <button
                    type="button"
                    className="checkout-copy-btn"
                    onClick={() => void copyValue("code", bt.paymentContent)}
                    aria-label={t("Sao chép nội dung chuyển khoản", "Copy transfer content")}
                  >
                    {copiedField === "code" ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedField === "code" ? t("Đã chép", "Copied") : t("Sao chép", "Copy")}</span>
                  </button>
                </div>
              </dl>
            </div>
          )}

          {/* Action Footer inside Payment Card */}
          <div className="checkout-card-actions">
            {isPending && (
              <>
                <button
                  type="button"
                  disabled={checkingManual}
                  onClick={() => void handleManualCheck()}
                  className="plans-action checkout-btn-primary"
                >
                  <RefreshCw size={16} className={checkingManual ? "animate-spin" : ""} aria-hidden="true" />
                  <span>
                    {checkingManual
                      ? t("Đang kiểm tra giao dịch…", "Checking status…")
                      : t("Tôi đã chuyển khoản · Kiểm tra ngay", "I have transferred · Check status")}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancelOrder()}
                  className="plans-action checkout-btn-secondary"
                >
                  {cancelling ? t("Đang hủy…", "Cancelling…") : t("Hủy đơn này", "Cancel order")}
                </button>
              </>
            )}

            {isPaid && (
              <>
                <Link href="/" className="plans-action checkout-btn-primary">
                  {t("Bắt đầu học ngay", "Start learning")}
                </Link>
                <Link href="/profile?tab=payments" className="plans-action checkout-btn-secondary">
                  {t("Xem gói & lịch sử thanh toán", "View plan & billing history")}
                </Link>
              </>
            )}

            {(isExpired || isCancelled) && (
              <Link href="/upgrade-plans" className="plans-action checkout-btn-primary">
                {t("Tạo đơn thanh toán mới", "Create a new order")}
              </Link>
            )}

            {isNeedsReview && (
              <Link href="/upgrade-plans#payment-support" className="plans-action checkout-btn-secondary">
                {t("Xem hướng dẫn liên hệ đối soát", "Contact payment support")}
              </Link>
            )}
          </div>
          {isPaid && <div className="mt-4"><RefundAction orderId={order.id} onStatus={setRefundStatus} /></div>}
        </section>

        {/* Right Column: Immutable Order Summary & Notices */}
        <aside className="checkout-summary-col" aria-labelledby="checkout-summary-heading">
          <div className="checkout-card">
            <h2 id="checkout-summary-heading" className="checkout-summary-title">
              {t("Tóm tắt đơn hàng", "Order Summary")}
            </h2>

            <dl className="checkout-summary-list">
              <div className="checkout-summary-item">
                <dt>{t("Gói thành viên", "Selected plan")}</dt>
                <dd><strong>{order.planName}</strong></dd>
              </div>
              <div className="checkout-summary-item">
                <dt>{t("Chu kỳ thanh toán", "Billing cycle")}</dt>
                <dd>
                  {order.billingInterval === "YEARLY"
                    ? t("Theo năm (12 tháng)", "Yearly (12 months)")
                    : t("Theo tháng (1 tháng)", "Monthly (1 month)")}
                </dd>
              </div>
              <div className="checkout-summary-item">
                <dt>{t("Giá tiêu chuẩn", "Standard price")}</dt>
                <dd className="tabular-nums">{money(order.originalAmountVnd)}</dd>
              </div>
              {order.billingInterval === "YEARLY" && order.referencePriceVnd > order.originalAmountVnd && (
                <div className="checkout-summary-item checkout-summary-saving">
                  <dt>{t("Ưu đãi thanh toán năm (-16,67%)", "Annual billing savings (-16.67%)")}</dt>
                  <dd className="tabular-nums">-{money(order.referencePriceVnd - order.originalAmountVnd)}</dd>
                </div>
              )}
              {order.welcomeOfferApplied && order.discountAmountVnd > 0 && (
                <div className="checkout-summary-item checkout-summary-saving">
                  <dt>{t("Ưu đãi chào mừng kỳ đầu", "First-period Welcome Offer")}</dt>
                  <dd className="tabular-nums">-{money(order.discountAmountVnd)}</dd>
                </div>
              )}
              <div className="checkout-summary-divider" />
              <div className="checkout-summary-item checkout-summary-total">
                <dt>{t("Tổng thanh toán", "Total payable")}</dt>
                <dd className="tabular-nums">{money(order.finalAmountVnd)}</dd>
              </div>
            </dl>

            <div className="checkout-manual-note">
              <HelpCircle size={16} aria-hidden="true" />
              <p>
                {t(
                  "Thanh toán một lần qua VietQR, không tự động trừ tiền định kỳ. Khi sắp hết hạn, bạn có thể chủ động gia hạn tại trang Gói nâng cấp.",
                  "One-time VietQR bank transfer with no automatic recurring debit. You can manually renew anytime from the Upgrade Plans page.",
                )}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
