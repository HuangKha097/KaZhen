"use client";

import Link from "next/link";
import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useUi } from "./ui-provider";
import { StudentClassesSection } from "./student-classes";
import { StudentLessonsSection } from "./student-lessons";
import { StudentChallengesSection } from "./student-challenges";
import { StudentOpenActivitiesSection } from "./student-open-activities";
import { LoadingState } from "./ui/loading-state";
import { SectionErrorBoundary } from "./ui/section-error-boundary";
import { TEACHER_NAVIGATION, teacherSection } from "./workspace-navigation";
import { AppIcon } from "./ui/app-icon";
import { NavigationIcon } from "./ui/navigation-icon";
import { Modal } from "./ui/modal";

const TEACHER_COMPONENTS = {
  lessons: lazy(() => import("./teacher-lessons").then(m => ({ default: m.TeacherLessonsSection }))),
  classes: lazy(() => import("./teacher-classes").then(m => ({ default: m.TeacherClassesSection }))),
  audio: lazy(() => import("./teacher-audio").then(m => ({ default: m.TeacherAudioSection }))),
  challenges: lazy(() => import("./teacher-challenges").then(m => ({ default: m.TeacherChallengesSection }))),
  "open-activities": lazy(() => import("./teacher-open-activities").then(m => ({ default: m.TeacherOpenActivitiesSection }))),
};
const TEACHER_SECTIONS = TEACHER_NAVIGATION.map(item => ({ ...item, Component: TEACHER_COMPONENTS[item.id] }));

function ProfileState() {
  const { state, t, retry } = useUi();
  if (state === "ready") return null;
  if (state === "loading") return <LoadingState scope="action" label={t("Đang tải không gian học…", "Loading your workspace…")} />;
  return <section className="surface p-5" role="alert"><h2 className="text-lg font-bold">{t("Không thể tải hồ sơ", "Unable to load profile")}</h2><p className="my-3 text-sm text-ink-muted">{t("Kiểm tra kết nối và thử lại.", "Check your connection and try again.")}</p><button className="primary" onClick={retry}>{t("Thử lại", "Try again")}</button></section>;
}

export function LearningHome() {
  const { t } = useUi();
  return <>
    <ProfileState />
    <div className="learning-intro">
      <h1>{t("Học một chút, vui mỗi ngày.", "A little learning, a little joy.")}</h1>
      <p>{t("Tiến bộ từng ngày với những bài học tiếng Trung gần gũi và thực tế.", "Make progress every day with practical, everyday Chinese lessons.")}</p>
    </div>
    <StudentLessonsSection />
  </>;
}

export function ClassesHome() {
  const { t, profile } = useUi();
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"all" | "classes" | "challenges" | "open">("all");
  const [rulesModalOpen, setRulesModalOpen] = useState(false);

  return <>
    <ProfileState />
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="learning-intro">
        <h1>{t("Cùng nhau học tốt hơn.", "Better learning, together.")}</h1>
        <p>{t("Tham gia lớp của bạn, học cùng nhau và theo dõi thử thách tuần.", "Join your class, learn together and follow weekly challenges.")}</p>
      </div>
      <button
        type="button"
        onClick={() => setRulesModalOpen(true)}
        className="secondary self-start sm:self-auto text-xs font-bold shrink-0"
      >
        <AppIcon name="idea" size={18} />
        <span>{t("Quy chế Lớp & Thi đua", "Class & Challenge Guide")}</span>
      </button>
    </div>

    {profile && (
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="ux-segmented-tabs" role="tablist" aria-label={t("Khu vực trong lớp học", "Class workspace sections")}>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspaceTab === "all"}
            onClick={() => setActiveWorkspaceTab("all")}
            className="ux-segmented-tab"
          >
            <AppIcon name="sparkle" size={16} />
            <span>{t("Tổng quan", "All Sections")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspaceTab === "classes"}
            onClick={() => setActiveWorkspaceTab("classes")}
            className="ux-segmented-tab"
          >
            <AppIcon name="school" size={16} />
            <span>{t("Lớp học của tôi", "My Classes")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspaceTab === "challenges"}
            onClick={() => setActiveWorkspaceTab("challenges")}
            className="ux-segmented-tab"
          >
            <AppIcon name="trophy" size={16} />
            <span>{t("Thử thách tuần", "Weekly Challenge")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspaceTab === "open"}
            onClick={() => setActiveWorkspaceTab("open")}
            className="ux-segmented-tab"
          >
            <AppIcon name="edit" size={16} />
            <span>{t("Bài tập Nói & Viết", "Speaking & Writing")}</span>
          </button>
        </div>
      </div>
    )}

    {(activeWorkspaceTab === "all" || activeWorkspaceTab === "classes") && (
      <SectionErrorBoundary fallbackTitle={t("Không thể tải danh sách lớp học", "Unable to load classes")}>
        <StudentClassesSection />
      </SectionErrorBoundary>
    )}
    {profile && (activeWorkspaceTab === "all" || activeWorkspaceTab === "challenges") && (
      <SectionErrorBoundary fallbackTitle={t("Không thể tải thử thách tuần", "Unable to load weekly challenge")}>
        <StudentChallengesSection />
      </SectionErrorBoundary>
    )}
    {profile && (activeWorkspaceTab === "all" || activeWorkspaceTab === "open") && (
      <SectionErrorBoundary fallbackTitle={t("Không thể tải bài tập mở", "Unable to load open activities")}>
        <StudentOpenActivitiesSection />
      </SectionErrorBoundary>
    )}

    <Modal
      open={rulesModalOpen}
      onOpenChange={setRulesModalOpen}
      title={t("Hướng dẫn Lớp học, Thử thách tuần & Bài tập mở", "Class Hub, Weekly Challenge & Open Assignments Guide")}
      subtitle={t("Tóm tắt quy tắc học tập và xếp hạng minh bạch trong lớp", "Overview of class participation, weekly ranking, and rubric grading")}
      closeLabel={t("Đóng", "Close")}
      footer={
        <button type="button" onClick={() => setRulesModalOpen(false)} className="primary text-xs px-5">
          {t("Đã hiểu", "Got it")}
        </button>
      }
    >
      <div className="space-y-4 text-xs sm:text-sm text-ink leading-relaxed">
        <div className="rounded-2xl border border-line bg-canvas p-4 space-y-1.5">
          <p className="font-bold text-forest flex items-center gap-2">
            <AppIcon name="school" size={18} />
            {t("1. Lớp học & Học liệu riêng (BR-03)", "1. Classes & Class-Scoped Lessons (BR-03)")}
          </p>
          <p className="text-ink-muted text-xs">
            {t(
              "Nhập mã lớp 6 ký tự từ giáo viên để mở khóa các bài học riêng của lớp, tham gia thử thách tuần và nộp bài tập Nói/Viết.",
              "Enter the 6-character class code from your teacher to unlock class-scoped lessons, weekly challenges, and Speaking/Writing assignments."
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-canvas p-4 space-y-1.5">
          <p className="font-bold text-forest flex items-center gap-2">
            <AppIcon name="trophy" size={18} />
            {t("2. Thử thách tuần & Bảng xếp hạng (BR-07, BR-08)", "2. Weekly Challenge & Leaderboard (BR-07, BR-08)")}
          </p>
          <p className="text-ink-muted text-xs">
            {t(
              "Mỗi lớp có tối đa 1 thử thách/tuần lịch Việt Nam với đúng 1 lượt làm bài duy nhất. Nộp đủ câu trước hạn nhận ngay +10 EXP và tính chuỗi Streak. Điểm số, lời giải và bảng xếp hạng được bảo mật và công bố tự động sau hạn nộp.",
              "Each class has 1 weekly challenge with a single attempt. Submitting all questions before the deadline grants +10 EXP and updates your streak. Scores, explanations, and rankings are revealed after the deadline."
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-canvas p-4 space-y-1.5">
          <p className="font-bold text-forest flex items-center gap-2">
            <AppIcon name="edit" size={18} />
            {t("3. Bài tập Nói & Viết chấm theo Rubric", "3. Speaking & Writing Rubric Assignments")}
          </p>
          <p className="text-ink-muted text-xs">
            {t(
              "Bạn có thể ghi âm trực tiếp hoặc tải file âm thanh cho bài Nói, gõ chữ Hán kèm ảnh viết tay cho bài Viết, lưu nháp nhiều lần trước khi nộp chính thức để giáo viên chấm điểm theo tiêu chí Rubric.",
              "Record or upload audio for Speaking, type Hanzi or attach handwriting photos for Writing, save drafts freely before submitting, and receive structured Rubric feedback from your teacher."
            )}
          </p>
        </div>
      </div>
    </Modal>
  </>;
}

export function TeacherHome() {
  const { t, state, profile } = useUi();
  const searchParams = useSearchParams();
  const section = teacherSection(searchParams.get("tab"));
  const [visited, setVisited] = useState<string[]>(["lessons", section]);
  useEffect(() => { setVisited(previous => previous.includes(section) ? previous : [...previous, section]); }, [section]);
  const selected = TEACHER_SECTIONS.find(item => item.id === section)!;
  return <>
    <ProfileState />
    {state === "ready" && (profile?.role !== "teacher" ? <section className="surface p-6"><h1 className="text-2xl font-bold">{t("Không gian dành cho giáo viên", "Teacher workspace")}</h1><p className="my-4 text-sm text-ink-muted">{t("Cần tài khoản được cấp quyền giáo viên để xem không gian này.", "A teacher account is required to view this workspace.")}</p><Link className="primary" href={profile ? "/" : "/sign-in"}>{profile ? t("Quay lại bài học", "Back to lessons") : t("Đăng nhập", "Sign in")}</Link></section> : <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="learning-intro">
          <p className="teacher-eyebrow">{t("Không gian giáo viên", "Teacher workspace")}</p>
          <h1>{t(selected.vi, selected.en)}</h1>
          <p>{t("Một nơi gọn gàng để chuẩn bị những bài học thật hay.", "A calm place to create meaningful lessons.")}</p>
        </div>
        <nav className="ux-segmented-tabs" aria-label={t("Chuyển nhanh công cụ giáo viên", "Quick teacher module switcher")}>
          {TEACHER_NAVIGATION.map(item => (
            <Link
              key={item.id}
              href={`/teacher?tab=${item.id}`}
              scroll={false}
              aria-current={section === item.id ? "page" : undefined}
              aria-selected={section === item.id}
              className="ux-segmented-tab"
            >
              <NavigationIcon name={item.icon} />
              <span>{t(item.shortVi || item.vi, item.shortEn || item.en)}</span>
            </Link>
          ))}
        </nav>
      </div>
      {TEACHER_SECTIONS.map(({ id, vi, en, Component }) => visited.includes(id) && <section key={id} hidden={section !== id} className="teacher-panel" aria-label={t(vi, en)}><Suspense fallback={<LoadingState label={t("Đang tải khu vực quản lý…", "Loading workspace…")} />}><Component /></Suspense></section>)}
    </>)}
  </>;
}
