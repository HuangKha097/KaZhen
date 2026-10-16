"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useUi } from "./ui-provider";
import { Modal } from "./ui/modal";
import { BrandMark, NavigationIcon } from "./ui/navigation-icon";
import { AppIcon } from "./ui/app-icon";
import { fetchStudentProgress, type StudentProgress } from "./practice-api";
import { AccountMenu } from "./ui/account-menu";
import { TEACHER_NAVIGATION, teacherSection } from "./workspace-navigation";
import { PageMotion } from "./ui/page-motion";
import { CountUp } from "./ui/count-up";
import {
  RewardCelebrationOverlay,
  getPendingReward,
  clearPendingReward,
  type RewardCelebrationData,
} from "./ui/reward-celebration";
import { BgmPlayer } from "./bgm-player";

const MotionLink = motion.create(Link);

export function LocaleSwitch() {
  const { locale, t, setLocale, state, saving } = useUi();
  return <div className="locale-switch" role="group" aria-label={t("Ngôn ngữ giao diện", "Interface language")}>
    {(["vi", "en"] as const).map(value => <button key={value} type="button" lang={value}
      aria-label={value === "vi" ? "Tiếng Việt" : "English"} aria-pressed={locale === value}
      disabled={saving || state !== "ready"} onClick={() => void setLocale(value)}>{value.toUpperCase()}</button>)}
  </div>;
}

function Brand() {
  const { t } = useUi();
  return <Link href="/" className="workspace-brand" aria-label={t("KaZhen — trang học", "KaZhen — learning home")}><BrandMark /><span>KaZhen</span></Link>;
}

function HeaderProgress() {
  const { profile, locale, t } = useUi();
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

  if (!owner || owner !== userId) return null;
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
        <span>
          {celebration && celebration.newStreak !== celebration.previousStreak ? (
            <CountUp
              from={celebration.previousStreak}
              to={celebration.newStreak}
              duration={0.7}
              delay={0.45}
              decimals={0}
            />
          ) : (
            format(displayStreak)
          )}
        </span>
        <span className="header-progress-days">{t("ngày", "days")}</span>
      </button>
      <button
        type="button"
        onClick={() => setProgressModalOpen(true)}
        className="header-progress-item"
        aria-label={t(`${xpLabel} — Nhấn để xem chi tiết tiến độ`, `${xpLabel} — Click to view progress summary`)}
        title={t("Xem nhanh điểm kinh nghiệm & tiến độ", "View EXP & learning progress")}
      >
        <span className={`inline-flex shrink-0 ${hasImpacted ? "animate-bump" : ""}`}>
          <AppIcon name="xp" size={24} animated={true} className="header-progress-xp-icon" />
        </span>
        <span>
          {celebration && celebration.newXp !== celebration.previousXp ? (
            <CountUp
              from={celebration.previousXp}
              to={celebration.newXp}
              duration={0.8}
              delay={0.45}
              decimals={0}
            />
          ) : (
            format(displayXp)
          )}
        </span>
        <span className="header-progress-unit">EXP</span>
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
            {t("Xem hồ sơ & lịch sử chi tiết →", "View full profile & history →")}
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
            {t("Cách tích lũy EXP & duy trì Streak (BR-02, BR-07)", "How to earn EXP & keep your Streak (BR-02, BR-07)")}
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
  const { t, profile, saving, saveError } = useUi();
  const { userId } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const reduced = useReducedMotion();
  useEffect(() => { setSettingsOpen(false); }, [pathname]);
  const isTeacher = profile?.role === "teacher";
  const isTeacherSpace = pathname === "/teacher" && isTeacher;
  const sidebarItems = isTeacherSpace ? TEACHER_NAVIGATION.map(item => ({ ...item, href: `/teacher?tab=${item.id}` })) : [
    { id: "lessons", icon: "book" as const, vi: "Bài học", en: "Lessons", href: "/" },
    { id: "classes", icon: "classes" as const, vi: "Lớp học", en: "Classes", href: "/classes" },
    { id: "profile", icon: "profile" as const, vi: "Hồ sơ", en: "Profile", href: "/profile" },
    { id: "about", icon: "info" as const, vi: "Về KaZhen", en: "About", href: "/about" },
  ].filter(item => item.id !== "profile" || !!userId);

  const bottomItems = isTeacherSpace ? TEACHER_NAVIGATION.map(item => ({ ...item, href: `/teacher?tab=${item.id}` })) : [
    { id: "lessons", icon: "book" as const, vi: "Bài học", en: "Lessons", href: "/" },
    { id: "classes", icon: "classes" as const, vi: "Lớp học", en: "Classes", href: "/classes" },
    { id: "profile", icon: "profile" as const, vi: "Hồ sơ", en: "Profile", href: "/profile" },
    ...(isTeacher ? [{ id: "teacher", icon: "sparkles" as const, vi: "Giáo viên", en: "Teacher", href: "/teacher" }] : []),
  ].filter(item => item.id !== "profile" || !!userId);

  const current = isTeacherSpace ? teacherSection(searchParams.get("tab")) : pathname.startsWith("/about") ? "about" : pathname.startsWith("/teacher") ? "teacher" : pathname.startsWith("/profile") ? "profile" : pathname.startsWith("/classes") ? "classes" : pathname === "/" || pathname.startsWith("/lessons/") ? "lessons" : undefined;

  const activeNavLabel = (() => {
    if (isTeacherSpace) {
      const found = TEACHER_NAVIGATION.find(i => i.id === current);
      return found ? `${t("Không gian Giáo viên", "Teacher Workspace")} · ${t(found.vi, found.en)}` : t("Không gian Giáo viên", "Teacher Workspace");
    }
    if (pathname.startsWith("/lessons/")) return t("Thư viện bài học · Chi tiết bài học", "Lesson Library · Lesson Reader");
    if (pathname.startsWith("/classes")) return t("Không gian Lớp học & Thử thách", "Class Hub & Weekly Challenges");
    if (pathname.startsWith("/profile")) return t("Hồ sơ học viên & Thành tích", "Student Profile & Achievements");
    if (pathname.startsWith("/about")) return t("Giới thiệu nền tảng KaZhen", "About KaZhen Platform");
    if (pathname.startsWith("/upgrade-plans")) return t("Thông tin gói học tập", "Learning Plans Info");
    return t("Không gian học tập tiếng Trung", "Chinese Learning Workspace");
  })();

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
    surface: "sidebar" | "bottom"
  ) => navItems.map(item => {
    const label = surface === "bottom" && item.shortVi
      ? t(item.shortVi, item.shortEn || item.en)
      : t(item.vi, item.en);
    const content = <>
      {current === item.id && <motion.span aria-hidden="true" className="workspace-nav-selection" layoutId={`workspace-selection-${surface}`} transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 34 }} />}
      <NavigationIcon name={item.icon} /><span className="workspace-nav-label">{label}</span>
    </>;
    const className = `workspace-nav-item${current === item.id ? " is-current" : ""}`;
    return <MotionLink key={item.id} href={item.href} scroll={isTeacherSpace ? false : undefined} className={className} aria-current={current === item.id ? "page" : undefined} whileTap={reduced ? undefined : { scale: 0.98 }} transition={{ duration: 0.14 }}>{content}</MotionLink>;
  });
  if (pathname === "/practice" || pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up")) return <PageMotion>{children}</PageMotion>;
  return <div className="workspace">
    <a className="skip-link" href="#main-content">{t("Đến nội dung chính", "Skip to content")}</a>
    <aside className="workspace-sidebar">
      <Brand />
      <nav className="workspace-navigation" aria-label={t("Điều hướng chính", "Main navigation")}>{renderNav(sidebarItems, "sidebar")}</nav>
      <div className="workspace-sidebar-bottom">
        {isTeacherSpace ? <Link href="/" className="workspace-back">← {t("Về bài học", "Back to learning")}</Link> : isTeacher && <Link href="/teacher" className="workspace-back">{t("Không gian giáo viên", "Teacher workspace")} ↗</Link>}
        <LocaleSwitch />
        <p>{t("Học theo nhịp của bạn.", "Learn at your own pace.")}</p>
      </div>
    </aside>
    <div className="workspace-body">
      <header className="workspace-header">
        <div className="workspace-header-inner">
          <div className="workspace-mobile-brand"><Brand /></div>
          <div className="workspace-header-context hidden lg:flex">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-canvas px-3.5 py-1.5 text-xs font-bold text-ink-muted">
              <span className="size-2 rounded-full bg-forest" aria-hidden="true" />
              <span>{activeNavLabel}</span>
            </span>
            {isTeacher && !isTeacherSpace && (
              <Link href="/teacher" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-peach/50 px-3 py-1.5 text-xs font-bold text-forest hover:bg-peach transition-colors">
                <AppIcon name="star" size={14} />
                <span>{t("Quản lý giáo viên", "Teacher Studio")}</span>
              </Link>
            )}
          </div>
          <div className="workspace-header-actions ml-auto">
            <button className="mobile-locale" type="button" onClick={() => setSettingsOpen(true)} aria-haspopup="dialog" aria-expanded={settingsOpen} aria-label={t("Ngôn ngữ giao diện", "Interface language")}>{t("VI", "EN")}</button>
            <BgmPlayer className={profile ? "hidden sm:flex" : "flex"} />
            <HeaderProgress />
            <AccountMenu />
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="workspace-main">
        {saving && <p className="workspace-notice" role="status">{t("Đang lưu ngôn ngữ…", "Saving language…")}</p>}
        {saveError && <p className="workspace-notice text-red-800" role="alert">{t("Không lưu được ngôn ngữ. Hãy chọn lại để thử.", "Could not save language. Select a language to retry.")}</p>}
        <PageMotion>{children}</PageMotion>
      </main>
      <footer className="workspace-footer">KaZhen · {t("Mỗi ngày một chút", "A little, every day")} <span lang="zh-Hans">学无止境</span><div className="workspace-mobile-settings"><LocaleSwitch /></div></footer>
    </div>
    <nav className={`workspace-bottom-nav${isTeacherSpace ? " workspace-bottom-nav--teacher" : !userId ? " workspace-bottom-nav--guest" : bottomItems.length === 4 ? " workspace-bottom-nav--4-items" : ""}`} aria-label={t("Điều hướng chính", "Main navigation")}>{renderNav(bottomItems, "bottom")}</nav>
    <Modal open={settingsOpen} onOpenChange={setSettingsOpen} title={t("Ngôn ngữ giao diện", "Interface language")} closeLabel={t("Đóng", "Close")}><LocaleSwitch /></Modal>
  </div>;
}
