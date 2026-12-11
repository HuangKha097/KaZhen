"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { AudioPlayer } from "./audio-player";
import {
  fetchChallengeLeaderboard,
  formatChallengeError,
  formatVietnamDateTime,
  type LeaderboardItem,
  type LeaderboardResponse,
  type MyLeaderboardResult,
} from "./challenges-api";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import { TeacherScreen } from "./teacher/workspace-route";
import { Modal } from "./ui/modal";

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

interface ChallengeLeaderboardModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  challengeId: string;
  challengeTitle?: string;
  weekNumber?: number;
  year?: number;
  deadline?: string;
  isTeacher?: boolean;
}

export function ChallengeLeaderboardModal({
  open,
  onOpenChange,
  challengeId,
  challengeTitle,
  weekNumber,
  year,
  deadline,
  isTeacher = false,
}: ChallengeLeaderboardModalProps) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [activeTab, setActiveTab] = useState<"leaderboard" | "review">("leaderboard");
  const [page, setPage] = useState(1);

  const loadLeaderboard = useCallback(
    async (targetPage = 1) => {
      if (!challengeId) return;
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) throw new Error("AUTH_REQUIRED");
        const res = await fetchChallengeLeaderboard(token, challengeId, {
          page: targetPage,
          limit: 20,
        });
        setData(res);
        setPage(targetPage);
      } catch (err: any) {
        setData(null);
        setError(
          formatChallengeError(err?.code || "ERROR", err?.message || "", locale)
        );
      } finally {
        setLoading(false);
      }
    },
    [challengeId, getToken, locale]
  );

  useEffect(() => {
    if (open && challengeId) {
      void loadLeaderboard(1);
      setActiveTab("leaderboard");
    } else {
      setData(null);
      setError(null);
      setPage(1);
    }
  }, [open, challengeId, loadLeaderboard]);

  const modalTitle =
    challengeTitle ||
    (weekNumber && year
      ? t(`Thử thách Tuần ${weekNumber} / ${year}`, `Week ${weekNumber} / ${year} Challenge`)
      : t("Bảng xếp hạng & Kết quả", "Leaderboard & Results"));

  const LeaderboardSurface = isTeacher ? TeacherScreen : Modal;
  return (
    <LeaderboardSurface
      open={open}
      onOpenChange={onOpenChange}
      title={modalTitle}
      closeLabel={t("Đóng", "Close")}
      wide
    >
      <div className="space-y-6">
        {loading && !data && (
          <div className="py-8">
            <LoadingState label={t("Đang tải bảng xếp hạng & kết quả…", "Loading leaderboard & results…")} />
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-xs text-red-900 sm:text-sm">
            <div className="flex items-start gap-3">
              <span className="text-xl" aria-hidden="true"><AppIcon name="warning" size={16} /></span>
              <div className="space-y-2">
                <p className="font-bold">{t("Không thể tải thông tin bảng xếp hạng", "Could not load leaderboard")}</p>
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => loadLeaderboard(page)}
                  className="rounded-xl border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 shadow-xs hover:bg-red-50"
                >
                  {t("Thử lại", "Retry")}
                </button>
              </div>
            </div>
          </div>
        )}

        {data && data.status === "pending_deadline" && (
          <div className="space-y-5 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-amber-50/40 p-6 shadow-xs">
            <div className="flex items-start gap-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-900 shadow-xs">
                <AppIcon name="clock" size={24} />
              </span>
              <div className="space-y-1">
                <span className="badge bg-amber-100 text-amber-900 font-bold text-xs">
                  <AppIcon name="hourglass" size={16} /> {t("Đang chờ thời điểm công bố", "Pending Publication")}
                </span>
                <h3 className="text-base font-bold text-ink sm:text-lg">
                  {t("Kết quả & Bảng xếp hạng đang được bảo mật", "Results & Leaderboard Are Securely Protected")}
                </h3>
                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                  {t(
                    "Theo quy chế bảo mật đề thi, toàn bộ điểm số, thứ hạng và lời giải chi tiết sẽ được tự động công bố cho cả lớp sau thời hạn nộp bài.",
                    "Under examination rules, all scores, rankings, and detailed explanations are automatically published after the submission deadline."
                  )}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("Thời điểm công bố dự kiến", "Scheduled Publication Time")}
                </p>
                <p className="mt-1 text-sm font-bold text-forest">
                  {formatVietnamDateTime(data.publishAt || data.deadline, locale)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-white p-3.5 shadow-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("Quy chế thi đua", "Competition Rule")}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {t(
                    "Nộp đúng hạn nhận ngay 10 XP & streak. Điểm số và thứ hạng tính sau deadline.",
                    "On-time submission earns 10 XP & streak. Score and ranking published after deadline."
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        {data && data.status === "published" && (
          <div className="space-y-5">
            {/* TABS NAVIGATION */}
            <div className="flex border-b border-line">
              <button
                type="button"
                onClick={() => setActiveTab("leaderboard")}
                className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs sm:text-sm font-bold transition-colors ${
                  activeTab === "leaderboard"
                    ? "border-forest text-forest"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                <AppIcon name="trophy" size={18} />
                <span>{t("Bảng xếp hạng lớp", "Class Leaderboard")}</span>
                <span className="badge bg-mint/50 text-forest text-[11px] font-bold">
                  {data.totalSubmissions}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("review")}
                className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs sm:text-sm font-bold transition-colors ${
                  activeTab === "review"
                    ? "border-forest text-forest"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                <AppIcon name="book" size={18} />
                <span>
                  {isTeacher
                    ? t("Đề thi & Lời giải", "Questions & Explanations")
                    : t("Kết quả & Lời giải của bạn", "My Result & Explanations")}
                </span>
              </button>
            </div>

            {/* TAB 1: CLASS LEADERBOARD */}
            {activeTab === "leaderboard" && (
              <div className="space-y-4">
                {/* MY RESULT HIGHLIGHT CARD (if student submitted) */}
                {data.myResult && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-forest/30 bg-mint/20 p-4 shadow-xs">
                    <div className="flex items-center gap-3">
                      <span className="grid size-12 place-items-center rounded-2xl bg-white text-forest shadow-xs font-black text-lg">
                        #{data.myResult.rank}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-forest uppercase tracking-wider">
                            {t("Thành tích của bạn", "Your Performance")}
                          </span>
                          <span className="badge bg-mint text-forest font-bold text-[10px]">
                            {t("Đã ghi nhận", "Recorded")}
                          </span>
                        </div>
                        <p className="text-base font-bold text-ink">
                          {data.myResult.displayName}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs sm:text-sm">
                      <div>
                        <p className="text-[11px] font-semibold text-ink-muted">{t("Điểm số", "Score")}</p>
                        <p className="text-base font-black text-forest tabular-nums">
                          {data.myResult.score.toFixed(2)} / 100
                        </p>
                      </div>
                      <div className="h-8 w-px bg-line/80" />
                      <div>
                        <p className="text-[11px] font-semibold text-ink-muted">{t("Thời gian", "Time")}</p>
                        <p className="text-base font-bold text-ink tabular-nums">
                          {formatDuration(data.myResult.durationSeconds)}
                        </p>
                      </div>
                      <div className="h-8 w-px bg-line/80" />
                      <div>
                        <p className="text-[11px] font-semibold text-ink-muted">{t("Đúng", "Correct")}</p>
                        <p className="text-base font-bold text-emerald-800 tabular-nums">
                          {data.myResult.correctCount}/{data.myResult.totalQuestions}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* LEADERBOARD TABLE */}
                <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="border-b border-line bg-canvas/70 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                        <tr>
                          <th scope="col" className="px-4 py-3 text-center w-16">
                            {t("Hạng", "Rank")}
                          </th>
                          <th scope="col" className="px-4 py-3">
                            {t("Học sinh", "Student")}
                          </th>
                          <th scope="col" className="px-4 py-3 text-right">
                            {t("Điểm (Thang 100)", "Score (/100)")}
                          </th>
                          <th scope="col" className="px-4 py-3 text-right">
                            {t("Thời gian", "Duration")}
                          </th>
                          <th scope="col" className="px-4 py-3 text-right hidden sm:table-cell">
                            {t("Thời điểm nộp", "Submitted at")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {data.items.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-xs text-ink-muted">
                              {t("Chưa có bài nộp nào trong lớp cho thử thách này.", "No submissions found for this challenge.")}
                            </td>
                          </tr>
                        ) : (
                          data.items.map((item, idx) => {
                            const isFirst = item.rank === 1;
                            const isSecond = item.rank === 2;
                            const isThird = item.rank === 3;

                            return (
                              <tr
                                key={`${item.rank}-${idx}-${item.submittedAt}`}
                                className={`transition-colors ${
                                  item.isMe
                                    ? "bg-mint/30 font-semibold text-forest"
                                    : "hover:bg-canvas/50 text-ink"
                                }`}
                              >
                                <td className="px-4 py-3 text-center">
                                  {isFirst ? (
                                    <span
                                      className="inline-flex items-center justify-center rounded-xl bg-amber-100 px-2 py-0.5 font-black text-amber-950 shadow-2xs border border-amber-200"
                                      title={t("Hạng 1 (Đồng hạng 1, 1, 3 nếu bằng điểm & thời gian)", "Rank 1")}
                                    >
                                      <AppIcon name="medal" size={16} /> 1
                                    </span>
                                  ) : isSecond ? (
                                    <span
                                      className="inline-flex items-center justify-center rounded-xl bg-slate-200 px-2 py-0.5 font-bold text-slate-800 shadow-2xs border border-slate-300"
                                      title={t("Hạng 2", "Rank 2")}
                                    >
                                      <AppIcon name="medal" size={16} /> 2
                                    </span>
                                  ) : isThird ? (
                                    <span
                                      className="inline-flex items-center justify-center rounded-xl bg-amber-700/15 px-2 py-0.5 font-bold text-amber-900 shadow-2xs border border-amber-600/30"
                                      title={t("Hạng 3", "Rank 3")}
                                    >
                                      <AppIcon name="medal" size={16} /> 3
                                    </span>
                                  ) : (
                                    <span className="font-bold text-ink-muted">
                                      #{item.rank}
                                    </span>
                                  )}
                                </td>

                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold">
                                      {item.displayName || t("Học viên", "Student")}
                                    </span>
                                    {item.isMe && (
                                      <span className="badge bg-mint text-forest font-bold text-[10px]">
                                        {t("Bạn", "You")}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td className="px-4 py-3 text-right font-black tabular-nums">
                                  {item.score.toFixed(2)}
                                </td>

                                <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                                  {formatDuration(item.durationSeconds)}
                                </td>

                                <td className="px-4 py-3 text-right tabular-nums text-ink-muted text-xs hidden sm:table-cell">
                                  {formatVietnamDateTime(item.submittedAt, locale)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* PAGINATION CONTROLS */}
                  {data.pagination.totalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs">
                      <span className="text-ink-muted">
                        {t(
                          `Trang ${data.pagination.page} / ${data.pagination.totalPages} (Tổng ${data.pagination.total} bài nộp)`,
                          `Page ${data.pagination.page} of ${data.pagination.totalPages} (${data.pagination.total} total submissions)`
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={data.pagination.page <= 1 || loading}
                          onClick={() => loadLeaderboard(data.pagination.page - 1)}
                          className="rounded-xl border border-line bg-white px-3 py-1.5 font-semibold text-ink shadow-xs hover:bg-canvas disabled:opacity-50"
                        >
                          <AppIcon name="back" size={16} /> {t("Trước", "Prev")}
                        </button>
                        <button
                          type="button"
                          disabled={
                            data.pagination.page >= data.pagination.totalPages ||
                            loading
                          }
                          onClick={() => loadLeaderboard(data.pagination.page + 1)}
                          className="rounded-xl border border-line bg-white px-3 py-1.5 font-semibold text-ink shadow-xs hover:bg-canvas disabled:opacity-50"
                        >
                          {t("Sau", "Next")} <AppIcon name="next" size={16} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* RULES & PRIVACY FOOTER NOTICES (BR-04, BR-08, AC-08) */}
                <div className="rounded-xl border border-line/70 bg-canvas/50 p-3.5 text-xs text-ink-muted space-y-1">
                  <p>
                    <strong className="text-ink">{t("Quy tắc xếp hạng:", "Ranking rules:")}</strong>{" "}
                    {t(
                      "Xếp theo điểm thô chưa làm tròn (giảm dần) và thời gian hoàn thành (tăng dần). Bằng cả hai được tính đồng hạng theo chuẩn 1, 1, 3.",
                      "Ranked by unrounded raw score (descending) and completion duration (ascending). Ties share the same rank e.g. 1, 1, 3."
                    )}
                  </p>
                  <p>
                    <strong className="text-ink">{t("Bảo mật danh tính:", "Identity privacy:")}</strong>{" "}
                    {t(
                      "Chỉ hiển thị tên công khai, điểm số, thời gian và thứ hạng. Email và thông tin xác thực hoàn toàn được bảo mật.",
                      "Only public display names, scores, durations, and ranks are displayed. Emails and credentials are fully protected."
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* TAB 2: MY RESULT & QUESTIONS REVIEW */}
            {activeTab === "review" && (
              <div className="space-y-6">
                {!data.myResult && !isTeacher && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs sm:text-sm text-amber-950">
                    <p className="font-bold">
                      {t("Bạn chưa hoàn thành bài thi trước hạn", "You did not submit an attempt before the deadline")}
                    </p>
                    <p className="mt-1 text-ink-muted">
                      {t(
                        "Không có điểm số và thứ hạng được ghi nhận cho tuần này. Tuy nhiên, bạn vẫn có thể xem bộ câu hỏi và lời giải chi tiết bên dưới để ôn tập kiến thức.",
                        "No score or ranking was recorded for this week. However, you can review the questions and detailed explanations below."
                      )}
                    </p>
                  </div>
                )}

                {/* QUESTIONS LIST */}
                <div className="space-y-6">
                  {data.questions && data.questions.length > 0 ? (
                    data.questions.map((q, idx) => {
                      const studentAnswer = data.myResult?.answers?.find(
                        (a) => a.questionId === q.questionId
                      );

                      return (
                        <div
                          key={q.questionId}
                          className="rounded-2xl border border-line bg-white p-5 shadow-xs space-y-4"
                        >
                          <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-3">
                            <span className="badge bg-mint text-forest font-bold text-xs">
                              {t(`Câu ${idx + 1}`, `Question ${idx + 1}`)}
                            </span>

                            {studentAnswer && (
                              <span
                                className={`badge font-bold text-xs ${
                                  studentAnswer.isCorrect
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-red-100 text-red-800"
                                }`}
                              >
                                <AppIcon name={studentAnswer.isCorrect ? "check" : "close"} size={14} />
                                {studentAnswer.isCorrect ? t("Chính xác (+1)", "Correct (+1)") : t("Chưa đúng (0)", "Incorrect (0)")}
                              </span>
                            )}
                          </div>

                          {/* Prompt */}
                          <div className="space-y-2">
                            <p className="text-base sm:text-lg font-bold text-ink leading-relaxed">
                              {q.prompt}
                            </p>
                            {q.audioAssetId && (
                              <div className="pt-1">
                                <AudioPlayer assetId={q.audioAssetId} />
                              </div>
                            )}
                          </div>

                          {/* Options */}
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt, optIdx) => {
                              const isCorrectOption = q.correctIndex === optIdx;
                              const isStudentSelected =
                                studentAnswer?.selectedIndex === optIdx;

                              let cardStyle =
                                "border-line bg-white hover:bg-canvas/50 text-ink";
                              let badge = null;

                              if (isCorrectOption && isStudentSelected) {
                                cardStyle =
                                  "border-emerald-500 bg-emerald-50/80 text-emerald-950 font-bold ring-1 ring-emerald-500";
                                badge = (
                                  <span className="badge bg-emerald-200/90 text-emerald-900 text-[10px] font-bold">
                                    <AppIcon name="check" size={16} /> {t("Bạn chọn đúng", "Your correct answer")}
                                  </span>
                                );
                              } else if (isCorrectOption) {
                                cardStyle =
                                  "border-emerald-500 bg-emerald-50/60 text-emerald-950 font-bold";
                                badge = (
                                  <span className="badge bg-emerald-200/80 text-emerald-900 text-[10px] font-bold">
                                    <AppIcon name="check" size={16} /> {t("Đáp án đúng", "Correct answer")}
                                  </span>
                                );
                              } else if (isStudentSelected) {
                                cardStyle =
                                  "border-red-400 bg-red-50 text-red-950 font-bold";
                                badge = (
                                  <span className="badge bg-red-200 text-red-900 text-[10px] font-bold">
                                    <AppIcon name="close" size={16} /> {t("Lựa chọn của bạn", "Your choice")}
                                  </span>
                                );
                              }

                              return (
                                <div
                                  key={optIdx}
                                  className={`flex items-center justify-between rounded-xl border p-3.5 text-xs sm:text-sm transition-all ${cardStyle}`}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-black/5 font-bold">
                                      {OPTION_LETTERS[optIdx] || optIdx + 1}
                                    </span>
                                    <span>{opt}</span>
                                  </div>
                                  {badge}
                                </div>
                              );
                            })}
                          </div>

                          {/* Teacher's Explanation */}
                          {q.explanation && (
                            <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 text-xs sm:text-sm text-ink leading-relaxed">
                              <p className="font-bold text-amber-950 flex items-center gap-1.5 mb-1">
                                <AppIcon name="idea" size={16} />
                                <span>{t("Lời giải chi tiết của giáo viên:", "Teacher's explanation:")}</span>
                              </p>
                              <p className="text-ink-muted pl-5">{q.explanation}</p>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="rounded-xl border border-dashed border-line p-8 text-center text-xs text-ink-muted">
                      {t("Không tìm thấy dữ liệu câu hỏi cho thử thách này.", "No questions available for this challenge.")}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </LeaderboardSurface>
  );
}
