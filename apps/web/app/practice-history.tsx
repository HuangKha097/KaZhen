"use client";

import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchStudentProgress, listPracticeAttempts, type ListAttemptsResponse, type StudentProgress } from "./practice-api";
import { LatestRequest } from "./latest-request";
import { practiceHref } from "./practice-route";
import { ACTIVITY_KINDS, isActivityKind } from "./activity-kinds";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import { ListPagination } from "./ui/list-pagination";
import { useUi } from "./ui-provider";
import "./classroom.css";

type HistoryFilter = "all" | "in_progress" | "completed";
const ATTEMPTS_PER_PAGE = 10;

export function PracticeHistory() {
  const { userId, isLoaded, getToken } = useAuth();
  const { t } = useUi();
  return <section className="classroom-flow">
    <Link href="/" className="classroom-text-link w-fit"><AppIcon name="back" size={17} /> {t("Về bài học", "Back to lessons")}</Link>
    <header className="classroom-page-title">
      <h1>{t("Lịch sử luyện tập", "Practice history")}</h1>
      <p>{t("Xem kết quả hoặc tiếp tục lượt luyện đang làm dở.", "View results or resume an unfinished attempt.")}</p>
    </header>
    {!isLoaded ? <LoadingState label={t("Đang tải…", "Loading…")} />
      : userId ? <HistoryList key={userId} getToken={getToken} />
      : <Link href="/sign-in" className="primary w-fit">{t("Đăng nhập để xem lịch sử", "Sign in to view your history")}</Link>}
  </section>;
}

function HistoryList({ getToken }: { getToken: () => Promise<string | null> }) {
  const { t, locale } = useUi();
  const [result, setResult] = useState<ListAttemptsResponse | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [progressError, setProgressError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const attemptsRequests = useRef(new LatestRequest()).current;
  const progressRequests = useRef(new LatestRequest()).current;

  const loadAttempts = useCallback(async (nextPage: number, nextFilter: HistoryFilter) => {
    const id = attemptsRequests.begin();
    setLoading(true);
    setFailedPage(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Session expired");
      if (!attemptsRequests.isCurrent(id)) return;
      const status = nextFilter === "all" ? undefined : nextFilter;
      let response = await listPracticeAttempts(token, { page: nextPage, limit: ATTEMPTS_PER_PAGE, status });
      while (attemptsRequests.isCurrent(id) && response.meta.page > Math.max(1, response.meta.totalPages)) {
        nextPage = Math.max(1, response.meta.totalPages);
        response = await listPracticeAttempts(token, { page: nextPage, limit: ATTEMPTS_PER_PAGE, status });
      }
      if (attemptsRequests.isCurrent(id)) setResult(response);
    } catch {
      if (attemptsRequests.isCurrent(id)) setFailedPage(nextPage);
    } finally {
      if (attemptsRequests.isCurrent(id)) setLoading(false);
    }
  }, [attemptsRequests, getToken]);

  const loadProgress = useCallback(async () => {
    const id = progressRequests.begin();
    setProgressError(false);
    try {
      const token = await getToken();
      if (!token) throw new Error("Session expired");
      if (!progressRequests.isCurrent(id)) return;
      const data = await fetchStudentProgress(token);
      if (progressRequests.isCurrent(id)) setProgress(data);
    } catch {
      if (progressRequests.isCurrent(id)) setProgressError(true);
    }
  }, [getToken, progressRequests]);

  useEffect(() => {
    void loadAttempts(1, filter);
    return () => attemptsRequests.invalidate();
  }, [attemptsRequests, filter, loadAttempts]);

  useEffect(() => {
    void loadProgress();
    return () => progressRequests.invalidate();
  }, [loadProgress, progressRequests]);

  const selectFilter = (nextFilter: HistoryFilter) => {
    if (filter === nextFilter) return;
    attemptsRequests.invalidate();
    setFilter(nextFilter);
    setResult(null);
    setFailedPage(null);
    setLoading(true);
  };

  const meta = result?.meta;
  const attempts = result?.data ?? [];
  const filters = [["all", t("Tất cả", "All")], ["in_progress", t("Đang làm dở", "In progress")],
    ["completed", t("Đã hoàn thành", "Completed")]] as const;
  return <div className="surface space-y-4 p-4 sm:p-6">
    {progress && <div className="grid gap-3 rounded-2xl border border-line bg-canvas p-4 text-sm sm:grid-cols-3" aria-label={t("Tiến độ của tôi", "My progress")}>
      <div><span className="block text-xs text-ink-muted">{t("Tổng XP", "Total XP")}</span><strong className="text-lg text-forest">{progress.totalXp === undefined ? "—" : `${progress.totalXp} XP`}</strong></div>
      <div><span className="block text-xs text-ink-muted">{t("Streak hiện tại", "Current streak")}</span><strong className="text-lg text-forest">{progress.currentStreak} {t("ngày", "days")}</strong></div>
      <div><span className="block text-xs text-ink-muted">{t("Hôm nay", "Today")}</span><strong className="text-lg">{progress.hasCompletedToday ? t("Đã luyện", "Completed") : t("Cần luyện", "Practice needed")}</strong></div>
      <p className="border-t border-line pt-1 text-xs text-ink-muted sm:col-span-3">{progress.weekProtectionUsed ? t(`Đã bảo vệ ngày ${progress.weekProtectedDate} trong tuần này`, `Protected ${progress.weekProtectedDate} this week`) : t("Chưa dùng ngày bảo vệ tuần này", "Weekly protection unused")}</p>
    </div>}
    {progressError && <p className="text-sm text-amber-800">{t("Chưa tải được XP và streak.", "Could not load XP and streak.")}{" "}
      <button type="button" className="font-bold underline" onClick={() => void loadProgress()}>{t("Thử lại", "Retry")}</button></p>}
    <div className="ux-filter-pills" role="group" aria-label={t("Lọc trạng thái lượt luyện", "Filter attempt status")}>
      {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => selectFilter(key)} className="ux-pill">
        {label}
      </button>)}
    </div>
    {attempts.length > 0 && <ul className="grid gap-3" aria-busy={loading}>
      {attempts.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-canvas p-4">
        <div>
          <Link href={`/lessons/${item.lessonId}`} className="font-extrabold hover:text-forest hover:underline">{item.lessonTitle}</Link>
          <p className="text-xs text-ink-muted">
            {item.activityTitle} · {isActivityKind(item.activityType) ? t(ACTIVITY_KINDS[item.activityType].vi, ACTIVITY_KINDS[item.activityType].en) : t("Luyện tập", "Practice")} · {new Date(item.createdAt).toLocaleDateString(locale)}
            {item.scope === "class" ? ` · ${t("Lớp học", "Class")}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm">
            {item.activityType !== "flashcard" && <p className="font-bold text-forest">{item.scoreFormatted ? `${item.scoreFormatted} / 100` : t("Chưa có điểm", "No score")}</p>}
            <p className="text-xs text-ink-muted">{item.status === "completed" ? t("Đã hoàn thành", "Completed") : item.status === "abandoned" ? t("Đã bỏ dở", "Abandoned") : t("Đang làm", "In progress")}</p>
          </div>
          {item.contentRestricted ? <span className="badge bg-lavender text-ink-muted"><AppIcon name="lock" size={16} /> {t("Lớp đã rời", "Left class")}</span>
            : item.status !== "abandoned" && <Link href={practiceHref(item.activityId, item.lessonId, item.id)} target="_blank" rel="noopener noreferrer" className="primary rounded-full">
              {item.status === "in_progress" ? t("Tiếp tục", "Resume") : t("Xem kết quả", "View result")} <AppIcon name="next" size={16} />
            </Link>}
        </div>
      </li>)}
    </ul>}
    {loading ? <LoadingState label={t("Đang tải lịch sử luyện tập…", "Loading practice history…")} />
      : failedPage !== null ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-800">
        {t("Không tải được lịch sử luyện tập.", "Could not load practice history.")}
        <button type="button" className="secondary" onClick={() => void loadAttempts(failedPage, filter)}>{t("Thử lại", "Retry")}</button>
      </div> : !attempts.length ? <p className="py-5 text-center text-sm text-ink-muted">{t("Không có lượt luyện tập nào trong mục này.", "No attempts found in this view.")}</p> : null}
    {meta && meta.totalPages > 1 && <ListPagination
      label={t("Phân trang lịch sử luyện tập", "Practice history pagination")}
      summary={t(`Trang ${meta.page}/${meta.totalPages} · ${meta.total} lượt luyện tập`, `Page ${meta.page} of ${meta.totalPages} · ${meta.total} attempts`)}
      page={meta.page}
      totalPages={meta.totalPages}
      disabled={loading}
      onPageChange={page => { if (page !== meta.page) void loadAttempts(page, filter); }}
    />}
  </div>;
}
