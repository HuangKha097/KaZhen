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
    <div className="learning-intro"><h1>{t("Học một chút, vui mỗi ngày.", "A little learning, a little joy.")}</h1><p>{t("Tiến bộ từng ngày với những bài học tiếng Trung gần gũi và thực tế.", "Make progress every day with practical, everyday Chinese lessons.")}</p></div>
    <StudentLessonsSection />
  </>;
}

export function ClassesHome() {
  const { t, profile } = useUi();
  return <>
    <ProfileState />
    <div className="learning-intro"><h1>{t("Cùng nhau học tốt hơn.", "Better learning, together.")}</h1><p>{t("Tham gia lớp của bạn, học cùng nhau và theo dõi thử thách tuần.", "Join your class, learn together and follow weekly challenges.")}</p></div>
    <SectionErrorBoundary fallbackTitle={t("Không thể tải danh sách lớp học", "Unable to load classes")}>
      <StudentClassesSection />
    </SectionErrorBoundary>
    {profile && (
      <SectionErrorBoundary fallbackTitle={t("Không thể tải thử thách tuần", "Unable to load weekly challenge")}>
        <StudentChallengesSection />
      </SectionErrorBoundary>
    )}
    {profile && (
      <SectionErrorBoundary fallbackTitle={t("Không thể tải bài tập mở", "Unable to load open activities")}>
        <StudentOpenActivitiesSection />
      </SectionErrorBoundary>
    )}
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
      <div className="learning-intro"><p className="teacher-eyebrow">{t("Không gian giáo viên", "Teacher workspace")}</p><h1>{t(selected.vi, selected.en)}</h1><p>{t("Một nơi gọn gàng để chuẩn bị những bài học thật hay.", "A calm place to create meaningful lessons.")}</p></div>
      {TEACHER_SECTIONS.map(({ id, vi, en, Component }) => visited.includes(id) && <section key={id} hidden={section !== id} className="teacher-panel" aria-label={t(vi, en)}><Suspense fallback={<LoadingState label={t("Đang tải khu vực quản lý…", "Loading workspace…")} />}><Component /></Suspense></section>)}
    </>)}
  </>;
}
