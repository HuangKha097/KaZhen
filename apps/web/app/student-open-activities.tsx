"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { classroomAssignmentHref } from "./classroom-navigation";
import { fetchStudentOpenActivities, formatOpenActivityError, type OpenActivitySummary } from "./open-activities-api";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { SkeletonBlock, SkeletonStatus } from "./ui/loading-state";
import { ListPagination } from "./ui/list-pagination";
import { useClassReviewLessons, type ReviewSkill } from "./student-class-reviews";
import { LatestRequest } from "./latest-request";
import { lessonHref } from "./practice-route";

type AssignmentFilter = "all" | ReviewSkill | "speaking" | "writing";
const ASSIGNMENTS_PER_PAGE = 6;
const ACTIVITY_BATCH_SIZE = 50;

export function StudentOpenActivitiesSection({ classId, initialSkill }: {
  classId: string;
  initialSkill?: ReviewSkill | "speaking" | "writing";
}) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [activities, setActivities] = useState<OpenActivitySummary[]>([]);
  const activityRequests = useRef(new LatestRequest()).current;
  const [loadingActivities, setLoadingActivities] = useState(true);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<AssignmentFilter>(initialSkill ?? "all");
  const [page, setPage] = useState(1);
  const reviews = useClassReviewLessons(classId);

  // Load published open activities for selected class
  const loadActivities = useCallback(async () => {
    const request = activityRequests.begin();
    if (!userId || !classId) {
      setActivities([]);
      return;
    }

    setLoadingActivities(true);
    setActivitiesError(null);

    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED", message: "" };

      const list: OpenActivitySummary[] = [];
      let apiPage = 1;
      while (activityRequests.isCurrent(request)) {
        const result = await fetchStudentOpenActivities(token, classId, apiPage, ACTIVITY_BATCH_SIZE);
        list.push(...result.data);
        const totalPages = result.meta.totalPages ?? Math.ceil(result.meta.total / result.meta.limit);
        if (apiPage >= totalPages) break;
        apiPage += 1;
      }
      if (activityRequests.isCurrent(request)) setActivities(list);
    } catch (err) {
      const { code = "FETCH_FAILED", message = "" } = err as { code?: string; message?: string };
      if (activityRequests.isCurrent(request)) setActivitiesError(formatOpenActivityError(code, message, locale));
    } finally {
      if (activityRequests.isCurrent(request)) setLoadingActivities(false);
    }
  }, [activityRequests, getToken, locale, classId, userId]);

  useEffect(() => {
    void loadActivities();
    return () => activityRequests.invalidate();
  }, [activityRequests, loadActivities]);

  if (!userId) return null;
  const skills = {
    listening: { icon: "headphones", label: t("Nghe", "Listening") },
    speaking: { icon: "micro", label: t("Nói", "Speaking") },
    reading: { icon: "book", label: t("Đọc", "Reading") },
    writing: { icon: "writing", label: t("Viết", "Writing") },
  } as const;
  const activeSkill = kindFilter === "all" ? undefined : kindFilter;
  const showReviews = kindFilter !== "speaking" && kindFilter !== "writing";
  const showOpen = kindFilter !== "listening" && kindFilter !== "reading";
  const loading = (showReviews && reviews.loading) || (showOpen && loadingActivities);
  const errors = [
    ...(showReviews && reviews.error ? [{ message: reviews.error, retry: reviews.retry, id: "reviews" }] : []),
    ...(showOpen && activitiesError ? [{ message: activitiesError, retry: () => void loadActivities(), id: "open" }] : []),
  ];
  const reviewTasks = showReviews ? reviews.lessons.flatMap(lesson => {
    const match = lesson.reviewSkills?.find(item => kindFilter === "all" || item === kindFilter);
    if (!match) return [];
    return [{
      key: `lesson:${lesson.id}`,
      title: lesson.title,
      description: lesson.description,
      labels: kindFilter === "all" ? lesson.reviewSkills ?? [match] : [match],
      sortDate: lesson.updatedAt ?? lesson.createdAt,
      href: `${lessonHref(lesson.id)}?${new URLSearchParams({ skill: match, classId })}`,
      previewHref: undefined,
    }];
  }) : [];
  const openTasks = showOpen ? activities.filter(activity => kindFilter === "all" || activity.kind === kindFilter).map(activity => ({
    key: `assignment:${activity.activityId}`,
    title: activity.title,
    description: undefined,
    labels: [activity.kind],
    sortDate: activity.updatedAt,
    href: classroomAssignmentHref(classId, activity.activityId, { skill: activeSkill }),
    previewHref: classroomAssignmentHref(classId, activity.activityId, { skill: activeSkill, preview: true }),
  })) : [];
  const tasks = [...reviewTasks, ...openTasks].sort((a, b) => (Date.parse(b.sortDate ?? "") || 0) - (Date.parse(a.sortDate ?? "") || 0));
  const totalPages = Math.max(1, Math.ceil(tasks.length / ASSIGNMENTS_PER_PAGE));
  const visiblePage = Math.min(page, totalPages);
  const start = (visiblePage - 1) * ASSIGNMENTS_PER_PAGE;
  const selectSkill = (skill: AssignmentFilter) => {
    if (skill === kindFilter) return;
    setKindFilter(skill);
    setPage(1);
  };

  return (
    <section id="open-activities" className="classroom-flow classroom-assignments" aria-labelledby="assigned-work-heading">
      <div className="classroom-toolbar classroom-directory-heading">
        <h2 id="assigned-work-heading">{t("Bài giáo viên giao", "Assigned to your class")}</h2>
      </div>
      <div className="classroom-skills" role="group" aria-label={t("Lọc theo kỹ năng", "Filter by skill")}>
        <button type="button" aria-pressed={kindFilter === "all"} onClick={() => selectSkill("all")}><AppIcon name="menu" size={18} />{t("Tất cả", "All")}</button>
        {(Object.keys(skills) as (keyof typeof skills)[]).map(key => (
          <button key={key} type="button" aria-pressed={kindFilter === key} onClick={() => selectSkill(key)}>
            <AppIcon name={skills[key].icon} size={18} />{skills[key].label}
          </button>
        ))}
      </div>

      {errors.map(error => <div key={error.id} className="classroom-message classroom-toolbar" role="alert">
        <span>{error.message}</span>
        <button type="button" className="classroom-text-link" onClick={error.retry}>{t("Thử lại", "Try again")}</button>
      </div>)}

      {loading ? (
        <SkeletonStatus label={t("Đang tải bài ôn tập…", "Loading assignments…")}>
          <div className="classroom-list"><SkeletonBlock className="h-24 w-full rounded-2xl" /><SkeletonBlock className="h-24 w-full rounded-2xl" /></div>
        </SkeletonStatus>
      ) : tasks.length ? (
        <ul className="classroom-list">
          {tasks.slice(start, start + ASSIGNMENTS_PER_PAGE).map(task => {
            const skill = skills[task.labels[0]!];
            return <li key={task.key} className="classroom-assignment">
              <span aria-hidden="true" className="classroom-assignment-icon"><AppIcon name={skill.icon} size={23} /></span>
              <div className="classroom-assignment-copy">
                <p>{task.labels.map(label => skills[label].label).join(" · ")}</p>
                <h3>{task.title}</h3>
                {task.description && <span className="line-clamp-2">{task.description}</span>}
              </div>
              <div className="classroom-assignment-actions">
                {task.previewHref && (
                  <Link href={task.previewHref} className="classroom-text-link" aria-label={t("Xem đề " + task.title, "Preview " + task.title)}>{t("Xem đề", "Preview")}</Link>
                )}
                <Link href={task.href} className="primary" aria-label={t("Làm bài " + task.title, "Start " + task.title)}>
                  {t("Làm bài", "Start")}<AppIcon name="next" size={18} />
                </Link>
              </div>
            </li>;
          })}
        </ul>
      ) : !errors.length && (
        <div className="classroom-empty">
          <AppIcon name="book" size={28} />
          <h3>{kindFilter === "all" ? t("Chưa có bài được giao", "No assignments yet") : t("Chưa có bài ở kỹ năng này", "No assignments for this skill")}</h3>
          {kindFilter !== "all" && <button type="button" className="classroom-text-link" onClick={() => selectSkill("all")}>{t("Xem tất cả bài", "See all assignments")}<AppIcon name="next" size={16} /></button>}
        </div>
      )}
      {!loading && totalPages > 1 && <ListPagination
        label={t("Phân trang bài giáo viên giao", "Assignments pagination")}
        summary={t(`Trang ${visiblePage}/${totalPages} · ${tasks.length} bài được giao`, `Page ${visiblePage} of ${totalPages} · ${tasks.length} assignments`)}
        page={visiblePage}
        totalPages={totalPages}
        onPageChange={setPage}
      />}
    </section>
  );
}
