"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AudioPlayer } from "./audio-player";
import {
  fetchChallengeAttempt,
  fetchCurrentChallenge,
  formatChallengeError,
  formatVietnamDateTime,
  saveChallengeAnswers,
  startChallengeAttempt,
  submitChallengeAttempt,
  type StudentAttempt,
  type StudentAttemptAnswer,
  type StudentChallenge,
  type StudentChallengeQuestion,
  type SubmitChallengeResponse,
} from "./challenges-api";
import { fetchStudentMemberships, type StudentMembership } from "./classes-api";
import { ChallengeLeaderboardModal } from "./challenge-leaderboard";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import { Modal } from "./ui/modal";
import { createChallengeSubmission } from "./challenge-submission";
import { createChallengeAutosave } from "./challenge-autosave";

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function StudentChallengesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale, profile } = useUi();

  const [classes, setClasses] = useState<StudentMembership[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [loadingClasses, setLoadingClasses] = useState(false);

  const [currentChallenge, setCurrentChallenge] = useState<StudentChallenge | null>(null);
  const [challengeAttempt, setChallengeAttempt] = useState<StudentAttempt | null>(null);
  const [loadingChallenge, setLoadingChallenge] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);

  // Modal states
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [submitResult, setSubmitResult] = useState<SubmitChallengeResponse | null>(null);
  const [startingAttempt, setStartingAttempt] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);

  // Load student approved classes
  const loadApprovedClasses = useCallback(async () => {
    if (!userId) return;
    setLoadingClasses(true);
    try {
      const token = await getToken();
      if (!token) return;
      const list = await fetchStudentMemberships(token);
      const approved = list.filter((m) => m.status === "approved");
      setClasses(approved);
      if (approved.length > 0 && !selectedClassId) {
        setSelectedClassId(approved[0]!.classId);
      }
    } catch {
      // silent fallback
    } finally {
      setLoadingClasses(false);
    }
  }, [getToken, selectedClassId, userId]);

  useEffect(() => {
    void loadApprovedClasses();
  }, [loadApprovedClasses]);

  // Load current challenge and attempt for selected class
  const loadChallengeData = useCallback(async () => {
    if (!userId || !selectedClassId) {
      setCurrentChallenge(null);
      setChallengeAttempt(null);
      return;
    }

    setLoadingChallenge(true);
    setChallengeError(null);

    try {
      const token = await getToken();
      if (!token) return;

      const challenge = await fetchCurrentChallenge(token, selectedClassId);
      setCurrentChallenge(challenge);

      if (challenge) {
        try {
          const attempt = await fetchChallengeAttempt(token, challenge.id);
          setChallengeAttempt(attempt);
        } catch (err: any) {
          if (err?.code === "CHALLENGE_ATTEMPT_NOT_FOUND") {
            setChallengeAttempt(null);
          } else throw err;
        }
      } else {
        setChallengeAttempt(null);
      }
    } catch (err: any) {
      setCurrentChallenge(null);
      setChallengeAttempt(null);
      setIsRunning(false);
      setShowRulesModal(false);
      setShowLeaderboardModal(false);
      setChallengeError(
        formatChallengeError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setLoadingChallenge(false);
    }
  }, [getToken, locale, selectedClassId, userId]);

  useEffect(() => {
    void loadChallengeData();
  }, [loadChallengeData]);

  // Handle Start Challenge (Atomic find-or-create)
  const handleStartChallenge = async () => {
    if (!currentChallenge) return;
    setStartingAttempt(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");

      const attempt = await startChallengeAttempt(token, currentChallenge.id);
      setChallengeAttempt(attempt);
      setShowRulesModal(false);
      setIsRunning(true);
    } catch (err: any) {
      alert(formatChallengeError(err?.code || "ERROR", err?.message || "", locale));
    } finally {
      setStartingAttempt(false);
    }
  };

  // Check if challenge is currently active (time window check)
  const now = new Date();
  const isStarted = currentChallenge ? new Date(currentChallenge.startAt) <= now : false;
  const isExpired = currentChallenge ? new Date(currentChallenge.deadline) < now : false;
  const isActive = isStarted && !isExpired;

  if (!userId || classes.length === 0) {
    return null;
  }

  const selectedClass = classes.find((c) => c.classId === selectedClassId);

  return (
    <>
      <section
        id="weekly-challenges"
        aria-labelledby="weekly-challenge-heading"
        className="lesson-list-box relative"
        aria-busy={loadingChallenge}
      >
        <div className="flex flex-col justify-between gap-4 border-b border-line bg-white p-5 sm:p-6 shrink-0 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="badge bg-mint/50 font-bold text-forest">
                <span aria-hidden="true">🎯</span> Weekly Challenge
              </span>
            </div>
            <h2 id="weekly-challenge-heading" className="mt-2 text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {t("Thử thách tuần trong lớp", "Class Weekly Challenge")}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              {t(
                "Mỗi tuần 1 bộ đề riêng duy nhất tính hạng. 1 lượt làm, nộp đủ câu nhận ngay 10 XP & streak.",
                "1 ranked challenge per week. Single attempt, submit all questions to earn 10 XP & streak."
              )}
            </p>
          </div>

          {/* Class selector if student belongs to multiple classes */}
          {classes.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="challenge-class-dropdown" className="text-xs font-semibold text-ink-muted">
                {t("Lớp:", "Class:")}
              </label>
              <select
                id="challenge-class-dropdown"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="min-h-10 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-xs focus:border-forest focus:outline-none"
              >
                {classes.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {c.className} ({c.classCode})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="lesson-list-content flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
          {loadingChallenge ? (
            <div className="flex h-full items-center justify-center">
              <LoadingState label={t("Đang kiểm tra thử thách tuần…", "Checking weekly challenge…")} />
            </div>
          ) : challengeError ? (
          <div role="alert" className="rounded-xl bg-red-50 p-4 text-xs font-medium text-red-800">
            {challengeError}
            <button
              type="button"
              onClick={loadChallengeData}
              className="ml-3 underline font-bold"
            >
              {t("Thử lại", "Retry")}
            </button>
          </div>
        ) : !currentChallenge ? (
          <div className="rounded-xl border border-dashed border-line bg-canvas/40 p-6 text-center">
            <span aria-hidden="true" className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-lavender/50 text-forest">
              <AppIcon name="calendar" size={28} />
            </span>
            <h3 className="text-sm font-bold text-ink">
              {t("Chưa có thử thách tuần này", "No challenge for this week yet")}
            </h3>
            <p className="mt-1 text-xs text-ink-muted max-w-sm mx-auto">
              {t(
                `Giáo viên lớp '${selectedClass?.className || ""}' chưa mở thử thách tính hạng cho tuần này. Vui lòng quay lại sau!`,
                `Teacher has not opened a ranked challenge for this week yet. Please check back later!`
              )}
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-forest/20 bg-mint/5 p-5 shadow-xs">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="badge bg-mint text-forest font-bold text-xs">
                    {t(
                      `Tuần ${currentChallenge.weekNumber} / ${currentChallenge.year}`,
                      `Week ${currentChallenge.weekNumber} / ${currentChallenge.year}`
                    )}
                  </span>
                  <span className="text-xs font-bold text-ink-muted">
                    • {currentChallenge.totalQuestions} {t("câu trắc nghiệm", "quiz questions")}
                  </span>

                  {challengeAttempt?.status === "submitted" ? (
                    <span className="badge bg-emerald-100 text-emerald-800 font-bold text-xs">
                      ✓ {t("Đã nộp bài", "Submitted")}
                    </span>
                  ) : challengeAttempt?.status === "in_progress" ? (
                    <span className="badge bg-amber-100 text-amber-900 font-bold text-xs animate-pulse">
                      ⏳ {t("Đang làm dở", "In progress")}
                    </span>
                  ) : isExpired ? (
                    <span className="badge bg-gray-100 text-gray-700 font-bold text-xs">
                      {t("Đã hết hạn", "Expired")}
                    </span>
                  ) : !isStarted ? (
                    <span className="badge bg-lavender text-ink-muted font-bold text-xs">
                      {t("Chưa mở đề", "Upcoming")}
                    </span>
                  ) : (
                    <span className="badge bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs">
                      ● {t("Đang mở nộp bài", "Active")}
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-bold tracking-tight text-ink">
                  {currentChallenge.title}
                </h3>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                  <span>
                    <strong className="text-forest">{t("Mở đề:", "Opens:")}</strong>{" "}
                    {formatVietnamDateTime(currentChallenge.startAt, locale)}
                  </span>
                  <span>
                    <strong className="text-red-700">{t("Hạn nộp:", "Deadline:")}</strong>{" "}
                    {formatVietnamDateTime(currentChallenge.deadline, locale)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="shrink-0 flex flex-wrap items-center gap-2">
                {challengeAttempt?.status === "submitted" ? (
                  isExpired ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowLeaderboardModal(true)}
                        className="primary min-h-10 text-xs px-4 font-bold shadow-xs active:scale-[0.98]"
                      >
                        🏆 {t("Xem bảng xếp hạng & kết quả", "View leaderboard & results")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmitResult({
                            status: "submitted",
                            attemptId: challengeAttempt.id,
                            challengeId: challengeAttempt.challengeId,
                            submittedAt: challengeAttempt.submittedAt || new Date().toISOString(),
                            publishAt: currentChallenge.deadline,
                            reward: {
                              xpAwarded: 10,
                              isNewReward: false,
                              streakActive: true,
                            },
                          });
                        }}
                        className="secondary min-h-10 text-xs px-3 font-semibold active:scale-[0.98]"
                      >
                        {t("Biên nhận", "Receipt")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowLeaderboardModal(true)}
                        className="secondary min-h-10 text-xs px-3 font-semibold active:scale-[0.98] inline-flex items-center gap-1.5"
                      >
                        <span>⏳</span>
                        <span>{t("Trạng thái công bố", "Publication status")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmitResult({
                            status: "submitted",
                            attemptId: challengeAttempt.id,
                            challengeId: challengeAttempt.challengeId,
                            submittedAt: challengeAttempt.submittedAt || new Date().toISOString(),
                            publishAt: currentChallenge.deadline,
                            reward: {
                              xpAwarded: 10,
                              isNewReward: false,
                              streakActive: true,
                            },
                          });
                        }}
                        className="primary min-h-10 text-xs px-4 font-semibold active:scale-[0.98]"
                      >
                        ✓ {t("Xem biên nhận bài nộp", "View submission receipt")}
                      </button>
                    </>
                  )
                ) : challengeAttempt?.status === "in_progress" ? (
                  <button
                    type="button"
                    onClick={() => setIsRunning(true)}
                    className="primary min-h-10 text-xs px-4 font-bold shadow-xs active:scale-[0.98] bg-amber-600 hover:bg-amber-700"
                  >
                    ▶ {t("Tiếp tục làm bài (Resume)", "Resume challenge")}
                  </button>
                ) : isExpired ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink-muted italic font-medium hidden sm:inline">
                      {t("Đã hết hạn nộp bài (BR-07)", "Submission deadline passed (BR-07)")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLeaderboardModal(true)}
                      className="primary min-h-10 text-xs px-4 font-bold shadow-xs active:scale-[0.98]"
                    >
                      🏆 {t("Bảng xếp hạng & Đáp án", "Leaderboard & Answers")}
                    </button>
                  </div>
                ) : !isStarted ? (
                  <span className="text-xs text-ink-muted font-medium">
                    {t("Đề sẽ mở đúng thời gian trên", "Challenge opens at start time")}
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLeaderboardModal(true)}
                      className="secondary min-h-10 text-xs px-3 font-semibold active:scale-[0.98] inline-flex items-center gap-1.5"
                    >
                      <AppIcon name="trophy" size={16} />
                      <span className="hidden sm:inline">{t("Bảng xếp hạng", "Leaderboard")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRulesModal(true)}
                      className="primary min-h-10 text-xs px-4 font-bold shadow-xs active:scale-[0.98]"
                    >
                      {t("Xem quy chế & Bắt đầu", "Read rules & Start")} →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Pinned Pagination at Bottom */}
      <nav aria-label={t("Phân trang thử thách tuần", "Weekly challenges pagination")} className="lesson-pagination">
        <p className="lesson-pagination-summary">
          {loadingChallenge ? (
            t("Đang kiểm tra thử thách tuần…", "Checking weekly challenge…")
          ) : challengeError ? (
            t("Không tải được thử thách", "Challenge unavailable")
          ) : !currentChallenge ? (
            t("0 thử thách tuần", "0 weekly challenges")
          ) : (
            t("Hiển thị 1 trong 1 thử thách tuần", "Showing 1 of 1 weekly challenge")
          )}
        </p>
        <div className="lesson-pagination-controls">
          <button
            type="button"
            className="secondary"
            disabled={true}
            aria-label={t("Trang trước", "Previous page")}
          >
            ‹ {t("Trước", "Prev")}
          </button>
          <div className="lesson-page-numbers">
            <span className="lesson-page-slot">
              <button
                type="button"
                disabled={!currentChallenge}
                aria-label={t("Trang 1", "Page 1")}
                aria-current={currentChallenge ? "page" : undefined}
                className="lesson-page-button"
              >
                1
              </button>
            </span>
          </div>
          <button
            type="button"
            className="secondary"
            disabled={true}
            aria-label={t("Trang tiếp", "Next page")}
          >
            {t("Sau", "Next")} ›
          </button>
        </div>
      </nav>
    </section>

    {/* Rules Modal before starting attempt */}
      <Modal
        open={showRulesModal}
        onOpenChange={setShowRulesModal}
        title={t("Quy chế thi Thử thách tuần", "Weekly Challenge Rules")}
        closeLabel={t("Đóng", "Close")}
      >
        <div className="space-y-4 text-xs sm:text-sm text-ink leading-relaxed">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-amber-950 font-medium">
            ⚠️ {t(
              "Vui lòng đọc kỹ quy chế thi bên dưới trước khi bấm bắt đầu làm bài.",
              "Please read the following examination rules carefully before starting."
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-mint/50 font-bold text-forest text-xs">
                1
              </span>
              <p>
                <strong>{t("Đúng một lượt làm duy nhất:", "Strict single attempt:")}</strong>{" "}
                {t(
                  "Mỗi học sinh chỉ có duy nhất 1 lượt làm bài cho mỗi thử thách tuần. Không thể làm lại hay tạo lượt thứ hai (BR-07).",
                  "Each student has exactly 1 attempt per weekly challenge. Replays and duplicate attempts are strictly blocked (BR-07)."
                )}
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-mint/50 font-bold text-forest text-xs">
                2
              </span>
              <p>
                <strong>{t("Đồng hồ tính giờ liên tục:", "Server-synchronized timer:")}</strong>{" "}
                {t(
                  "Thời gian làm bài bắt đầu đếm ngay khi bạn bấm nút Bắt đầu, tính liên tục kể cả khi bạn đóng trình duyệt hoặc mất kết nối mạng (BR-07).",
                  "Elapsed time starts immediately when clicking Start and counts continuously on the server, including page reloads or disconnection (BR-07)."
                )}
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-mint/50 font-bold text-forest text-xs">
                3
              </span>
              <p>
                <strong>{t("Đổi đáp án trước khi nộp:", "Edit answers before submitting:")}</strong>{" "}
                {t(
                  "Bạn có thể thay đổi lựa chọn câu trả lời bất kỳ lúc nào trước khi nhấn Nộp bài. Câu trả lời cuối cùng là căn cứ chấm điểm.",
                  "You can change your selected answers anytime before submitting. Your final submitted choices determine your score."
                )}
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-mint/50 font-bold text-forest text-xs">
                4
              </span>
              <p>
                <strong>{t("Không lộ kết quả trong lúc làm:", "No instant feedback during test:")}</strong>{" "}
                {t(
                  "Hệ thống tuyệt đối không hiển thị đúng/sai hay lời giải trong khi làm bài để bảo đảm tính bảo mật và công bằng (BR-07).",
                  "No right/wrong feedback or explanations are shown during the challenge to protect integrity (BR-07)."
                )}
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-mint/50 font-bold text-forest text-xs">
                5
              </span>
              <p>
                <strong>{t("Bắt buộc nộp đủ 100% câu hỏi:", "All questions required:")}</strong>{" "}
                {t(
                  "Học sinh phải chọn đáp án cho toàn bộ câu hỏi và nộp bài trước hạn chót (BR-07, AC-07).",
                  "You must answer all questions and successfully submit before the deadline (BR-07, AC-07)."
                )}
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-mint/50 font-bold text-forest text-xs">
                6
              </span>
              <p>
                <strong>{t("Thưởng nộp hợp lệ:", "Immediate reward:")}</strong>{" "}
                {t(
                  "Nộp bài hợp lệ trước hạn nhận ngay 10 XP và kích hoạt streak trong ngày (BR-02, BR-03).",
                  "Valid on-time submission instantly awards 10 XP and maintains your daily streak (BR-02, BR-03)."
                )}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-line">
            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="secondary text-xs px-4"
            >
              {t("Hủy bỏ", "Cancel")}
            </button>
            <button
              type="button"
              disabled={startingAttempt}
              onClick={handleStartChallenge}
              className="primary text-xs px-5 py-2.5 font-bold shadow-xs active:scale-[0.98]"
            >
              {startingAttempt
                ? t("Đang khởi tạo…", "Starting…")
                : t("Tôi đã hiểu quy chế & Bắt đầu làm bài", "I understand rules & Start challenge")} →
            </button>
          </div>
        </div>
      </Modal>

      {/* Active Challenge Runner (Focus View) */}
      {isRunning && currentChallenge && (
        <ChallengeRunnerView
          key={`${userId}:${currentChallenge.id}`}
          challenge={currentChallenge}
          initialAttempt={challengeAttempt}
          onClose={() => {
            setIsRunning(false);
            void loadChallengeData();
          }}
          onSubmitted={(res) => {
            setIsRunning(false);
            setSubmitResult(res);
            void loadChallengeData();
          }}
        />
      )}

      {/* Submission Receipt / Confirmation View */}
      {submitResult && (
        <Modal
          open={Boolean(submitResult)}
          onOpenChange={(open) => {
            if (!open) setSubmitResult(null);
          }}
          title={t("Biên nhận nộp bài thử thách tuần", "Weekly Challenge Submission Receipt")}
          closeLabel={t("Đóng", "Close")}
        >
          <div className="space-y-5 text-center py-2">
            <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100 text-emerald-700 shadow-xs">
              <AppIcon name="check" size={36} />
            </div>

            <div>
              <h3 className="text-xl font-bold text-ink">
                {t("Nộp bài thử thách thành công!", "Challenge Submitted Successfully!")}
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                {t("Bài thi của bạn đã được ghi nhận an toàn trên máy chủ.", "Your submission was securely recorded on the server.")}
              </p>
            </div>

            {/* Reward Card */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-forest/20 bg-mint/15 p-4 text-left">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-mint text-forest shadow-xs">
                  <AppIcon name="xp" size={24} />
                </span>
                <div>
                  <p className="text-lg font-bold text-forest tabular-nums">
                    +{submitResult.reward.xpAwarded} XP
                  </p>
                  <p className="text-[11px] text-ink-muted font-medium">
                    {submitResult.reward.isNewReward
                      ? t("Thưởng hoàn thành", "Completion reward")
                      : t("Đã cộng trước đó", "Previously awarded")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-amber-100 text-amber-900 shadow-xs">
                  <AppIcon name="streak" size={24} />
                </span>
                <div>
                  <p className="text-sm font-bold text-amber-950">
                    {t("Streak đã kích hoạt", "Streak active")}
                  </p>
                  <p className="text-[11px] text-ink-muted font-medium">
                    {t("Ngày Việt Nam", "Vietnam day")}
                  </p>
                </div>
              </div>
            </div>

            {/* Publication Countdown / Secrecy Notice */}
            <div className="rounded-2xl border border-line bg-canvas/60 p-4 text-left text-xs space-y-2">
              <p className="font-semibold text-ink">
                🔒 {t("Quy chế công bố kết quả (BR-08):", "Publication policy (BR-08):")}
              </p>
              <p className="text-ink-muted leading-relaxed">
                {t(
                  "Để bảo đảm tính công bằng tuyệt đối cho toàn bộ học sinh trong lớp, điểm số chi tiết, lời giải và bảng xếp hạng lớp sẽ được công bố tự động sau hạn chót nộp bài:",
                  "To guarantee absolute fairness, raw scores, explanations, and class rankings will be automatically published after the deadline:"
                )}
              </p>
              <p className="font-mono font-bold text-forest">
                {formatVietnamDateTime(submitResult.publishAt, locale)}
              </p>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSubmitResult(null)}
                className="primary w-full text-xs py-2.5 font-bold"
              >
                {t("Đã hiểu & Quay lại trang học", "Understood & Back to lessons")}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {currentChallenge && (
        <ChallengeLeaderboardModal
          open={showLeaderboardModal}
          onOpenChange={setShowLeaderboardModal}
          challengeId={currentChallenge.id}
          challengeTitle={currentChallenge.title}
          weekNumber={currentChallenge.weekNumber}
          year={currentChallenge.year}
          deadline={currentChallenge.deadline}
        />
      )}
    </>
  );
}

// ============================================================================
// CHALLENGE RUNNER VIEW (Focus Mode, Timer, Autosave, Questions Palette)
// ============================================================================

interface ChallengeRunnerProps {
  challenge: StudentChallenge;
  initialAttempt: StudentAttempt | null;
  onClose: () => void;
  onSubmitted: (res: SubmitChallengeResponse) => void;
}

function ChallengeRunnerView({
  challenge,
  initialAttempt,
  onClose,
  onSubmitted,
}: ChallengeRunnerProps) {
  const { getToken } = useAuth();
  const { t, locale } = useUi();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    if (initialAttempt?.answers) {
      for (const a of initialAttempt.answers) {
        map[a.questionId] = a.selectedIndex;
      }
    }
    return map;
  });

  const [startedAt] = useState<string>(
    initialAttempt?.startedAt || new Date().toISOString()
  );

  // Autosave status
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("saved");
  const [saveErrorMessage, setSaveErrorMessage] = useState("");
  const contextRef = useRef({ getToken, locale });
  contextRef.current = { getToken, locale };
  const autosaveRef = useRef<ReturnType<typeof createChallengeAutosave> | null>(null);
  if (!autosaveRef.current) {
    autosaveRef.current = createChallengeAutosave(
      initialAttempt || { revision: 1, answers: [], status: "in_progress" },
      async (revision, snapshot) => {
        const token = await contextRef.current.getToken();
        if (!token) throw { statusCode: 401, code: "SESSION_EXPIRED" };
        return saveChallengeAnswers(token, challenge.id, revision, snapshot);
      },
      async () => {
        const token = await contextRef.current.getToken();
        if (!token) throw { statusCode: 401, code: "SESSION_EXPIRED" };
        return fetchChallengeAttempt(token, challenge.id);
      },
      state => {
        setAnswers(Object.fromEntries(state.answers.map(a => [a.questionId, a.selectedIndex])));
        setSaveStatus(state.status);
        const error = state.error as { code?: string; message?: string } | undefined;
        setSaveErrorMessage(error ? formatChallengeError(error.code || "ERROR", error.message || "", contextRef.current.locale) : "");
      },
    );
  }

  // Submitting
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [unconfirmedSubmission, setUnconfirmedSubmission] = useState(false);
  const submissionRef = useRef<ReturnType<typeof createChallengeSubmission> | null>(null);
  if (!submissionRef.current) {
    submissionRef.current = createChallengeSubmission(async (operationKey, snapshot) => {
      const token = await getToken();
      if (!token) throw { statusCode: 401, code: "SESSION_EXPIRED" };
      return submitChallengeAttempt(token, challenge.id, operationKey, snapshot);
    });
  }

  // Elapsed time (server synchronized from startedAt)
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const startTimeMs = new Date(startedAt).getTime();
    const updateTimer = () => {
      const nowMs = Date.now();
      const elapsed = Math.max(0, Math.floor((nowMs - startTimeMs) / 1000));
      setElapsedSeconds(elapsed);
    };

    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  const questions = challenge.questions;
  const currentQuestion: StudentChallengeQuestion | undefined = questions[currentIndex];
  const totalQuestions = questions.length;
  const answeredCount = Object.keys(answers).length;
  const allAnswered = answeredCount === totalQuestions && totalQuestions > 0;

  // Handle Option Select
  const handleSelectOption = useCallback((qId: string, optIndex: number) => {
    if (submissionRef.current?.isUnconfirmed || submitting) return;
    autosaveRef.current!.select(qId, optIndex);
  }, [submitting]);

  useEffect(() => {
    const warnUnsaved = (event: BeforeUnloadEvent) => {
      if (autosaveRef.current?.isDirty || submissionRef.current?.isUnconfirmed) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warnUnsaved);
    return () => window.removeEventListener("beforeunload", warnUnsaved);
  }, []);

  const handlePause = async () => {
    try { await autosaveRef.current!.flush(); onClose(); } catch { /* Keep the draft and retry visible. */ }
  };

  // Keyboard Navigation & Shortcuts (AC-09)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!currentQuestion || showConfirmSubmit) return;

      // 1-6 keys for selecting options
      const num = parseInt(e.key, 10);
      if (!isNaN(num) && num >= 1 && num <= currentQuestion.options.length) {
        handleSelectOption(currentQuestion.questionId, num - 1);
        return;
      }

      // A, B, C, D keys
      const char = e.key.toUpperCase();
      const charIndex = char.charCodeAt(0) - 65;
      if (charIndex >= 0 && charIndex < currentQuestion.options.length) {
        handleSelectOption(currentQuestion.questionId, charIndex);
        return;
      }

      // Arrow navigation
      if (e.key === "ArrowLeft") {
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentQuestion, totalQuestions, handleSelectOption, showConfirmSubmit]);

  // Submit attempt
  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitError("");

    try {
      await autosaveRef.current!.flush();
      const answersList = autosaveRef.current!.answers;

      setUnconfirmedSubmission(true);
      const res = await submissionRef.current!.submit(answersList);

      setShowConfirmSubmit(false);
      onSubmitted(res);
    } catch (err: any) {
      if (err?.statusCode === 401 || err?.statusCode === 403) {
        onClose();
        return;
      }
      setSubmitError(
        formatChallengeError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setUnconfirmedSubmission(submissionRef.current!.isUnconfirmed);
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={challenge.title}
      className="challenge-runner fixed inset-0 z-[60] flex flex-col bg-white overflow-hidden"
    >
      {/* Top Header Bar */}
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2 sm:px-8 bg-white/95">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handlePause}
            disabled={submitting || unconfirmedSubmission}
            className="secondary min-h-9 px-3 text-xs inline-flex items-center gap-1.5"
            aria-label={t("Tạm dừng & Quay lại trang học", "Pause & Back to lessons")}
          >
            ← {t("Tạm dừng", "Pause")}
          </button>
          <div className="hidden sm:block">
            <h2 className="text-sm font-bold text-ink truncate max-w-xs sm:max-w-md">
              {challenge.title}
            </h2>
            <p className="text-[11px] text-ink-muted">
              {t(`Tuần ${challenge.weekNumber}`, `Week ${challenge.weekNumber}`)} ·{" "}
              {t("Một lượt duy nhất (BR-07)", "Single attempt (BR-07)")}
            </p>
          </div>
        </div>

        {/* Server Elapsed Timer & Autosave Status */}
        <div className="flex items-center gap-3 sm:gap-6">
          {/* Autosave feedback pill */}
          <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs">
            {saveStatus === "saving" ? (
              <span className="text-amber-800 font-medium animate-pulse flex items-center gap-1">
                <span className="size-2 rounded-full bg-amber-500 animate-ping" />
                {t("Đang lưu…", "Saving…")}
              </span>
            ) : saveStatus === "error" ? (
              <span className="text-red-700 font-semibold flex items-center gap-1">
                ⚠️ {t("Chưa lưu được", "Save failed")}
                {autosaveRef.current.isDirty && (
                  <button
                    type="button"
                    onClick={() => { void autosaveRef.current!.flush().catch(() => {}); }}
                    className="underline ml-1 font-bold"
                  >
                    {t("Thử lại", "Retry")}
                  </button>
                )}
              </span>
            ) : (
              <span className="text-forest font-semibold flex items-center gap-1 text-[11px]">
                <AppIcon name="check" size={14} />
                {t("Đã lưu trên máy chủ", "Saved on server")}
              </span>
            )}
          </div>

          {/* Running Clock */}
          <div
            className="flex items-center gap-2 rounded-xl border border-line bg-lavender/40 px-3 py-1.5 text-xs font-bold font-mono text-forest shadow-xs"
            title={t("Thời gian tính liên tục từ server", "Elapsed time running on server")}
          >
            <AppIcon name="clock" size={16} />
            <span className="tabular-nums text-sm">{formatDuration(elapsedSeconds)}</span>
          </div>

          <button
            type="button"
            disabled={!allAnswered}
            onClick={() => setShowConfirmSubmit(true)}
            className={`min-h-10 px-4 text-xs font-bold rounded-xl transition-all shadow-xs active:scale-[0.98] ${
              allAnswered
                ? "primary bg-emerald-700 hover:bg-emerald-800 text-white"
                : "border border-line bg-gray-100 text-ink-muted cursor-not-allowed"
            }`}
          >
            {allAnswered
              ? t("Nộp bài thi", "Submit Challenge")
              : `${t("Đã chọn", "Answered")} ${answeredCount}/${totalQuestions}`}
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 space-y-6">
          {/* Progress bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-ink-muted">
              <span>
                {t(`Câu hỏi ${currentIndex + 1} trong tổng ${totalQuestions} câu`, `Question ${currentIndex + 1} of ${totalQuestions}`)}
              </span>
              <span>
                {Math.round((answeredCount / totalQuestions) * 100)}% {t("hoàn thành", "completed")}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-lavender/60 overflow-hidden">
              <div
                className="h-full bg-forest transition-all duration-300"
                style={{ width: `${(answeredCount / totalQuestions) * 100}%` }}
              />
            </div>
          </div>

          {/* Questions Palette / Matrix for fast jumping */}
          <div className="rounded-2xl border border-line bg-white p-3.5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-2.5">
              {t("Danh sách câu hỏi:", "Questions palette:")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = answers[q.questionId] !== undefined;
                return (
                  <button
                    key={q.questionId}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`size-9 rounded-xl text-xs font-bold transition-all active:scale-[0.96] ${
                      isCurrent
                        ? "border-2 border-forest bg-forest text-white shadow-xs"
                        : isAnswered
                        ? "border border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border border-line bg-white text-ink hover:border-forest/40"
                    }`}
                    aria-label={`Câu ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Question Card */}
          {currentQuestion && (
            <div className="rounded-2xl border border-line bg-white p-6 shadow-card space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="badge bg-mint/50 font-bold text-forest text-xs">
                    {t(`Câu hỏi ${currentIndex + 1}`, `Question ${currentIndex + 1}`)}
                  </span>
                  {answers[currentQuestion.questionId] !== undefined ? (
                    <span className="badge bg-emerald-100 text-emerald-800 font-semibold text-xs">
                      ✓ {t("Đã chọn đáp án", "Answer selected")}
                    </span>
                  ) : (
                    <span className="badge bg-amber-100 text-amber-900 font-semibold text-xs">
                      ● {t("Chưa chọn", "Not answered")}
                    </span>
                  )}
                </div>

                <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-ink leading-relaxed">
                  {currentQuestion.prompt}
                </h3>

                {/* Secure Audio Player for listening question */}
                {currentQuestion.audioAssetId && (
                  <div className="pt-2">
                    <AudioPlayer
                      assetId={currentQuestion.audioAssetId}
                      title={t(`Audio câu hỏi ${currentIndex + 1}`, `Audio for question ${currentIndex + 1}`)}
                    />
                  </div>
                )}
              </div>

              {/* Options list */}
              <div className="space-y-3 pt-2" role="radiogroup" aria-label={currentQuestion.prompt}>
                {currentQuestion.options.map((opt, optIdx) => {
                  const letter = String.fromCharCode(65 + optIdx);
                  const isSelected = answers[currentQuestion.questionId] === optIdx;

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={submitting || unconfirmedSubmission}
                      onClick={() => handleSelectOption(currentQuestion.questionId, optIdx)}
                      className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-all active:scale-[0.99] ${
                        isSelected
                          ? "border-forest bg-mint/15 shadow-sm text-ink ring-2 ring-forest/20"
                          : "border-line bg-white hover:border-gray-300 text-ink"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`squircle flex size-8 shrink-0 items-center justify-center font-bold text-xs transition-colors ${
                            isSelected
                              ? "bg-forest text-white"
                              : "border border-line bg-lavender/40 text-ink-muted"
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="text-sm sm:text-base font-medium">{opt}</span>
                      </div>
                      <span className="text-xs text-ink-muted font-mono hidden sm:inline">
                        [{optIdx + 1}]
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bottom Next / Prev Dock */}
          <div className="flex items-center justify-between gap-4 pt-2">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="secondary min-h-11 px-5 text-xs font-semibold disabled:opacity-40"
            >
              ← {t("Câu trước", "Previous")}
            </button>

            {currentIndex < totalQuestions - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(totalQuestions - 1, i + 1))}
                className="primary min-h-11 px-6 text-xs font-semibold shadow-xs"
              >
                {t("Câu tiếp theo", "Next")} →
              </button>
            ) : (
              <button
                type="button"
                disabled={!allAnswered}
                onClick={() => setShowConfirmSubmit(true)}
                className={`min-h-11 px-6 text-xs font-bold rounded-xl transition-all shadow-xs ${
                  allAnswered
                    ? "primary bg-emerald-700 hover:bg-emerald-800 text-white"
                    : "border border-line bg-gray-100 text-ink-muted cursor-not-allowed"
                }`}
              >
                {t("Nộp bài thi", "Submit Challenge")} ✓
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Confirm Submit Dialog */}
      <Modal
        open={showConfirmSubmit}
        onOpenChange={setShowConfirmSubmit}
        title={t("Xác nhận nộp bài thi", "Confirm Challenge Submission")}
        closeLabel={t("Đóng", "Close")}
      >
        <div className="space-y-4 text-xs sm:text-sm text-ink leading-relaxed">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950 font-medium">
            ✓ {t(
              `Bạn đã hoàn thành ${answeredCount}/${totalQuestions} câu hỏi của thử thách tuần.`,
              `You have completed ${answeredCount}/${totalQuestions} questions of this weekly challenge.`
            )}
          </div>

          <p className="text-ink-muted">
            {t(
              "Theo quy chế thi (BR-07), mỗi học sinh chỉ có đúng một lượt duy nhất. Sau khi nhấn xác nhận nộp bài, bạn sẽ không thể chỉnh sửa đáp án hoặc bắt đầu lại lượt thứ hai.",
              "Per rule BR-07, each student has exactly one attempt. After submitting, you cannot edit answers or start another attempt."
            )}
          </p>

          <p className="text-ink font-semibold">
            {t("Bạn có chắc chắn muốn nộp bài ngay bây giờ?", "Are you sure you want to submit your attempt now?")}
          </p>

          {submitError && (
            <div role="alert" className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-800">
              {submitError}
              {unconfirmedSubmission && (
                <p className="mt-2">
                  {t("Chưa nhận được xác nhận. Thử nộp lại để kiểm tra cùng bài nộp; đáp án được giữ nguyên trong lúc xác minh.",
                    "Confirmation has not arrived. Submit again to check the same submission; answers stay unchanged while confirming.")}
                </p>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-line">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowConfirmSubmit(false)}
              className="secondary text-xs px-4"
            >
              {t("Kiểm tra lại đáp án", "Review answers")}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="primary bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-6 py-2.5 font-bold shadow-xs active:scale-[0.98]"
            >
              {submitting
                ? t("Đang nộp bài…", "Submitting…")
                : t("Xác nhận nộp bài", "Confirm & Submit now")}
            </button>
          </div>
        </div>
      </Modal>
    </div>,
    document.body,
  );
}
