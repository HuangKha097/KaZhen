"use client";

import { useCallback, useEffect, useState } from "react";
import {
  fetchMyOpenSubmissions,
  fetchOpenSubmission,
  fetchOpenSubmissionHistory,
  formatOpenActivityError,
  type OpenAssessment,
  type OpenSubmissionDetail,
  type OpenSubmissionSummary,
} from "./open-activities-api";
import { SubmittedOpenWork } from "./submitted-open-work";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { Modal } from "./ui/modal";

export function StudentOpenHistory({
  getToken,
  embedded = false,
}: {
  getToken: () => Promise<string | null>;
  embedded?: boolean;
}) {
  const { t, locale } = useUi();
  const [rows, setRows] = useState<OpenSubmissionSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [detail, setDetail] = useState<OpenSubmissionDetail | null>(null);
  const [history, setHistory] = useState<
    (OpenSubmissionSummary & { publishedAssessments: OpenAssessment[] })[]
  >([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) return;
      const result = await fetchMyOpenSubmissions(token, page);
      setRows(result.data);
      setTotalPages(result.meta.totalPages || 1);
    } catch (e: any) {
      setError(formatOpenActivityError(e.code, e.message, locale));
    } finally {
      setLoading(false);
    }
  }, [getToken, page, locale]);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("kazhen:practice-completed", refresh);
    return () => window.removeEventListener("kazhen:practice-completed", refresh);
  }, [load]);

  const open = async (id: string) => {
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) return;
      const [submission, revisions] = await Promise.all([
        fetchOpenSubmission(token, id),
        fetchOpenSubmissionHistory(token, id),
      ]);
      setDetail(submission);
      setHistory(revisions);
    } catch (e: any) {
      setError(formatOpenActivityError(e.code, e.message, locale));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      className={
        embedded
          ? "space-y-4"
          : "rounded-2xl bg-white p-6 shadow-card border border-line space-y-4"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-mint/50 text-forest">
            <AppIcon name="progress" size={20} />
          </span>
          <div>
            <h3 className="text-base font-bold text-ink">
              {t("Bài đã nộp & phản hồi của giáo viên", "Submitted work & teacher feedback")}
            </h3>
            <p className="text-xs text-ink-muted">
              {t(
                "Tra cứu lịch sử các lượt nộp bài Nói / Viết và kết quả chấm Rubric.",
                "View your Speaking / Writing submission history and Rubric grading feedback."
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="secondary min-h-10 text-xs"
          disabled={loading}
          onClick={() => void load()}
        >
          <AppIcon name="refresh" size={16} />
          {t("Tải lại kết quả", "Refresh results")}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {!rows.length ? (
        <div className="rounded-xl border border-dashed border-line bg-canvas p-6 text-center">
          <p className="text-sm font-semibold text-ink">
            {loading
              ? t("Đang tải lịch sử bài nộp…", "Loading submission history…")
              : t("Bạn chưa nộp bài nói / viết nào.", "No speaking / writing submissions yet.")}
          </p>
          {!loading && (
            <p className="mt-1 text-xs text-ink-muted">
              {t(
                "Sau khi bạn hoàn thành và nộp bài tập mở trong lớp, biên nhận và phản hồi chấm điểm sẽ hiển thị tại đây.",
                "Once you submit an open assignment in class, receipts and teacher feedback will appear here."
              )}
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map((row) => (
            <div
              key={row.submissionId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas/60 p-3.5 transition hover:border-forest/40 hover:bg-white"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="badge bg-mint/60 text-forest text-xs font-bold">
                    {t("Lượt nộp", "Submission")} #{row.submissionRevision}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {new Date(row.submittedAt).toLocaleString(
                      locale === "vi" ? "vi-VN" : "en-US"
                    )}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-ink-muted">
                  ID: {row.submissionId.slice(-8)}
                </p>
              </div>
              <button
                type="button"
                className="secondary min-h-10 text-xs font-semibold"
                disabled={loading}
                onClick={() => void open(row.submissionId)}
              >
                <AppIcon name="book" size={16} />
                {t("Xem bài & phản hồi", "View work & feedback")}
              </button>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-line/60">
          <button
            type="button"
            className="secondary min-h-10 text-xs"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => p - 1)}
          >
            ← {t("Trang trước", "Previous")}
          </button>
          <span className="text-xs font-semibold text-ink-muted">
            {t("Trang", "Page")} {page} / {totalPages}
          </span>
          <button
            type="button"
            className="secondary min-h-10 text-xs"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("Trang sau", "Next")} →
          </button>
        </div>
      )}

      <Modal
        open={!!detail}
        onOpenChange={(opened) => {
          if (!opened) setDetail(null);
        }}
        title={t("Bài nộp & phản hồi của giáo viên", "Submission & teacher feedback")}
        subtitle={
          detail
            ? `${detail.versionSnapshot.title} · ${t("Lượt nộp", "Revision")} #${detail.submissionRevision}`
            : undefined
        }
        closeLabel={t("Đóng", "Close")}
        wide
      >
        {detail && (
          <div className="space-y-5">
            <SubmittedOpenWork submission={detail} getToken={getToken} />

            {detail.publishedAssessment ? (
              <div className="rounded-2xl border border-forest/25 bg-mint/20 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-forest/15 pb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-forest">
                      {t("Kết quả chấm điểm đã công bố", "Published Grading Result")}
                    </span>
                    <h4 className="text-lg font-extrabold text-ink mt-0.5">
                      {t("Đánh giá từ giáo viên", "Teacher Assessment")}
                    </h4>
                  </div>
                  <div className="rounded-xl bg-white px-4 py-2 border border-forest/20 text-right shadow-xs">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      {t("Tổng điểm", "Total Score")}
                    </span>
                    <span className="text-2xl font-extrabold text-forest tabular-nums">
                      {detail.publishedAssessment.displayTotal}
                    </span>
                    <span className="text-xs font-semibold text-ink-muted"> / 100</span>
                  </div>
                </div>

                {detail.publishedAssessment.overallFeedback && (
                  <div className="rounded-xl bg-white p-3.5 border border-line">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-1">
                      {t("Nhận xét chung", "Overall Feedback")}
                    </p>
                    <p className="text-sm text-ink whitespace-pre-wrap break-words leading-relaxed">
                      {detail.publishedAssessment.overallFeedback}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                    {t("Chi tiết theo tiêu chí Rubric", "Rubric Criteria Breakdown")}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {detail.publishedAssessment.criterionScores.map((s) => {
                      const crit = detail.versionSnapshot.rubric.find(
                        (c) => c.id === s.criterionId
                      );
                      return (
                        <div
                          key={s.criterionId}
                          className="rounded-xl bg-white p-3.5 border border-line space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-ink">
                              {crit?.name || s.criterionId}
                            </span>
                            <span className="badge bg-mint/60 text-forest text-xs font-bold">
                              {s.score} / {crit?.maxScore ?? "—"}
                            </span>
                          </div>
                          {s.feedback && (
                            <p className="text-xs text-ink-muted whitespace-pre-wrap break-words">
                              {s.feedback}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-center gap-3 text-sm text-amber-950">
                <AppIcon name="clock" size={20} />
                <span>
                  {t(
                    "Đã nộp thành công · Đang chờ giáo viên chấm điểm và công bố kết quả.",
                    "Submitted · Waiting for the teacher to grade and publish results."
                  )}
                </span>
              </div>
            )}

            {history.length > 0 && (
              <div className="space-y-3 border-t border-line pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {t(
                    "Lịch sử các lượt nộp & điểm đã công bố",
                    "Submission & published grade history"
                  )}
                </h4>
                <div className="space-y-2.5">
                  {history.map((revision) => (
                    <div
                      key={revision.submissionId}
                      className="rounded-xl border border-line bg-canvas p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          {t("Lượt nộp", "Submission")} #{revision.submissionRevision}
                        </span>
                        <button
                          type="button"
                          className="secondary min-h-9 text-xs py-1.5 px-3"
                          disabled={loading}
                          onClick={() => void open(revision.submissionId)}
                        >
                          {t("Xem lượt nộp", "View submission")} #{revision.submissionRevision}
                        </button>
                      </div>
                      {revision.publishedAssessments.map((a) => (
                        <div
                          key={a.assessmentId}
                          className="rounded-lg bg-white border border-line/80 p-3 text-xs space-y-1"
                        >
                          <p className="font-bold text-forest">
                            {t("Lần chấm", "Assessment")} #{a.assessmentRevision} ·{" "}
                            {a.displayTotal}/100{" "}
                            {a.publishedAt
                              ? `· ${new Date(a.publishedAt).toLocaleString(
                                  locale === "vi" ? "vi-VN" : "en-US"
                                )}`
                              : ""}
                          </p>
                          <p className="text-ink whitespace-pre-wrap break-words">
                            {a.overallFeedback}
                          </p>
                          {a.regradeReason && (
                            <p className="text-ink-muted whitespace-pre-wrap pt-1 border-t border-line/50">
                              <strong>{t("Lý do chấm lại:", "Regrade reason:")}</strong>{" "}
                              {a.regradeReason}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

