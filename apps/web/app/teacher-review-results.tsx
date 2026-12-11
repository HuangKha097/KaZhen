"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { fetchClassReviewResults } from "./practice-api";
import { useUi } from "./ui-provider";
import { TeacherScreen } from "./teacher/workspace-route";
import { LoadingState } from "./ui/loading-state";
import { AppIcon } from "./ui/app-icon";

export function TeacherReviewResults({ lesson, onClose }: { lesson: { id: string; title: string }; onClose: () => void }) {
  const { t, locale } = useUi();
  const { getToken } = useAuth();
  const [page, setPage] = useState(1);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof fetchClassReviewResults>> | "error" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        controller.signal.throwIfAborted();
        if (!token) throw new Error("Session expired");
        const data = await fetchClassReviewResults(token, lesson.id, page, controller.signal);
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setResult("error");
      }
    })();
    return () => controller.abort();
  }, [lesson.id, page, attempt, getToken]);

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  const score = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const changePage = (value: number) => { setResult(null); setPage(value); };
  return (
    <TeacherScreen open onOpenChange={open => { if (!open) onClose(); }} title={t("Kết quả ôn tập của lớp", "Class assignment results")} subtitle={lesson.title} closeLabel={t("Đóng", "Close")} wide>
      {!result ? <LoadingState label={t("Đang tải kết quả…", "Loading results…")} /> : result === "error" ? (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-red-800">{t("Không tải được kết quả ôn tập.", "Unable to load the assignment results.")}</p>
          <button type="button" className="secondary" onClick={() => { setResult(null); retry(value => value + 1); }}>{t("Thử lại", "Try again")}</button>
        </div>
      ) : result.data.length ? (
        <ul className="divide-y divide-line">
          {result.data.map(row => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-bold">{row.displayName || t("Học viên", "Learner")}</p>
                <p className="text-sm text-ink-muted">{row.activityTitle} · v{row.version}</p>
                {row.completedAt && <time dateTime={row.completedAt} className="text-xs text-ink-muted">{date.format(new Date(row.completedAt))}</time>}
              </div>
              <strong className="badge bg-peach tabular-nums text-forest">{row.score === null ? "—" : `${score.format(row.score)} / 100`}</strong>
            </li>
          ))}
        </ul>
      ) : <p className="py-5 text-center text-sm text-ink-muted">{t("Chưa có học viên hoàn thành bài này.", "No students have completed this assignment yet.")}</p>}
      {result && result !== "error" && result.meta.totalPages > 1 && (
        <nav aria-label={t("Phân trang kết quả", "Results pagination")} className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}><AppIcon name="previous" size={16} /> {t("Trước", "Previous")}</button>
          <span className="text-sm">{page} / {result.meta.totalPages}</span>
          <button type="button" className="secondary" disabled={page >= result.meta.totalPages} onClick={() => changePage(page + 1)}>{t("Sau", "Next")} <AppIcon name="forward" size={16} /></button>
        </nav>
      )}
    </TeacherScreen>
  );
}
