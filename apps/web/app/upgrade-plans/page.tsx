"use client";

import { useAuth } from "@clerk/nextjs";
import { BookOpen, Check, Crown, GraduationCap, RotateCw, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  fetchBillingPlans,
  fetchBillingSummary,
  type BillingInterval,
  type BillingPlanCatalog,
  type BillingSummary,
  type PaidPlanId,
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
  const [interval, setInterval] = useState<BillingInterval>("MONTHLY");
  const [userPickedInterval, setUserPickedInterval] = useState(false);
  const [checkingPlanId, setCheckingPlanId] = useState<PaidPlanId | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const monthlyTabRef = useRef<HTMLButtonElement>(null);
  const yearlyTabRef = useRef<HTMLButtonElement>(null);

  const format = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US");
  const dateFormat = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    dateStyle: "medium",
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

  useEffect(() => {
    if (!isLoaded || !isSignedIn) {
      setSummary(null);
      return;
    }
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    void (async () => {
      try {
        const token = await getToken();
        if (!token || controller.signal.aborted) return;
        const data = await fetchBillingSummary(token, signal);
        if (controller.signal.aborted) return;
        setSummary(data);
        if (!userPickedInterval && data.subscription.paid && data.subscription.billingInterval) {
          setInterval(data.subscription.billingInterval);
        }
      } catch {
        // Public catalog remains visible even if personalized summary fails.
      }
    })();
    return () => controller.abort();
  }, [isLoaded, isSignedIn, getToken, attempt, userPickedInterval]);

  const selectInterval = (next: BillingInterval) => {
    setUserPickedInterval(true);
    setInterval(next);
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

    // MONTHLY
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
    } catch {
      // Fallback to activation info section if check fails transiently.
    } finally {
      setCheckingPlanId(null);
    }

    const activationEl = document.getElementById("plan-activation");
    activationEl?.scrollIntoView({ behavior: "smooth", block: "center" });
    activationEl?.focus();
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

  const activeExpiryLabel = (activeSub?.expiresAt || currentPlan?.expiresAt)
    ? dateFormat.format(new Date((activeSub?.expiresAt || currentPlan?.expiresAt)!))
    : null;
  const activeIntervalLabel = activeSub?.billingInterval === "YEARLY"
    ? t("Theo năm", "Yearly")
    : activeSub?.billingInterval === "MONTHLY"
      ? t("Theo tháng", "Monthly")
      : null;

  return <div className="plans-page">
    <header className="plans-hero" data-locale={locale}>
      <div className="plans-hero-copy">
        <h1><Crown aria-hidden="true" />{t("Chọn gói phù hợp", "Choose a plan")}</h1>
        <p>{t("Mở khóa toàn bộ sức mạnh của KaZhen AI để học tập và giảng dạy hiệu quả hơn.", "Unlock the full power of KaZhen AI to learn and teach more effectively.")}</p>
      </div>
      <div className="plans-hero-visual">
        <Image src={banner} alt="" unoptimized preload />
      </div>
    </header>

    <div className="plans-toolbar">
      <div className="plans-toolbar-status">
        {loadFailed && <p className="plans-notice" role="status">
          {t("Chưa tải được hạn mức gói.", "Plan allowances could not be loaded.")}{" "}
          <button className="underline" type="button" onClick={() => setAttempt(value => value + 1)}>{t("Thử lại", "Retry")}</button>
        </p>}
        {activeSub?.paid && <p className="plans-notice">
          {t("Gói hiện tại:", "Current plan:")} <strong>{activeSub.planName}</strong>
          {activeIntervalLabel ? ` · ${activeIntervalLabel}` : ""}
          {activeExpiryLabel ? ` · ${t("Hiệu lực đến", "Valid until")} ${activeExpiryLabel}` : ""}
        </p>}
        {!activeSub?.paid && currentPlan?.id === "paid" && <p className="plans-notice">
          {t("Gói hiện tại", "Current plan")} · <strong>{currentPlan.name}</strong>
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
        const badge = active
          ? t("Gói hiện tại", "Current plan")
          : featured
            ? t("Dành cho học viên", "For learners")
            : null;

        return <article key={id} className="plans-card" data-tier={id} aria-labelledby={`plan-${id}`}>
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
          ) : active && entitlement ? (
            <div className="plans-action plans-balance">
              <span>{t(`Còn ${format.format(entitlement.remaining)} lượt AI Tutor`, `${format.format(entitlement.remaining)} AI Tutor turns left`)}</span>
              {activeIntervalLabel && activeExpiryLabel && (
                <span className="plans-balance-meta">{activeIntervalLabel} · {t("đến", "until")} {activeExpiryLabel}</span>
              )}
            </div>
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
                  ? t("Nhận ưu đãi", "Claim offer")
                  : featured
                    ? t("Nâng cấp Plus", "Upgrade to Plus")
                    : t("Chọn Teacher Pro", "Choose Teacher Pro")}
            </button>
          )}
        </article>;
      })}
    </div>

    <aside className="plans-notes" aria-label={t("Thông tin về gói", "Plan information")}>
      <div className="plans-note" id="plan-activation" tabIndex={-1}>
        <Crown size={24} aria-hidden="true" />
        <div>
          <h2>{t("Kích hoạt gói trả phí", "Activate a paid plan")}</h2>
          <p>
            {t(
              "Cổng thanh toán trực tuyến hiện chưa mở. Vui lòng hoàn tất xác minh hồ sơ trước hoặc liên hệ đội ngũ KaZhen để được hỗ trợ kích hoạt.",
              "Online payment checkout is not yet available. Complete your profile verification or contact the KaZhen team for activation assistance.",
            )}{" "}
            {isLoaded && !isSignedIn
              ? <Link href="/sign-in?redirect_url=%2Fupgrade-plans">{t("Đăng nhập", "Sign in")}</Link>
              : <Link href="/about#faq-heading">{t("Thông tin liên hệ", "Contact information")}</Link>}
          </p>
        </div>
      </div>
      <div className="plans-note">
        <RotateCw size={24} aria-hidden="true" />
        <div>
          <h2>{t("Hạn mức AI Tutor làm mới mỗi tháng", "AI Tutor allowances reset monthly")}</h2>
          <p>
            {t(
              "Gói năm có hiệu lực trọn 12 tháng, lượt AI Tutor được cấp đều đặn theo từng chu kỳ tháng. Lượt dùng thử Free được cấp một lần.",
              "Annual plans run for a full 12 months with AI Tutor allowances granted each monthly cycle. Free trial turns are granted once.",
            )}
          </p>
        </div>
      </div>
    </aside>
  </div>;
}
