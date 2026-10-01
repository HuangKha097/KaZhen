"use client";

import Image from "next/image";
import Link from "next/link";
import { SignOutButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState, type ReactNode } from "react";
import { useUi } from "./ui-provider";
import { fetchStudentProgress, type StudentProgress } from "./practice-api";
import { StudentClassesSection } from "./student-classes";
import { StudentLessonsSection } from "./student-lessons";
import { TeacherClassesSection } from "./teacher-classes";
import { TeacherLessonsSection } from "./teacher-lessons";
import { TeacherAudioSection } from "./teacher-audio";

const icons = {
  academy: ["4986d.svg", 13.75, 13.75], clock: ["055a1.svg", 12.5, 12.5],
  streak: ["8628a.svg", 13.3333, 15], xp: ["65a68.svg", 13.3333, 16.6667],
  unlocked: ["4e509.svg", 10.6667, 14], shield: ["13d73.svg", 16.6667, 16.6667],
} as const;
function Icon({ name }: { name: keyof typeof icons }) {
  const [file, width, height] = icons[name];
  return <img src={`/figma/${file}`} width={width} height={height} alt="" className="shrink-0" />;
}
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
  return <section className={`rounded-2xl bg-white p-6 shadow-card ${className}`}>{children}</section>;
}
export function Shell({ children, teacher = false }: { children: ReactNode; teacher?: boolean }) {
  const { t, profile, saving, saveError } = useUi();
  const [menuOpen, setMenuOpen] = useState(false);
  return <>
    <a className="skip-link" href="#main-content">{t("Đến nội dung chính", "Skip to content")}</a>
    <header className="bg-white/95 shadow-sm">
      <div className="bg-mint/30"><div className="mx-auto flex min-h-9 max-w-7xl items-center justify-between gap-4 px-4 py-2 text-[11px] sm:px-8">
        <p><strong className="text-forest">KaZhen</strong><span className="ml-2">{t("Mỗi ngày một chút, tiến bộ từng bước.", "A little practice, a step forward every day.")}</span></p>
        <span className="hidden text-forest sm:block">{t("Học theo nhịp của bạn", "Learn at your own pace")}</span>
      </div></div>
      <div className="mx-auto flex min-h-20 max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <Link href="/" className="flex min-h-11 items-center gap-4" aria-label={t("KaZhen — trang học", "KaZhen — learning home")}>
          <Image src="/figma/17aaf.png" alt="" width={32} height={32} />
          <span><span className="block text-lg font-semibold tracking-tight">KaZhen</span><span className="block text-[11px] font-semibold text-forest">{t("Học Tiếng Trung", "Learn Chinese")}</span></span>
        </Link>
        <button type="button" className="secondary lg:hidden" aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)}>{t("Menu", "Menu")} {menuOpen ? "−" : "+"}</button>
        <nav id="main-nav" aria-label={t("Điều hướng chính", "Main navigation")} className={`${menuOpen ? "flex" : "hidden"} order-last w-full flex-wrap gap-1 lg:order-none lg:flex lg:w-auto`}>
          <Link className={`nav-link ${!teacher ? "bg-mint/40 text-forest" : ""}`} aria-current={!teacher ? "page" : undefined} href="/">{t("Bài học & Luyện tập", "Lessons & Practice")}</Link>
          {profile?.role === "teacher" && <Link className={`nav-link ${teacher ? "bg-mint/40 text-forest" : ""}`} aria-current={teacher ? "page" : undefined} href="/teacher">{t("Không gian giáo viên", "Teacher workspace")}</Link>}
          <Link className="nav-link" href="/profile">{t("Hồ sơ", "Profile")}</Link>
        </nav>
        <div className="flex items-center gap-3"><LocaleSwitch />{profile ? <SignOutButton redirectUrl="/"><button className="secondary">{t("Đăng xuất", "Sign out")}</button></SignOutButton> : <Link className="primary" href="/sign-in">{t("Đăng nhập", "Sign in")}</Link>}</div>
      </div>
    </header>
    {saving && <p role="status" className="mx-auto max-w-7xl px-8 pt-4 text-sm">{t("Đang lưu ngôn ngữ…", "Saving language…")}</p>}
    {saveError && <p role="alert" className="mx-auto max-w-7xl px-8 pt-4 text-sm text-red-800">{t("Không lưu được ngôn ngữ. Lựa chọn cũ được giữ nguyên; hãy chọn lại để thử.", "Could not save language. Your previous choice is unchanged; select a language to retry.")}</p>}
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-[70vh] max-w-7xl space-y-10 px-4 pb-16 pt-8 sm:px-8">{children}</main>
    <footer className="bg-lavender/60"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-10 text-xs sm:px-8">
      <div><p className="font-semibold">{t("Học Tiếng Trung – KaZhen", "Learn Chinese – KaZhen")}</p><p className="mt-2 text-ink-muted">{t("Học từng chút. Hiểu sâu hơn. Tự tin hơn.", "Learn a little. Understand more. Grow in confidence.")}</p></div>
      <span className="text-forest" lang="zh-Hans">学无止境 · <span lang="zh-Latn">Xué wú zhǐ jìng</span></span>
    </div></footer>
  </>;
}

function ProfileState() {
  const { state, t, retry } = useUi();
  if (state === "ready") return null;
  return <Panel><div role={state === "error" ? "alert" : "status"}>
    <h2 className="text-lg font-semibold">{state === "error" ? t("Không thể tải hồ sơ", "Unable to load profile") : t("Đang tải không gian học…", "Loading your workspace…")}</h2>
    {state === "error" ? <><p className="my-3 text-sm text-ink-muted">{t("Kiểm tra kết nối và thử lại. Chưa thể xác nhận dữ liệu tài khoản.", "Check your connection and try again. Account data is not available yet.")}</p><button className="primary" onClick={retry}>{t("Thử lại", "Try again")}</button></> : <div aria-hidden="true" className="mt-5 space-y-3"><div className="h-4 w-2/3 rounded bg-lavender" /><div className="h-4 w-1/2 rounded bg-lavender" /></div>}
  </div></Panel>;
}

function Unavailable({ title, description }: { title: string; description: string }) {
  const { t } = useUi();
  return <div className="flex min-h-72 flex-col items-center justify-center rounded-xl bg-canvas px-6 py-10 text-center">
    <span aria-hidden="true" className="mb-5 grid size-14 place-items-center rounded-2xl bg-mint/50 text-2xl text-forest">学</span>
    <h3 className="text-lg font-semibold">{title}</h3>
    <p className="mt-3 max-w-md text-sm leading-6 text-ink-muted">{description}</p>
    <span className="mt-5 rounded-full bg-lavender px-3 py-1 text-xs text-ink-muted">{t("Chưa khả dụng", "Not available yet")}</span>
  </div>;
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

  return <div className="grid shrink-0 grid-cols-2 gap-4 xl:w-[344px]">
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
      return <div key={metric} className="rounded-xl bg-lavender/70 p-4">
        <div className="flex items-center justify-between gap-2"><h2 className="text-[11px] font-bold uppercase tracking-wide">{metric === "streak" ? t("Chuỗi streak", "Study streak") : t("Kinh nghiệm", "Experience")}</h2><span className={`grid size-8 shrink-0 place-items-center rounded-full ${metric === "streak" ? "bg-[#ffddb8]" : "bg-mint"}`}><Icon name={metric} /></span></div>
        <p className="my-3 text-[40px] font-bold leading-12 text-forest">{value}</p>
        <p className="text-xs leading-5 text-ink-muted">{detail}</p>
        {status === "error" && isSignedIn && <button type="button" className="mt-2 text-xs font-semibold text-forest underline" onClick={() => setRefreshCounter((count) => count + 1)}>{t("Thử lại", "Retry")}</button>}
      </div>;
    })}
  </div>;
}

export function LearningHome() {
  const { t, profile, state } = useUi();
  return <Shell><ProfileState />
    <section className="relative isolate overflow-hidden rounded-2xl bg-white p-6 shadow-card sm:p-10">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 -z-10 size-80 rounded-full bg-mint/40 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-20 -z-10 size-60 rounded-full bg-mint/30 blur-2xl" />
      <div className="flex flex-col justify-between gap-8 xl:flex-row xl:items-center">
        <div className="max-w-[650px]">
          <div className="mb-3 flex flex-wrap gap-2"><span className="badge bg-mint text-forest"><Icon name="academy" />{t("Không gian học tập", "Learning space")}</span><span className="badge bg-lavender"><Icon name="clock" />Asia/Ho_Chi_Minh</span></div>
          <h1 className="text-[28px] font-bold leading-10 tracking-tight">{profile ? t(`Chào bạn, ${profile.displayName || "học viên"}!`, `Hello, ${profile.displayName || "learner"}!`) : t("Chào mừng đến với KaZhen!", "Welcome to KaZhen!")} <span className="text-forest" lang="zh-Hans">加油!</span></h1>
          <p className="mt-3 text-sm leading-6 text-ink-muted">{t("Tự do chọn bài học phù hợp với bạn. Luyện từ vựng, nghe và đọc hiểu theo nhịp học của riêng mình.", "Choose the lessons that suit you. Practise vocabulary, listening and reading at your own pace.")}</p>
          <a href="#lessons" className="primary mt-5 inline-flex">{t("Khám phá bài học", "Explore lessons")} <span aria-hidden="true">↓</span></a>
        </div>
        <StudentProgressSummary />
      </div>
    </section>
    <StudentClassesSection />
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2.06fr)_minmax(0,1fr)]">
      <section id="lessons" className="scroll-mt-6" aria-labelledby="lessons-title">
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <h2 id="lessons-title" className="text-[22px] font-bold tracking-tight">
            {t("Lộ trình rèn luyện Hán Ngữ", "Your Chinese learning journey")}
          </h2>
        </div>
        <StudentLessonsSection />
        <Panel className="mt-6">
          <div className="flex items-start gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-mint text-xl font-semibold text-forest" lang="zh-Hans">
              学
            </span>
            <div>
              <h3 className="font-semibold">{t("Sẵn sàng cho buổi học tiếp theo", "Get ready for your next lesson")}</h3>
              <p className="mt-2 text-sm leading-6 text-ink-muted">
                {t("Bạn có thể quản lý thông tin cá nhân và phương thức đăng nhập trong hồ sơ.", "Manage your personal details and sign-in methods in your profile.")}
              </p>
              <Link className="secondary mt-4 inline-flex" href={profile ? "/profile" : "/sign-in"}>
                {profile ? t("Mở hồ sơ", "Open profile") : t("Đăng nhập để tiếp tục", "Sign in to continue")} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </Panel>
      </section>
      <aside className="space-y-6" aria-label={t("Thông tin học tập", "Learning information")}>
        <Panel><div className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-full bg-mint"><Icon name="shield" /></span><h2 className="font-semibold">{t("Nhịp học của bạn", "Your learning rhythm")}</h2></div><p className="mt-4 text-sm leading-6 text-ink-muted">{t("Luyện tập đều đặn để củng cố kiến thức và duy trì chuỗi học.", "Practice regularly to build understanding and keep your streak going.")}</p></Panel>
        <Panel><p className="text-[11px] font-bold uppercase tracking-wider text-forest">{t("Tiếng Trung mỗi ngày", "Everyday Chinese")}</p><h2 className="mt-1 font-semibold">{t("Hán tự · Pinyin · Ý nghĩa", "Hanzi · Pinyin · Meaning")}</h2><div className="mt-5 space-y-4 rounded-xl bg-lavender/70 p-5"><p className="text-3xl leading-relaxed text-forest" lang="zh-Hans">你好！</p><p lang="zh-Latn" className="text-lg">Nǐ hǎo!</p><p className="text-sm text-ink-muted">{t("Xin chào!", "Hello!")}</p></div></Panel>
        <Panel><h2 className="font-semibold">{t("Tài khoản của bạn", "Your account")}</h2><p className="mt-3 text-sm leading-6 text-ink-muted">{profile ? t("Ngôn ngữ giao diện được lưu cùng hồ sơ của bạn.", "Your interface language is saved to your profile.") : t("Đăng nhập để truy cập hồ sơ học tập của bạn.", "Sign in to access your learning profile.")}</p>{!profile && state === "ready" && <Link className="primary mt-4 inline-flex" href="/sign-up">{t("Tạo tài khoản", "Create account")}</Link>}</Panel>
      </aside>
    </div>
  </Shell>;
}

export function TeacherHome() {
  const { t, state, profile } = useUi();
  const [tab, setTab] = useState(0);
  return <Shell teacher><ProfileState />{state === "ready" && (profile?.role !== "teacher" ? <Panel><h1 className="text-2xl font-bold">{t("Không gian dành cho giáo viên", "Teacher workspace")}</h1><p className="my-4 text-sm">{t("Cần tài khoản được cấp quyền giáo viên để xem không gian này.", "A teacher account is required to view this workspace.")}</p><Link className="primary inline-flex" href={profile ? "/" : "/sign-in"}>{profile ? t("Quay lại bài học", "Back to lessons") : t("Đăng nhập", "Sign in")}</Link></Panel> : <>
      <Panel><span className="badge w-fit bg-mint/40 text-forest">{t("Không gian giáo viên", "Teacher portal")}</span><h1 className="mt-3 text-[22px] font-bold">{t("Soạn bài & Quản lý lớp", "Lessons & Class management")}</h1><p className="mt-2 text-sm text-ink-muted">{profile.displayName}</p></Panel>
      <div role="group" aria-label={t("Khu vực quản lý", "Management sections")} className="flex flex-wrap gap-2">{[["Học liệu", "Learning content"], ["Lớp học", "Classes"], ["Audio", "Audio"]].map(([vi, en], index) => <button key={vi} className={tab === index ? "primary" : "secondary"} aria-pressed={tab === index} onClick={() => setTab(index)}>{t(vi!, en!)}</button>)}</div>
      {tab === 0 ? (
        <TeacherLessonsSection />
      ) : tab === 1 ? (
        <TeacherClassesSection />
      ) : (
        <TeacherAudioSection />
      )}
    </>)}</Shell>;
}
