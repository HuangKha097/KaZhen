"use client";

import Link from "next/link";
import { useReducedMotion } from "motion/react";
import { useAuth } from "@clerk/nextjs";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useUi } from "./ui-provider";
import { Modal } from "./ui/modal";
import { BrandMark, NavigationIcon } from "./ui/navigation-icon";
import { AppIcon } from "./ui/app-icon";
import { fetchStudentProgress, type StudentProgress } from "./practice-api";
import { AccountMenu } from "./ui/account-menu";
import { HeaderNotifications } from "./ui/header-notifications";
import { canLeaveTeacherPage } from "./teacher/workspace-route";
import { TEACHER_NAVIGATION, teacherSection } from "./workspace-navigation";
import { SkeletonBlock } from "./ui/loading-state";
import { CountUp } from "./ui/count-up";
import { WorkspaceChat } from "./ui/workspace-chat";
import {
  RewardCelebrationOverlay,
  getPendingReward,
  clearPendingReward,
  type RewardCelebrationData,
} from "./ui/reward-celebration";


function Brand() {
  const { t } = useUi();
  return <Link href="/" className="workspace-brand" aria-label={t("KaZhen — trang học", "KaZhen — learning home")}><BrandMark /><span>KaZhen</span></Link>;
}

function HeaderProgress() {
  const { profile, state, locale, t } = useUi();
  const { getToken, userId } = useAuth();
  const getTokenRef = useRef(getToken);
  useEffect(() => { getTokenRef.current = getToken; }, [getToken]);
  const [snapshot, setSnapshot] = useState<{ owner: string; progress: StudentProgress | null } | null>(null);
  const [celebration, setCelebration] = useState<RewardCelebrationData | null>(null);
  const [hasImpacted, setHasImpacted] = useState(false);
  const [progressModalOpen, setProgressModalOpen] = useState(false);
  const owner = profile?.clerkUserId;

  useEffect(() => {
    const pending = getPendingReward();
    if (pending && pending.hasChanged) {
      setCelebration(pending);
    }
  }, []);

  useEffect(() => {
    setSnapshot(null);
    if (!owner || owner !== userId) return;
    let active = true;
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        const token = await getTokenRef.current();
        if (!token) throw new Error("Session expired");
        const progress = await fetchStudentProgress(token);
        if (active && current === request) setSnapshot({ owner, progress });
      } catch {
        if (active && current === request) setSnapshot(previous => previous?.owner === owner && previous.progress ? previous : { owner, progress: null });
      }
    };
    const onFocus = () => { void refresh(); };
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const onPracticeCompleted = () => {
      const pending = getPendingReward();
      if (pending && pending.hasChanged) {
        setCelebration(pending);
      }
      void refresh();
    };
    void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("visibilitychange", onVisible);
    window.addEventListener("kazhen:practice-completed", onPracticeCompleted);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("kazhen:practice-completed", onPracticeCompleted);
    };
  }, [owner, userId]);

  if (!owner || owner !== userId) {
    if (state !== "loading") return null;
    return (
      <div className="header-progress" aria-hidden="true">
        <span className="header-progress-item"><SkeletonBlock className="size-6 rounded-full" /><SkeletonBlock className="h-3 w-[2ch]" /></span>
        <span className="header-progress-item"><SkeletonBlock className="size-6 rounded-full" /><SkeletonBlock className="h-3 w-[4ch]" /></span>
      </div>
    );
  }
  const current = snapshot?.owner === owner ? snapshot : null;
  const progress = current?.progress;
  const unavailable = current ? t("Chưa tải được", "Unavailable") : t("Đang tải", "Loading");
  const format = (value: number | undefined) => value === undefined ? "—" : new Intl.NumberFormat(locale, value >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(value);

  const displayStreak = celebration ? celebration.newStreak : progress?.currentStreak;
  const streakLabel = displayStreak !== undefined ? t(`Chuỗi học ${displayStreak} ngày`, `${displayStreak}-day learning streak`) : `${t("Chuỗi học", "Learning streak")}: ${unavailable}`;
  const displayXp = celebration ? celebration.newXp : progress?.totalXp;
  const xpLabel = displayXp !== undefined ? `${displayXp} EXP` : `EXP: ${unavailable}`;

  const onCelebrationImpact = () => {
    setHasImpacted(true);
  };

  const onCelebrationComplete = () => {
    clearPendingReward();
    setCelebration(null);
    setHasImpacted(false);
  };

  return <>
    {celebration && (
      <RewardCelebrationOverlay
        onImpact={onCelebrationImpact}
        onComplete={onCelebrationComplete}
      />
    )}
    <div className="header-progress" role="group" aria-label={t("Chuỗi học và kinh nghiệm", "Learning streak and experience")}>
      <button
        type="button"
        onClick={() => setProgressModalOpen(true)}
        className="header-progress-item"
        aria-label={t(`${streakLabel} — Nhấn để xem chi tiết tiến độ`, `${streakLabel} — Click to view progress summary`)}
        title={t("Xem nhanh tiến độ & chuỗi ngày học", "View learning streak & progress summary")}
      >
        <span className={`inline-flex shrink-0 ${hasImpacted ? "animate-bump" : ""}`}>
          <AppIcon name="streak" size={24} animated={Boolean(celebration || (displayStreak && displayStreak > 0))} />
        </span>
        <span className="header-progress-streak-value">
          {celebration && celebration.newStreak !== celebration.previousStreak ? (
            <CountUp
              from={celebration.previousStreak}
              to={celebration.newStreak}
              duration={0.7}
              delay={0.45}
              decimals={0}
            />
          ) : (
            current ? format(displayStreak) : <SkeletonBlock className="h-3 w-full" />
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={() => setProgressModalOpen(true)}
        className="header-progress-item"
        aria-label={t(`${xpLabel} — Nhấn để xem chi tiết tiến độ`, `${xpLabel} — Click to view progress summary`)}
        title={t("Xem nhanh điểm kinh nghiệm & tiến độ", "View EXP & learning progress")}
      >
        <span className={`inline-flex shrink-0 ${hasImpacted ? "animate-bump" : ""}`}>
          <AppIcon name="xp" size={24} animated={true} />
        </span>
        <span className="header-progress-xp-value">
          {celebration && celebration.newXp !== celebration.previousXp ? (
            <CountUp
              from={celebration.previousXp}
              to={celebration.newXp}
              duration={0.8}
              delay={0.45}
              decimals={0}
            />
          ) : (
            current ? format(displayXp) : <SkeletonBlock className="h-3 w-full" />
          )}
        </span>
      </button>
    </div>

    <Modal
      open={progressModalOpen}
      onOpenChange={setProgressModalOpen}
      title={t("Tổng quan tiến độ học tập", "Learning Progress Summary")}
      subtitle={t("Theo dõi chuỗi ngày học và điểm kinh nghiệm tích lũy của bạn", "Track your daily learning streak and accumulated experience points")}
      closeLabel={t("Đóng", "Close")}
      footer={
        <>
          <button type="button" onClick={() => setProgressModalOpen(false)} className="secondary text-xs px-4">
            {t("Đóng", "Close")}
          </button>
          <Link href="/profile" onClick={() => setProgressModalOpen(false)} className="primary text-xs px-4">
            {t("Xem hồ sơ & lịch sử chi tiết", "View full profile & history")} <AppIcon name="next" size={16} />
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line bg-canvas p-4 text-center space-y-1">
            <div className="mx-auto inline-flex size-10 items-center justify-center rounded-2xl bg-peach/70 text-forest">
              <AppIcon name="streak" size={24} animated={Boolean(displayStreak && displayStreak > 0)} />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              {t("Chuỗi hiện tại", "Current Streak")}
            </p>
            <p className="text-2xl font-black text-forest tabular-nums">
              {format(displayStreak)} <span className="text-xs font-semibold text-ink-muted">{t("ngày", "days")}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-canvas p-4 text-center space-y-1">
            <div className="mx-auto inline-flex size-10 items-center justify-center rounded-2xl bg-peach/70 text-forest">
              <AppIcon name="trophy" size={24} />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              {t("Kỷ lục chuỗi", "Longest Streak")}
            </p>
            <p className="text-2xl font-black text-ink tabular-nums">
              {format(progress?.longestStreak)} <span className="text-xs font-semibold text-ink-muted">{t("ngày", "days")}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-canvas p-4 text-center space-y-1">
            <div className="mx-auto inline-flex size-10 items-center justify-center rounded-2xl bg-peach/70 text-forest">
              <AppIcon name="xp" size={24} animated />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              {t("Tổng kinh nghiệm", "Total EXP")}
            </p>
            <p className="text-2xl font-black text-forest tabular-nums">
              {format(displayXp)} <span className="text-xs font-semibold text-ink-muted">EXP</span>
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-lavender/50 p-4 space-y-2 text-xs text-ink-muted leading-relaxed">
          <p className="font-bold text-ink flex items-center gap-2">
            <AppIcon name="idea" size={18} />
            {t("Cách tích lũy EXP & duy trì Streak", "How to earn EXP & keep your Streak")}
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              {t(
                "Hoàn thành bất kỳ hoạt động luyện tập trắc nghiệm, ghép cặp hoặc nộp Thử thách tuần đúng hạn để nhận +10 EXP.",
                "Complete any quiz, matching game, or on-time Weekly Challenge to earn +10 EXP."
              )}
            </li>
            <li>
              {t(
                "Chuỗi ngày học (Streak) được tính theo múi giờ Việt Nam (UTC+7) mỗi khi bạn hoàn thành ít nhất 1 hoạt động trong ngày.",
                "Your daily streak updates on Vietnam time (UTC+7) whenever you finish at least 1 activity per day."
              )}
            </li>
          </ul>
          {progress?.todayLocalDate && (
            <p className="pt-1 text-[11px] font-semibold text-forest">
              {t("Ngày hiện tại (VN):", "Current date (VN):")} {progress.todayLocalDate} ·{" "}
              {progress.hasCompletedToday ? t("Đã hoàn thành hôm nay", "Completed today") : t("Chưa hoàn thành hôm nay", "Pending today")}
            </p>
          )}
        </div>
      </div>
    </Modal>
  </>;
}

export function ApplicationShell({ children }: { children: ReactNode }) {
  const { t, profile, restrictions, pdfCredits, locale } = useUi();
  const { userId } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const reduced = useReducedMotion();
  const barePage = pathname === "/practice" || pathname === "/admin" || pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up");
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (barePage) return;
    const update = () => {
      const y = window.scrollY;
      setScrolled(wasScrolled => y > (wasScrolled ? 12 : 24));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [barePage]);
  const isTeacher = profile?.role === "teacher";
  const isTeacherSpace = (pathname === "/teacher" || pathname.startsWith("/teacher/")) && isTeacher;
  const teacherItems = TEACHER_NAVIGATION.map(item => ({ ...item, href: `/teacher/${item.id}` }));
  const learnerItems = [
    { id: "lessons", icon: "book" as const, vi: "Bài học", en: "Lessons", href: "/" },
    { id: "classes", icon: "classes" as const, vi: "Lớp học", en: "Classes", href: "/classes" },
    { id: "profile", icon: "profile" as const, vi: "Hồ sơ", en: "Profile", href: "/profile" },
    ...(isTeacher ? [{ id: "teacher", icon: "sparkles" as const, vi: "Giáo viên", en: "Teacher", href: "/teacher" }] : []),
  ].filter(item => item.id !== "profile" || !!userId);
  const bottomItems = isTeacherSpace ? teacherItems : learnerItems;

  const current = isTeacherSpace ? teacherSection(pathname.split("/")[2] || searchParams.get("tab")) : pathname.startsWith("/about") ? "about" : pathname.startsWith("/teacher") ? "teacher" : pathname.startsWith("/profile") ? "profile" : pathname.startsWith("/classes") ? "classes" : pathname === "/" || pathname.startsWith("/lessons/") ? "lessons" : undefined;

  const renderNav = (
    navItems: Array<{
      id: string;
      icon: React.ComponentProps<typeof NavigationIcon>["name"];
      vi: string;
      en: string;
      shortVi?: string;
      shortEn?: string;
      href: string;
    }>,
    surface: "sidebar" | "top" | "bottom"
  ) => navItems.map(item => {
    const label = surface === "bottom" && item.shortVi
      ? t(item.shortVi, item.shortEn || item.en)
      : t(item.vi, item.en);
    const selected = current === item.id;
    return <Link key={item.id} href={item.href} scroll={isTeacherSpace ? false : undefined}
      className={`workspace-nav-item${selected ? " is-current" : ""}`} aria-current={selected ? "page" : undefined}>
      {selected && <span aria-hidden="true" className="workspace-nav-selection" />}
      <NavigationIcon name={item.icon} /><span className="workspace-nav-label">{label}</span>
    </Link>;
  });
  const navLabel = t("Điều hướng chính", "Main navigation");
  if (barePage) return <>{children}{pathname === "/practice" && userId &&
    <div className="workspace-quick-actions chat-practice-actions"><WorkspaceChat /></div>}</>;
  return <div onClickCapture={event => {
    if (!isTeacherSpace || event.metaKey || event.ctrlKey || event.shiftKey || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>("a[href]");
    if (link && link.origin === location.origin && link.pathname !== pathname && !canLeaveTeacherPage()) { event.preventDefault(); event.stopPropagation(); }
  }} className={`workspace${isTeacherSpace ? " workspace--teacher" : " workspace--learner"}${scrolled ? " is-scrolled" : ""}`}>
    <a className="skip-link" href="#main-content">{t("Đến nội dung chính", "Skip to content")}</a>
    {isTeacherSpace && <aside className="workspace-sidebar">
      <Brand />
      <nav className="workspace-navigation" aria-label={navLabel}>{renderNav(teacherItems, "sidebar")}</nav>
      <div className="workspace-sidebar-bottom">
        <Link href="/" className="workspace-back"><AppIcon name="back" size={16} />{t("Về bài học", "Back to learning")}</Link>
      </div>
    </aside>}
    <div className="workspace-body">
      <header className="workspace-header">
        <div className="workspace-header-inner">
          <div className="workspace-mobile-brand"><Brand /></div>
          {isTeacherSpace && <div id="teacher-breadcrumb" />}
          {!isTeacherSpace && <nav className="workspace-top-nav" aria-label={navLabel}>{renderNav(learnerItems, "top")}</nav>}
          <div className="workspace-header-actions">
            <HeaderProgress />
            {isTeacherSpace && pdfCredits?.enabled && pdfCredits.configured && <Link className="teacher-credit" href="/profile" title={t("Credit soạn bài PDF", "PDF generation credits")}>
              <span>PDF</span> <strong>{(pdfCredits.available / 1000).toLocaleString(locale)}</strong><span className="sr-only"> {t("Credit khả dụng", "credits available")}</span>
            </Link>}
            {userId && <HeaderNotifications key={userId} />}
            <AccountMenu />
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="workspace-main">
        {restrictions.length > 0 && (
          <div
            role="status"
            className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <strong className="font-bold">
              {t("Tài khoản đang có hạn chế sử dụng tạm thời", "Temporary usage restriction active")}
            </strong>
            <span className="ml-2">
              {restrictions
                .map(r => `${r.type}${r.expiresAt ? ` (${new Date(r.expiresAt).toLocaleString()})` : ""}`)
                .join(" · ")}
            </span>
          </div>
        )}
        <div className="workspace-content">{children}</div>
      </main>
      <footer className="workspace-footer">
        <span>KaZhen</span>
        <Link href="/about">{t("Về KaZhen", "About KaZhen")}</Link>
      </footer>
    </div>
    <nav className={`workspace-bottom-nav${isTeacherSpace ? " workspace-bottom-nav--teacher" : !userId ? " workspace-bottom-nav--guest" : bottomItems.length === 4 ? " workspace-bottom-nav--4-items" : ""}`} aria-label={navLabel}>{renderNav(bottomItems, "bottom")}</nav>
    <div className="workspace-quick-actions" role="group" aria-label={t("Tiện ích trang", "Page tools")}>
      {scrolled && (
        <button
          type="button"
          className="secondary"
          aria-label={t("Về đầu trang", "Back to top")}
          title={t("Về đầu trang", "Back to top")}
          onClick={() => window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })}
        >
          <ArrowUp size={20} aria-hidden="true" />
        </button>
      )}
      <WorkspaceChat />
    </div>
  </div>;
}
