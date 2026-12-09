"use client";

import { useAuth } from "@clerk/nextjs";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  ReceiptText,
  RotateCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createBillingOrder,
  fetchBillingOrders,
  fetchBillingPlans,
  fetchBillingSummary,
  type BillingApiError,
  type BillingInterval,
  type BillingPlanCatalog,
  type BillingSummary,
  type PaidPlanId,
  type PaymentOrder,
} from "../billing-api";
import { useUi } from "../ui-provider";
import banner from "./banner.webp";
import "./plans.css";

export default function UpgradePlansPage() {
  const router = useRouter();
  const { t, locale, entitlement } = useUi();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [catalog, setCatalog] = useState<BillingPlanCatalog | null>(null);
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [interval, setInterval] = useState<BillingInterval>("MONTHLY");
  const [userPickedInterval, setUserPickedInterval] = useState(false);
  const [checkingPlanId, setCheckingPlanId] = useState<PaidPlanId | null>(null);
  const [actionError, setActionError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const monthlyTabRef = useRef<HTMLButtonElement>(null);
  const yearlyTabRef = useRef<HTMLButtonElement>(null);

  const format = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US");
  const dateFormat = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    dateStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const dateTimeFormat = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const currentPlan = entitlement?.plan;
  const activeSub = summary?.subscription;

  useEffect(() => {
    const controller = new AbortController();
    setLoadFailed(false);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    void fetchBillingPlans(signal)
      .then(data => {
        if (!controller.signal.aborted) setCatalog(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const loadAuthenticatedBilling = useCallback(
    async (signal?: AbortSignal) => {
      if (!isLoaded || !isSignedIn) {
        setSummary(null);
        setOrders([]);
        return;
      }
      setOrdersLoading(true);
      try {
        const token = await getToken();
        if (!token || signal?.aborted) return;
        const [sumRes, ordersRes] = await Promise.allSettled([
          fetchBillingSummary(token, signal),
          fetchBillingOrders(token, { page: 1, limit: 10 }, signal),
        ]);
        if (signal?.aborted) return;
        if (sumRes.status === "fulfilled") {
          setSummary(sumRes.value);
          if (!userPickedInterval && sumRes.value.subscription.paid && sumRes.value.subscription.billingInterval) {
            setInterval(sumRes.value.subscription.billingInterval);
          }
        }
        if (ordersRes.status === "fulfilled") {
          setOrders(ordersRes.value.data);
        }
      } finally {
        if (!signal?.aborted) setOrdersLoading(false);
      }
    },
    [getToken, isLoaded, isSignedIn, userPickedInterval],
  );

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    void loadAuthenticatedBilling(signal);
    return () => controller.abort();
  }, [loadAuthenticatedBilling, attempt]);

  const selectInterval = (next: BillingInterval) => {
    setUserPickedInterval(true);
    setInterval(next);
    setActionError("");
  };

  const onToggleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, current: BillingInterval) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next: BillingInterval = current === "MONTHLY" ? "YEARLY" : "MONTHLY";
      selectInterval(next);
      (next === "MONTHLY" ? monthlyTabRef : yearlyTabRef).current?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      selectInterval("MONTHLY");
      monthlyTabRef.current?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      selectInterval("YEARLY");
      yearlyTabRef.current?.focus();
    }
  };

  const money = (amount: number) => `${format.format(amount)}${t("đ", " ₫")}`;

  const tutorTurns = (id: PaidPlanId) => {
    const limit = currentPlan?.id === id ? entitlement?.upgrade?.limit : catalog?.plans[id].aiTutorMonthlyLimit;
    return limit ? t(`${format.format(limit)} lượt AI Tutor mỗi tháng`, `${format.format(limit)} AI Tutor turns per month`) : undefined;
  };

  const resolvePaidDisplay = (id: PaidPlanId) => {
    const planDef = catalog?.plans[id];
    const serverQuote = summary?.quotes?.[id]?.[interval];
    const isRoleMatch = !summary || summary.eligiblePlanId === id;
    const alreadyUsedWelcome = Boolean(summary && isRoleMatch && summary.welcomeOffer.alreadyUsed);
    const showWelcomePrice = !alreadyUsedWelcome;

    if (interval === "YEARLY") {
      const standardAnnual = serverQuote?.standardPriceVnd ?? planDef?.annualPriceVnd ?? (id === "student_plus" ? 890_000 : 1_990_000);
      const refAnnual = serverQuote?.referencePriceVnd ?? planDef?.annualReferencePriceVnd ?? (id === "student_plus" ? 1_068_000 : 2_388_000);
      const welcomeAnnual = planDef?.annualWelcomePriceVnd ?? (id === "student_plus" ? 801_000 : 1_791_000);
      const displayPrice = showWelcomePrice ? welcomeAnnual : standardAnnual;
      const monthlyEq = Math.round(displayPrice / 12);

      return {
        displayPrice,
        unit: t("/năm", "/year"),
        strikePrice: refAnnual,
        savingsBadge: showWelcomePrice
          ? t("Tiết kiệm 25% · Năm đầu", "Save 25% · First year")
          : t("Tiết kiệm 16,67%", "Save 16.67%"),
        periodLine: showWelcomePrice
          ? t(`~${money(monthlyEq)}/tháng · Năm sau ${money(standardAnnual)}/năm`, `~${money(monthlyEq)}/mo · Then ${money(standardAnnual)}/yr`)
          : t(`~${money(monthlyEq)}/tháng · Thanh toán theo năm`, `~${money(monthlyEq)}/mo · Billed annually`),
        showWelcomePrice,
      };
    }

    const standardMonthly = serverQuote?.standardPriceVnd ?? planDef?.monthlyPriceVnd ?? (id === "student_plus" ? 89_000 : 199_000);
    const discountPct = planDef?.monthlyDiscountPercentage ?? (id === "student_plus" ? 85 : 35);
    const welcomeMonthly = planDef?.monthlyWelcomePriceVnd ?? (id === "student_plus" ? 13_350 : 129_350);
    const displayPrice = showWelcomePrice ? welcomeMonthly : standardMonthly;

    return {
      displayPrice,
      unit: t("/tháng", "/mo"),
      strikePrice: showWelcomePrice ? standardMonthly : null,
      savingsBadge: showWelcomePrice ? t(`Giảm ${discountPct}% · Tháng đầu`, `${discountPct}% off · First month`) : null,
      periodLine: showWelcomePrice
        ? t(`Từ tháng 2: ${money(standardMonthly)}/tháng`, `Then ${money(standardMonthly)}/mo`)
        : t("Thanh toán theo tháng", "Billed monthly"),
      showWelcomePrice,
    };
  };

  async function handlePlanAction(id: PaidPlanId) {
    if (checkingPlanId) return;
    setActionError("");

    if (!isSignedIn) {
      router.push("/sign-in?redirect_url=%2Fupgrade-plans");
      return;
    }

    setCheckingPlanId(id);
    try {
      const token = await getToken();
      if (!token) {
        router.push("/sign-in?redirect_url=%2Fupgrade-plans");
        return;
      }
      const latest = await fetchBillingSummary(token);
      setSummary(latest);

      // Role guard on UI before creating order (Backend strictly re-verifies!)
      if (latest.eligiblePlanId !== id) {
        setActionError(
          id === "teacher_pro"
            ? t(
                "Gói Teacher Pro chỉ dành cho tài khoản Giảng viên đã được xét duyệt hồ sơ.",
                "Teacher Pro is only available to approved Teacher accounts.",
              )
            : t(
                "Tài khoản Giảng viên vui lòng chọn gói Teacher Pro phù hợp với vai trò.",
                "Teacher accounts should select the Teacher Pro plan.",
              ),
        );
        return;
      }

      const needsVerify =
        !latest.welcomeOffer.alreadyUsed &&
        !latest.welcomeOffer.eligible &&
        latest.welcomeOffer.reasons.some(r =>
          ["INVALID_FULL_NAME", "EMAIL_NOT_VERIFIED", "PHONE_NOT_VERIFIED", "PHONE_MISMATCH"].includes(r),
        );
      if (needsVerify) {
        router.push("/profile?tab=overview#account-verification");
        return;
      }

      if (!latest.paymentGatewayReady) {
        const activationEl = document.getElementById("payment-support");
        activationEl?.scrollIntoView({ behavior: "smooth", block: "center" });
        activationEl?.focus();
        setActionError(
          t(
            "Dịch vụ thanh toán trực tuyến hiện chưa được bật trên môi trường này. Vui lòng xem hướng dẫn hỗ trợ bên dưới.",
            "Online payment checkout is currently unavailable in this environment. Please see support instructions below.",
          ),
        );
        return;
      }

      const created = await createBillingOrder(token, {
        planId: id,
        billingInterval: interval,
      });
      router.push(`/upgrade-plans/checkout/${encodeURIComponent(created.order.id)}`);
    } catch (err) {
      const apiErr = err as BillingApiError;
      setActionError(
        apiErr?.message ||
          t("Không thể khởi tạo đơn thanh toán lúc này. Vui lòng thử lại.", "Could not create payment order right now."),
      );
    } finally {
      setCheckingPlanId(null);
    }
  }

  const plans = [
    {
      id: "free" as const,
      name: "Free",
      Icon: BookOpen,
      features: [
        t("Bài học và trò chơi luyện tập", "Lessons and practice games"),
        t("Trợ lý sử dụng KaZhen", "KaZhen app assistance"),
        t("Gợi ý trong lúc làm bài luyện", "Hints while practising"),
        catalog?.trial ? t(`${catalog.trial} lượt AI Tutor dùng thử`, `${catalog.trial} AI Tutor trial turns`) : undefined,
        t("Giáo viên Free: tối đa 5 lớp học, 10 học viên/lớp", "Free Teacher: up to 5 classes, 10 students/class"),
      ],
    },
    {
      id: "student_plus" as const,
      name: catalog?.plans.student_plus.name ?? "Student Plus",
      Icon: Sparkles,
      features: [
        t("Tất cả tính năng Free", "Everything in Free"),
        tutorTurns("student_plus"),
        t("Giải thích bài học, từ vựng và ngữ pháp", "Lesson, vocabulary and grammar explanations"),
        t("Phân tích lỗi sai sau luyện tập", "Review mistakes after practice"),
        t("Gợi ý ôn tập theo tiến độ", "Review suggestions based on progress"),
      ],
    },
    {
      id: "teacher_pro" as const,
      name: catalog?.plans.teacher_pro.name ?? "Teacher Pro",
      Icon: GraduationCap,
      features: [
        t("Tất cả tính năng Free", "Everything in Free"),
        tutorTurns("teacher_pro"),
        t("Không giới hạn số lớp học và học viên mỗi lớp", "Unlimited classes and students per class"),
        t("Trợ lý hướng dẫn soạn và quản lý bài", "Guidance for creating and managing lessons"),
        t("Soạn bài ôn từ PDF với quyền giảng viên", "Create PDF-based practice with teacher access"),
      ],
    },
  ] as const;

  const expiryIso = activeSub?.expiresAt || currentPlan?.expiresAt || null;
  const activeExpiryLabel = expiryIso ? dateFormat.format(new Date(expiryIso)) : null;
  const remainingDays = expiryIso
    ? Math.max(0, Math.ceil((new Date(expiryIso).getTime() - Date.now()) / 86_400_000))
    : null;
  const activeIntervalLabel =
    activeSub?.billingInterval === "YEARLY"
      ? t("Theo năm", "Yearly")
      : activeSub?.billingInterval === "MONTHLY"
        ? t("Theo tháng", "Monthly")
        : null;
  const gatewayReady = summary?.paymentGatewayReady ?? catalog?.paymentGatewayReady ?? false;
  const latestOrderCode = orders[0]?.paymentCode ?? null;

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
    <div className="plans-page">
      <header className="plans-hero" data-locale={locale}>
        <div className="plans-hero-copy">
          <h1><Crown aria-hidden="true" />{t("Chọn gói phù hợp", "Choose a plan")}</h1>
          <p>{t("Mở khóa toàn bộ sức mạnh của KaZhen AI để học tập và giảng dạy hiệu quả hơn.", "Unlock the full power of KaZhen AI to learn and teach more effectively.")}</p>
        </div>
        <div className="plans-hero-visual">
          <Image src={banner} alt="" unoptimized preload />
        </div>
      </header>

      {/* Section 1 — Current Membership Card (for authenticated users) */}
      {isSignedIn && summary && (
        <section className="billing-membership-card" aria-labelledby="current-membership-heading">
          <div className="billing-membership-info">
            <div className="billing-membership-top">
              <h2 id="current-membership-heading">{t("Gói thành viên hiện tại", "Current Membership")}</h2>
              <span
                className="billing-status-chip"
                data-tone={summary.subscription.paid ? "ok" : summary.subscription.status === "expired" ? "warn" : "muted"}
              >
                {summary.subscription.paid
                  ? t("Đang hoạt động", "Active")
                  : summary.subscription.status === "expired"
                    ? t("Đã hết hạn · Đang dùng Free", "Expired · Free tier")
                    : t("Gói miễn phí", "Free tier")}
              </span>
            </div>

            <p className="billing-membership-plan">
              <strong>{summary.subscription.planName}</strong>
              {activeIntervalLabel ? ` · ${activeIntervalLabel}` : ""}
              {entitlement ? ` · ${t(`Còn ${format.format(entitlement.remaining)} lượt AI Tutor`, `${format.format(entitlement.remaining)} AI Tutor turns left`)}` : ""}
            </p>

            {summary.subscription.paid && activeExpiryLabel && (
              <p className="billing-membership-meta">
                {t("Hiệu lực đến:", "Valid until:")} <strong>{activeExpiryLabel}</strong>
                {remainingDays !== null && (
                  <span>
                    {" "}
                    ({t(`còn ${remainingDays} ngày`, `${remainingDays} days remaining`)})
                  </span>
                )}
                {remainingDays !== null && remainingDays <= 7 && (
                  <span className="billing-expiry-reminder">
                    {" · "}
                    {t(
                      "Gói sắp hết hạn — không tự động trừ tiền, bạn có thể gia hạn thủ công để cộng nối tiếp thời hạn.",
                      "Expiring soon — no auto-debit; renew manually anytime to extend your expiry date.",
                    )}
                  </span>
                )}
              </p>
            )}

            {!summary.subscription.paid && summary.subscription.status === "expired" && (
              <p className="billing-membership-meta">
                {t(
                  "Gói trả phí trước đây đã hết hạn. Toàn bộ dữ liệu lớp học, bài tập và điểm số vẫn được giữ nguyên; bạn có thể gia hạn bất cứ lúc nào.",
                  "Your previous paid subscription expired. All classes, lessons, and scores remain intact; renew anytime.",
                )}
              </p>
            )}
          </div>

          <div className="billing-membership-cta">
            {summary.subscription.paid && summary.subscription.planId !== "free" && summary.subscription.planId !== "paid" ? (
              <button
                type="button"
                disabled={Boolean(checkingPlanId)}
                onClick={() => void handlePlanAction(summary.subscription.planId as PaidPlanId)}
                className="plans-action checkout-btn-secondary"
              >
                {checkingPlanId === summary.subscription.planId
                  ? t("Đang tạo đơn…", "Creating order…")
                  : t("Gia hạn thêm kỳ mới", "Renew subscription")}
              </button>
            ) : (
              <button
                type="button"
                disabled={Boolean(checkingPlanId)}
                onClick={() => void handlePlanAction(summary.eligiblePlanId)}
                className="plans-action checkout-btn-primary"
              >
                {checkingPlanId === summary.eligiblePlanId
                  ? t("Đang kiểm tra…", "Checking…")
                  : summary.welcomeOffer.eligible
                    ? t("Nâng cấp với ưu đãi kỳ đầu", "Upgrade with Welcome Offer")
                    : t("Nâng cấp ngay", "Upgrade now")}
              </button>
            )}
          </div>
        </section>
      )}

      {actionError && (
        <div role="alert" className="billing-alert-banner">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Section 2 — Pricing Toolbar & Plans */}
      <div className="plans-toolbar">
        <div className="plans-toolbar-status">
          {loadFailed && <p className="plans-notice" role="status">
            {t("Chưa tải được hạn mức gói.", "Plan allowances could not be loaded.")}{" "}
            <button className="underline" type="button" onClick={() => setAttempt(value => value + 1)}>{t("Thử lại", "Retry")}</button>
          </p>}
          {summary && !summary.subscription.paid && summary.welcomeOffer.alreadyUsed && (
            <p className="plans-notice">
              {t("Bạn đã sử dụng ưu đãi chào mừng trước đó. Giá gói năm vẫn tiết kiệm 16,67%.", "You have already used the Welcome Offer. Annual plans still save 16.67%.")}
            </p>
          )}
        </div>

        <div
          className="plans-interval-toggle"
          role="tablist"
          aria-label={t("Chọn chu kỳ thanh toán", "Choose billing interval")}
        >
          <button
            ref={monthlyTabRef}
            type="button"
            role="tab"
            aria-selected={interval === "MONTHLY"}
            tabIndex={interval === "MONTHLY" ? 0 : -1}
            className="plans-interval-option"
            onClick={() => selectInterval("MONTHLY")}
            onKeyDown={e => onToggleKeyDown(e, "MONTHLY")}
          >
            {t("Theo tháng", "Monthly")}
          </button>
          <button
            ref={yearlyTabRef}
            type="button"
            role="tab"
            aria-selected={interval === "YEARLY"}
            tabIndex={interval === "YEARLY" ? 0 : -1}
            className="plans-interval-option"
            onClick={() => selectInterval("YEARLY")}
            onKeyDown={e => onToggleKeyDown(e, "YEARLY")}
          >
            <span>{t("Theo năm", "Yearly")}</span>
            <span className="plans-interval-save">{t("Tiết kiệm 16,67%", "Save 16.67%")}</span>
          </button>
        </div>
      </div>

      <div className="plans-grid">
        {plans.map(({ id, name, Icon, features }) => {
          const active = (activeSub?.paid && activeSub.planId === id) || currentPlan?.id === id;
          const featured = id === "student_plus";
          const paidDisplay = id === "free" ? null : resolvePaidDisplay(id);
          const roleBlocked = Boolean(summary && id !== "free" && summary.eligiblePlanId !== id);
          const badge = active
            ? t("Gói hiện tại", "Current plan")
            : featured
              ? t("Dành cho học viên", "For learners")
              : id === "teacher_pro"
                ? t("Dành cho giảng viên", "For teachers")
                : null;

          return (
            <article key={id} className="plans-card" data-tier={id} aria-labelledby={`plan-${id}`}>
              <div className="plans-card-top">
                <Icon size={32} aria-hidden="true" />
                {badge && <span className="plans-badge">{badge}</span>}
              </div>
              <h2 id={`plan-${id}`}>{name}</h2>

              {id === "free" ? (
                <>
                  <p className="plans-price">{money(0)}</p>
                  <p className="plans-period">{t("Miễn phí", "Free")}</p>
                </>
              ) : paidDisplay ? (
                <>
                  <div className="plans-price-row">
                    <p className="plans-price">
                      {money(paidDisplay.displayPrice)}
                      <span className="plans-price-unit">{paidDisplay.unit}</span>
                    </p>
                    {paidDisplay.strikePrice && paidDisplay.strikePrice > paidDisplay.displayPrice && (
                      <span className="plans-price-strike">{money(paidDisplay.strikePrice)}</span>
                    )}
                  </div>
                  {paidDisplay.savingsBadge && (
                    <p className="plans-savings-pill">{paidDisplay.savingsBadge}</p>
                  )}
                  <p className="plans-period">{paidDisplay.periodLine}</p>
                </>
              ) : null}

              <ul>{features.filter(Boolean).map(feature => <li key={String(feature)}><Check size={18} aria-hidden="true" /><span>{feature}</span></li>)}</ul>

              {id === "free" ? (
                <Link href="/" className="plans-action">{t("Vào bài học", "Browse lessons")}</Link>
              ) : roleBlocked ? (
                id === "teacher_pro" ? (
                  <Link href="/profile?tab=teacher-application" className="plans-action plans-action--muted">
                    {t("Cần xét duyệt Giảng viên", "Requires Teacher approval")}
                  </Link>
                ) : (
                  <button type="button" disabled className="plans-action plans-action--disabled">
                    {t("Chỉ dành cho Học viên", "Students only")}
                  </button>
                )
              ) : active ? (
                <button
                  type="button"
                  disabled={checkingPlanId === id}
                  onClick={() => void handlePlanAction(id)}
                  className="plans-action"
                >
                  {checkingPlanId === id
                    ? t("Đang tạo đơn…", "Creating order…")
                    : t(`Gia hạn ${interval === "YEARLY" ? "12 tháng" : "1 tháng"}`, `Renew (${interval === "YEARLY" ? "12 months" : "1 month"})`)}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkingPlanId === id}
                  onClick={() => void handlePlanAction(id)}
                  className="plans-action"
                >
                  {checkingPlanId === id
                    ? t("Đang kiểm tra…", "Checking…")
                    : paidDisplay?.showWelcomePrice
                      ? t("Nhận ưu đãi & Thanh toán", "Claim offer & Checkout")
                      : featured
                        ? t("Nâng cấp Student Plus", "Upgrade to Student Plus")
                        : t("Đăng ký Teacher Pro", "Subscribe to Teacher Pro")}
                </button>
              )}
            </article>
          );
        })}
      </div>

      {/* Section 3 — Payment History (Authenticated users) */}
      {isSignedIn && (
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
              onClick={() => void loadAuthenticatedBilling()}
            >
              <RotateCw size={13} className={ordersLoading ? "animate-spin" : ""} aria-hidden="true" />
              <span>{t("Làm mới", "Refresh")}</span>
            </button>
          </div>

          {ordersLoading && orders.length === 0 ? (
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
        </section>
      )}

      {/* Section 4 — Payment Support & Manual Renewal Info */}
      <aside id="payment-support" tabIndex={-1} className="plans-notes" aria-label={t("Hỗ trợ thanh toán", "Payment support")}>
        <div className="plans-note">
          <ShieldCheck size={24} aria-hidden="true" />
          <div>
            <h2>{t("Hướng dẫn thanh toán & Đối soát VietQR", "VietQR Payment & Reconciliation Support")}</h2>
            <p>
              {gatewayReady
                ? t(
                    "Quét mã VietQR trên trang thanh toán để ứng dụng ngân hàng tự điền đúng số tiền và mã nội dung (VD: KZ...). Nếu đã chuyển khoản nhưng sau vài phút chưa tự kích hoạt, hãy gửi mã đơn hàng tới email hỗ trợ.",
                    "Scan the VietQR on checkout so your banking app pre-fills the exact amount and payment code. If a transfer isn't confirmed within a few minutes, send your payment code to support.",
                  )
                : t(
                    "Cổng thanh toán trực tuyến đang tạm đóng để bảo trì cấu hình. Vui lòng hoàn tất xác minh hồ sơ hoặc liên hệ đội ngũ hỗ trợ KaZhen.",
                    "Online checkout is temporarily offline for configuration. Complete profile verification or contact KaZhen support.",
                  )}
              {latestOrderCode && (
                <>
                  {" "}
                  {t("Mã đơn gần nhất của bạn:", "Your latest order code:")}{" "}
                  <strong className="font-mono">{latestOrderCode}</strong>.
                </>
              )}{" "}
              {catalog?.supportContactEmail && (
                <a href={`mailto:${catalog.supportContactEmail}`}>{catalog.supportContactEmail}</a>
              )}
            </p>
          </div>
        </div>
        <div className="plans-note">
          <HelpCircle size={24} aria-hidden="true" />
          <div>
            <h2>{t("Gia hạn chủ động & Hạn mức AI Tutor", "Manual Renewal & Monthly AI Quota")}</h2>
            <p>
              {t(
                "Chuyển khoản VietQR không tự động trừ tiền định kỳ. Khi gia hạn trước ngày hết hạn, thời gian mới được cộng nối tiếp trọn vẹn. Gói năm hiệu lực 12 tháng, lượt AI Tutor làm mới đều đặn mỗi tháng.",
                "VietQR transfers never auto-debit your bank account. Renewing while active extends your current expiration date without losing days. Annual plans grant AI Tutor quota monthly over 12 months.",
              )}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
