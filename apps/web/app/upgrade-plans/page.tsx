"use client";

import { useAuth } from "@clerk/nextjs";
import { BookOpen, Check, Crown, GraduationCap, RotateCw, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { requestApiResponse } from "../api-response";
import { useUi } from "../ui-provider";
import banner from "./banner.webp";
import "./plans.css";

type PaidOffer = { name: string; limit: number; referencePriceVnd?: number };
type Catalog = { trial: number; student_plus: PaidOffer; teacher_pro: PaidOffer };

export default function UpgradePlansPage() {
  const { t, locale, entitlement } = useUi();
  const { isLoaded, isSignedIn } = useAuth();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const format = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US");
  const currentPlan = entitlement?.plan;

  useEffect(() => {
    const controller = new AbortController();
    setLoadFailed(false);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    void requestApiResponse("/plans", null, { signal }, true)
      .then(response => response.json())
      .then(({ data }: { data: Catalog }) => { if (!controller.signal.aborted) setCatalog(data); })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  const tutorTurns = (id: "student_plus" | "teacher_pro") => {
    const limit = currentPlan?.id === id ? entitlement?.upgrade?.limit : catalog?.[id].limit;
    return limit ? t(`${format.format(limit)} lượt AI Tutor mỗi tháng`, `${format.format(limit)} AI Tutor turns per month`) : undefined;
  };
  const plans = [
    { id: "free", name: "Free", price: 0, Icon: BookOpen, features: [
      t("Bài học và trò chơi luyện tập", "Lessons and practice games"),
      t("Trợ lý sử dụng KaZhen", "KaZhen app assistance"),
      t("Gợi ý trong lúc làm bài luyện", "Hints while practising"),
      catalog?.trial ? t(`${catalog.trial} lượt AI Tutor dùng thử`, `${catalog.trial} AI Tutor trial turns`) : undefined,
    ] },
    { id: "student_plus", name: catalog?.student_plus.name ?? "Student Plus", price: catalog?.student_plus.referencePriceVnd ?? 49_000, Icon: Sparkles, features: [
      t("Tất cả tính năng Free", "Everything in Free"),
      tutorTurns("student_plus"),
      t("Giải thích bài học, từ vựng và ngữ pháp", "Lesson, vocabulary and grammar explanations"),
      t("Phân tích lỗi sai sau luyện tập", "Review mistakes after practice"),
      t("Gợi ý ôn tập theo tiến độ", "Review suggestions based on progress"),
    ] },
    { id: "teacher_pro", name: catalog?.teacher_pro.name ?? "Teacher Pro", price: catalog?.teacher_pro.referencePriceVnd ?? 159_000, Icon: GraduationCap, features: [
      t("Tất cả tính năng Free", "Everything in Free"),
      tutorTurns("teacher_pro"),
      t("Trợ lý hướng dẫn soạn và quản lý bài", "Guidance for creating and managing lessons"),
      t("Soạn bài ôn từ PDF với quyền giảng viên", "Create PDF-based practice with teacher access"),
    ] },
  ] as const;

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

    {loadFailed && <p className="plans-notice" role="status">
      {t("Chưa tải được hạn mức gói.", "Plan allowances could not be loaded.")}{" "}
      <button className="underline" type="button" onClick={() => setAttempt(value => value + 1)}>{t("Thử lại", "Retry")}</button>
    </p>}
    {currentPlan?.id === "paid" && <p className="plans-notice">
      {t("Gói hiện tại", "Current plan")} · <strong>{currentPlan.name}</strong>
    </p>}
    <div className="plans-grid">
      {plans.map(({ id, name, price, Icon, features }) => {
        const active = currentPlan?.id === id;
        const featured = id === "student_plus";
        const badge = active ? t("Gói hiện tại", "Current plan") : featured ? t("Dành cho học viên", "For learners") : null;
        return <article key={id} className="plans-card" data-tier={id} aria-labelledby={`plan-${id}`}>
          <div className="plans-card-top">
            <Icon size={32} aria-hidden="true" />
            {badge && <span className="plans-badge">{badge}</span>}
          </div>
          <h2 id={`plan-${id}`}>{name}</h2>
          <p className="plans-price">{format.format(price)}{t("đ", " ₫")}</p>
          <p className="plans-period">{price ? t("Giá tham khảo / tháng", "Reference price / month") : t("Miễn phí", "Free")}</p>
          <ul>{features.filter(Boolean).map(feature => <li key={String(feature)}><Check size={18} aria-hidden="true" /><span>{feature}</span></li>)}</ul>
          {id === "free" ? <Link href="/" className="plans-action">{t("Vào bài học", "Browse lessons")}</Link>
            : active && entitlement ? <p className="plans-action plans-balance">{t(`Còn ${format.format(entitlement.remaining)} lượt AI Tutor`, `${format.format(entitlement.remaining)} AI Tutor turns left`)}</p>
              : <a href="#plan-activation" className="plans-action">{featured ? t("Nâng cấp Plus", "Upgrade to Plus") : t("Chọn Teacher Pro", "Choose Teacher Pro")}</a>}
        </article>;
      })}
    </div>
    <aside className="plans-notes" aria-label={t("Thông tin về gói", "Plan information")}>
      <div className="plans-note" id="plan-activation" tabIndex={-1}>
        <Crown size={24} aria-hidden="true" />
        <div>
          <h2>{t("Kích hoạt gói trả phí", "Activate a paid plan")}</h2>
          <p>{t("Gói trả phí hiện do KaZhen kích hoạt.", "KaZhen activates paid plans.")}{" "}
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
          <p>{t("Lượt dùng thử Free được cấp một lần.", "Free trial turns are granted once.")}</p>
        </div>
      </div>
    </aside>
  </div>;
}
