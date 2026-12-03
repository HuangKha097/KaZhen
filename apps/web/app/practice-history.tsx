"use client";

import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchStudentProgress, listPracticeAttempts, type PracticeAttemptSummary, type StudentProgress } from "./practice-api";
import { practiceHref } from "./practice-route";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import "./classroom.css";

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
  const [attempts, setAttempts] = useState<PracticeAttemptSummary[]>([]);
  const [filter, setFilter] = useState<"all" | "in_progress" | "completed">("all");
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [progressError, setProgressError] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const request = useRef(0);

  const load = useCallback(async (nextPage = 1) => {
    const id = ++request.current;
    setLoading(true);
    setFailedPage(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Session expired");
      const result = await listPracticeAttempts(token, { page: nextPage, limit: 20 });
      if (id !== request.current) return;
      setAttempts(previous => nextPage === 1 ? result.data : [...previous, ...result.data]);
      setPage(nextPage);
      setTotalPages(result.meta.totalPages);
      if (nextPage === 1) {
        try {
          const data = await fetchStudentProgress(token);
          if (id === request.current) { setProgress(data); setProgressError(false); }
        } catch {
          if (id === request.current) { setProgress(null); setProgressError(true); }
        }
      }
    } catch {
      if (id === request.current) setFailedPage(nextPage);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);

  const visible = attempts.filter(item => filter === "all" || item.status === filter);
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
      <button type="button" className="font-bold underline" disabled={loading} onClick={() => void load()}>{t("Thử lại", "Retry")}</button></p>}
    {attempts.length > 0 && <div className="ux-filter-pills" role="group" aria-label={t("Lọc trạng thái lượt luyện", "Filter attempt status")}>
      {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className="ux-pill">
        {label} ({key === "all" ? attempts.length : attempts.filter(item => item.status === key).length})
      </button>)}
    </div>}
    <ul className="grid gap-3">
      {visible.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-canvas p-4">
        <div>
          <Link href={`/lessons/${item.lessonId}`} className="font-extrabold hover:text-forest hover:underline">{item.lessonTitle}</Link>
          <p className="text-xs text-ink-muted">
            {item.activityTitle} · {item.activityType === "matching" ? t("Ghép thẻ", "Matching") : t("Trắc nghiệm", "Quiz")} · {new Date(item.createdAt).toLocaleDateString(locale)}
            {item.scope === "class" ? ` · ${t("Lớp học", "Class")}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm">
            <p className="font-bold text-forest">{item.scoreFormatted ? `${item.scoreFormatted} / 100` : t("Chưa có điểm", "No score")}</p>
            <p className="text-xs text-ink-muted">{item.status === "completed" ? t("Đã hoàn thành", "Completed") : item.status === "abandoned" ? t("Đã bỏ dở", "Abandoned") : t("Đang làm", "In progress")}</p>
          </div>
          {item.contentRestricted ? <span className="badge bg-lavender text-ink-muted"><AppIcon name="lock" size={16} /> {t("Lớp đã rời", "Left class")}</span>
            : item.status !== "abandoned" && <Link href={practiceHref(item.activityId, item.lessonId, item.id)} target="_blank" rel="noopener noreferrer" className="primary rounded-full">
              {item.status === "in_progress" ? t("Tiếp tục", "Resume") : t("Xem kết quả", "View result")} <AppIcon name="next" size={16} />
            </Link>}
        </div>
      </li>)}
    </ul>
    {loading ? <LoadingState label={t("Đang tải lịch sử luyện tập…", "Loading practice history…")} />
      : failedPage !== null ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-800">
        {t("Không tải được lịch sử luyện tập.", "Could not load practice history.")}
        <button type="button" className="secondary" onClick={() => void load(failedPage)}>{t("Thử lại", "Retry")}</button>
      </div> : !visible.length ? <p className="py-5 text-center text-sm text-ink-muted">{t("Không có lượt luyện tập nào trong mục này.", "No attempts found in this view.")}</p> : null}
    {!loading && failedPage === null && page < totalPages && <button type="button" className="secondary" onClick={() => void load(page + 1)}>{t("Xem thêm lượt", "Load more attempts")}</button>}
  </div>;
}
