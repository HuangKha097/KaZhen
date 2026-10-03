"use client";

import { AppIcon } from "./ui/app-icon";

import Image from "next/image";
import Link from "next/link";
import { SignOutButton, useAuth } from "@clerk/nextjs";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useUi } from "./ui-provider";
import { fetchStudentProgress, type StudentProgress } from "./practice-api";
import { StudentClassesSection } from "./student-classes";
import { StudentLessonsSection } from "./student-lessons";
const TeacherClassesSection = lazy(() => import("./teacher-classes").then(module => ({ default: module.TeacherClassesSection })));
const TeacherLessonsSection = lazy(() => import("./teacher-lessons").then(module => ({ default: module.TeacherLessonsSection })));
const TeacherAudioSection = lazy(() => import("./teacher-audio").then(module => ({ default: module.TeacherAudioSection })));
const TeacherChallengesSection = lazy(() => import("./teacher-challenges").then(module => ({ default: module.TeacherChallengesSection })));

import * as Tabs from "@radix-ui/react-tabs";
import { usePathname } from "next/navigation";
import { Modal } from "./ui/modal";
import { LoadingState } from "./ui/loading-state";

export function LocaleSwitch() {
  const { locale, t, setLocale, state, saving } = useUi();
  return <div className="flex rounded-xl bg-lavender p-1" role="group" aria-label={t("Ngôn ngữ giao diện", "Interface language")}>
    {(["vi", "en"] as const).map(value => <button key={value} type="button" lang={value}
      aria-label={value === "vi" ? "Tiếng Việt" : "English"} aria-pressed={locale === value}
      disabled={saving || state !== "ready"} onClick={() => void setLocale(value)}
      className={`min-h-11 min-w-11 rounded-lg px-3 text-xs font-semibold ${locale === value ? "bg-white text-forest shadow-sm" : "text-ink-muted"}`}>{value.toUpperCase()}</button>)}
  </div>;
}
function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`surface p-5 sm:p-6 ${className}`}>{children}</section>;
}
export function Shell({ children, teacher = false }: { children: ReactNode; teacher?: boolean }) {
  const { t, profile, saving, saveError } = useUi();
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  const navigation = <>
    <Link className={"nav-link gap-2 " + (pathname === "/" ? "bg-mint/40 text-forest" : "")} aria-current={pathname === "/" ? "page" : undefined} href="/" onClick={() => setMenuOpen(false)}><AppIcon name="book" />{t("Bài học & Luyện tập", "Lessons & Practice")}</Link>
    {profile?.role === "teacher" && <Link className={"nav-link gap-2 " + (teacher ? "bg-mint/40 text-forest" : "")} aria-current={teacher ? "page" : undefined} href="/teacher" onClick={() => setMenuOpen(false)}><AppIcon name="academy" />{t("Không gian giáo viên", "Teacher workspace")}</Link>}
    <Link className="nav-link gap-2" aria-current={pathname.startsWith("/profile") ? "page" : undefined} href="/profile" onClick={() => setMenuOpen(false)}><AppIcon name="profile" />{t("Hồ sơ", "Profile")}</Link>
  </>;
  const account = profile ? <SignOutButton redirectUrl="/"><button className="secondary">{t("Đăng xuất", "Sign out")}</button></SignOutButton> : <Link className="primary" href="/sign-in">{t("Đăng nhập", "Sign in")}</Link>;
  return <>
    <a className="skip-link" href="#main-content">{t("Đến nội dung chính", "Skip to content")}</a>
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-3" aria-label={t("KaZhen — trang học", "KaZhen — learning home")}>
          <Image src="/figma/17aaf.png" alt="" width={32} height={32} />
          <span><span className="block text-lg font-bold tracking-tight">KaZhen</span><span className="block text-[10px] font-semibold tracking-wide text-forest">{t("Học Tiếng Trung", "Learn Chinese")}</span></span>
        </Link>
        <nav aria-label={t("Điều hướng chính", "Main navigation")} className="hidden flex-wrap gap-1 lg:flex">{navigation}</nav>
        <div className="hidden items-center gap-3 lg:flex"><LocaleSwitch />{account}</div>
        <button type="button" className="secondary lg:hidden" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>{t("Menu", "Menu")} <span aria-hidden="true"><AppIcon name="menu" size={20} /></span></button>
      </div>
    </header>
    <Modal open={menuOpen} onOpenChange={setMenuOpen} title={t("Điều hướng", "Navigation")} closeLabel={t("Đóng menu", "Close menu")} sheet>
      <nav aria-label={t("Điều hướng di động", "Mobile navigation")} className="grid gap-2">{navigation}</nav>
      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5"><LocaleSwitch />{account}</div>
    </Modal>
    {saving && <p role="status" className="mx-auto max-w-7xl px-4 pt-3 text-sm">{t("Đang lưu ngôn ngữ…", "Saving language…")}</p>}
    {saveError && <p role="alert" className="mx-auto max-w-7xl px-4 pt-3 text-sm text-red-800">{t("Không lưu được ngôn ngữ. Lựa chọn cũ được giữ nguyên; hãy chọn lại để thử.", "Could not save language. Your previous choice is unchanged; select a language to retry.")}</p>}
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-[70vh] max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    <footer className="border-t border-line"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-ink-muted sm:px-8"><span>KaZhen · {t("Học theo nhịp của bạn", "Learn at your own pace")}</span><span lang="zh-Hans">学无止境</span></div></footer>
  </>;
}

function ProfileState() {
  const { state, t, retry } = useUi();
  if (state !== "error") return <div className="min-h-6 text-xs" aria-busy={state === "loading"}>
    {state === "loading" && <LoadingState scope="action" label={t("Đang tải không gian học…", "Loading your workspace…")} />}
  </div>;
  return <Panel><div role={state === "error" ? "alert" : "status"}>
    <h2 className="text-lg font-semibold">{state === "error" ? t("Không thể tải hồ sơ", "Unable to load profile") : t("Đang tải không gian học…", "Loading your workspace…")}</h2>
    <p className="my-3 text-sm text-ink-muted">{t("Kiểm tra kết nối và thử lại. Chưa thể xác nhận dữ liệu tài khoản.", "Check your connection and try again. Account data is not available yet.")}</p><button className="primary" onClick={retry}>{t("Thử lại", "Try again")}</button>
  </div></Panel>;
}

function StudentProgressSummary() {
  const { isLoaded, isSignedIn, getToken, userId } = useAuth();
  const { t } = useUi();
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [refreshCounter, setRefreshCounter] = useState(0);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setProgress(null);
      setStatus("ready");
      return;
    }
    let active = true;
    setStatus("loading");
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Session expired");
        const saved = await fetchStudentProgress(token);
        if (active) {
          setProgress(saved);
          setStatus("ready");
        }
      } catch {
        if (active) setStatus("error");
      }
    })();
    return () => { active = false; };
  }, [getToken, isLoaded, isSignedIn, userId, refreshCounter]);

  useEffect(() => {
    const refresh = () => setRefreshCounter((value) => value + 1);
    window.addEventListener("kazhen:practice-completed", refresh);
    return () => window.removeEventListener("kazhen:practice-completed", refresh);
  }, []);

  return <div className="grid shrink-0 grid-cols-2 gap-3 sm:min-w-64">
    {(["streak", "xp"] as const).map((metric) => {
      const value = status === "ready" && progress
        ? metric === "streak" ? String(progress.currentStreak) : progress.totalXp === undefined ? "—" : String(progress.totalXp)
        : "—";
      const detail = !isSignedIn
        ? t("Đăng nhập để xem tiến độ.", "Sign in to see progress.")
        : status === "loading"
          ? t("Đang tải tiến độ…", "Loading progress…")
          : status === "error" || !progress
            ? t("Không tải được tiến độ.", "Could not load progress.")
            : metric === "streak"
              ? t("ngày liên tiếp", "consecutive days")
              : t("XP đã ghi nhận", "XP earned");
      return <div key={metric} className="rounded-xl border border-line bg-white/80 px-3 py-2">
        <div className="flex items-center gap-2"><span className={`grid size-8 shrink-0 place-items-center rounded-full ${metric === "streak" ? "bg-[#ffddb8]" : "bg-mint"}`}><AppIcon name={metric} size={28} /></span><p className="text-lg font-bold tabular-nums text-forest">{value}</p><p className="text-[10px] font-semibold text-ink-muted">{metric === "streak" ? t("ngày", "days") : "XP"}</p></div>
        <p className="mt-1 text-[11px] leading-4 text-ink-muted">{detail}</p>
        {status === "error" && isSignedIn && <button type="button" className="mt-2 min-h-11 text-xs font-semibold text-forest underline" onClick={() => setRefreshCounter((count) => count + 1)}>{t("Thử lại", "Retry")}</button>}
      </div>;
    })}
  </div>;
}

export function LearningHome() {
  const { t, profile } = useUi();
  const [readerOpen, setReaderOpen] = useState(false);
  return <Shell><ProfileState />
    {!readerOpen && <section className="flex flex-col justify-between gap-4 rounded-2xl border border-mint/70 bg-mint/15 p-4 sm:p-6 lg:flex-row lg:items-center">
      <div className="max-w-xl">
        <p className="section-kicker">{t("Mỗi ngày một chút", "A little, every day")}</p>
        <h1 className="mt-1 text-2xl font-bold leading-snug tracking-tight">{profile ? t("Chào bạn, " + (profile.displayName || "học viên") + "!", "Hello, " + (profile.displayName || "learner") + "!") : t("Chào mừng đến với KaZhen!", "Welcome to KaZhen!")} <span className="text-forest" lang="zh-Hans">加油!</span></h1>
        <p className="mt-2 text-sm text-ink-muted">{t("Chọn một bài học. Luyện tập theo nhịp của bạn.", "Choose a lesson. Practise at your own pace.")}</p>
        <a href="#lessons" className="primary mt-3">{t("Khám phá bài học", "Explore lessons")} <span aria-hidden="true">↓</span></a>
      </div>
      {profile && <StudentProgressSummary />}
    </section>}
    {profile && <div hidden={readerOpen}><StudentClassesSection /></div>}
    <section id="lessons" className="scroll-mt-6" aria-labelledby={readerOpen ? undefined : "lessons-title"}>
      {!readerOpen && <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="lessons-title" className="text-xl font-bold tracking-tight">{t("Bài học của bạn", "Your lessons")}</h2>
        <span className="badge bg-mint/40 text-forest">{t("Tự do chọn bài", "Choose freely")}</span>
      </div>}
      <StudentLessonsSection onReaderChange={setReaderOpen} />
    </section>
    {!profile && !readerOpen && <StudentClassesSection />}
    {!readerOpen && <details className="disclosure"><summary>{t("Nhịp học & tài khoản", "Study rhythm & account")}</summary><div className="flex flex-wrap items-center justify-between gap-4 text-sm text-ink-muted"><p>{t("Luyện tập đều đặn để củng cố kiến thức. Quản lý thông tin cá nhân và phương thức đăng nhập trong hồ sơ.", "Practise regularly to build understanding. Manage your details and sign-in methods in your profile.")}</p><Link className="secondary" href="/profile">{t("Mở hồ sơ", "Open profile")} →</Link></div></details>}
  </Shell>;
}

export function TeacherHome() {
  const { t, state, profile } = useUi();
  const [tab, setTab] = useState("0");
  const [visited, setVisited] = useState<string[]>(["0"]);
  return <Shell teacher><ProfileState />{state === "ready" && (profile?.role !== "teacher" ? <Panel><h1 className="text-2xl font-bold">{t("Không gian dành cho giáo viên", "Teacher workspace")}</h1><p className="my-4 text-sm">{t("Cần tài khoản được cấp quyền giáo viên để xem không gian này.", "A teacher account is required to view this workspace.")}</p><Link className="primary inline-flex" href={profile ? "/" : "/sign-in"}>{profile ? t("Quay lại bài học", "Back to lessons") : t("Đăng nhập", "Sign in")}</Link></Panel> : <>
      <Panel><span className="badge w-fit bg-mint/40 text-forest">{t("Không gian giáo viên", "Teacher portal")}</span><h1 className="mt-3 text-[22px] font-bold">{t("Soạn bài & Quản lý lớp", "Lessons & Class management")}</h1><p className="mt-2 text-sm text-ink-muted">{profile.displayName}</p></Panel>
      <Tabs.Root value={tab} onValueChange={(value) => { setTab(value); setVisited(previous => previous.includes(value) ? previous : [...previous, value]); }} className="space-y-5">
        <Tabs.List aria-label={t("Khu vực quản lý", "Management sections")} className="teacher-tabs">
          {([["book", "Học liệu", "Learning content"], ["academy", "Lớp học", "Classes"], ["headphones", "Audio", "Audio"], ["calendar", "Thử thách tuần", "Weekly Challenges"]] as const).map(([icon, vi, en], index) => <Tabs.Trigger key={index} className="teacher-tab inline-flex items-center gap-2" value={String(index)}><AppIcon name={icon} />{t(vi, en)}</Tabs.Trigger>)}
        </Tabs.List>
        {[TeacherLessonsSection, TeacherClassesSection, TeacherAudioSection, TeacherChallengesSection].map((Content, index) => visited.includes(String(index)) && <Tabs.Content key={index} value={String(index)} forceMount hidden={tab !== String(index)} className="teacher-panel">
          <Suspense fallback={<LoadingState label={t("Đang tải khu vực quản lý…", "Loading workspace…")} />}><Content /></Suspense>
        </Tabs.Content>)}
      </Tabs.Root>
    </>)}</Shell>;
}
