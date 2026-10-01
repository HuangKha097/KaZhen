"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioPlayer } from "./audio-player";
import { PracticeCompletionGate } from "./practice-completion";
import {
  formatPracticeError,
  generateOperationKey,
  getPracticeAttempt,
  startPracticeAttempt,
  submitPracticeAnswer,
  type PracticeAttempt,
  type PracticeProgress,
  type PracticeUnit,
  type RecordedAnswer,
  type SubmitAnswerFeedback,
} from "./practice-api";
import { useUi } from "./ui-provider";

interface QuizPracticeViewProps {
  activityId: string;
  lessonTitle: string;
  onExit: () => void;
  attemptId?: string;
}

export function QuizPracticeView({
  activityId,
  lessonTitle,
  onExit,
  attemptId,
}: QuizPracticeViewProps) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const explicitAttemptId = useRef(attemptId);

  // State
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState<PracticeAttempt | null>(null);
  const [activityTitle, setActivityTitle] = useState("");
  const [instructions, setInstructions] = useState<string | undefined>();
  const [units, setUnits] = useState<PracticeUnit[]>([]);
  const [answersMap, setAnswersMap] = useState<Map<string, RecordedAnswer>>(new Map());
  const [feedbacksMap, setFeedbacksMap] = useState<Map<string, SubmitAnswerFeedback>>(new Map());
  const [progress, setProgress] = useState<PracticeProgress | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Retry state for learning (BR-01)
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryAnswer, setRetryAnswer] = useState<string>("");
  const [retryFeedback, setRetryFeedback] = useState<{ isCorrect: boolean; answer: string } | null>(null);

  // Complete screen flag
  const [viewCompletedScreen, setViewCompletedScreen] = useState(false);

  // Current unit
  const currentUnit = units[currentIndex] as PracticeUnit | undefined;
  const currentRecordedAnswer = currentUnit ? answersMap.get(currentUnit.id) : undefined;
  const currentFeedback = currentUnit ? feedbacksMap.get(currentUnit.id) : undefined;
  const isAnswered = Boolean(currentRecordedAnswer);

  const sessionKey = `kazhen_attempt_${userId}_${activityId}`;

  // 1. Initialize or Resume Attempt
  const initAttempt = useCallback(
    async (forceNew = false) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) {
          setError(
            t(
              "Vui lòng đăng nhập để tham gia luyện tập và lưu kết quả.",
              "Please sign in to practice and save your results."
            )
          );
          setLoading(false);
          return;
        }

        let existingAttemptId: string | null = null;
        if (!forceNew && typeof window !== "undefined") {
          existingAttemptId = explicitAttemptId.current || sessionStorage.getItem(sessionKey);
        }

        let data: any = null;

        // Try resuming existing attempt if stored
        if (existingAttemptId) {
          try {
            data = await getPracticeAttempt(token, existingAttemptId);
          } catch (cause: any) {
            if (cause?.statusCode !== 404 || explicitAttemptId.current) throw cause;
            sessionStorage.removeItem(sessionKey);
          }
        }

        if (!data) {
          const newAttempt = await startPracticeAttempt(
            token,
            activityId,
            undefined,
            generateOperationKey("start")
          );
          if (typeof window !== "undefined") {
            sessionStorage.setItem(sessionKey, newAttempt.id);
          }
          data = await getPracticeAttempt(token, newAttempt.id);
        }

        if (data.attempt.activityId !== activityId) throw new Error("Attempt does not belong to this activity");
        if (!explicitAttemptId.current || data.attempt.status === "in_progress") sessionStorage.setItem(sessionKey, data.attempt.id);
        setViewCompletedScreen(data.attempt.status === "completed");

        setAttempt(data.attempt);
        setActivityTitle(data.activity.title);
        setInstructions(data.activity.instructions);
        setUnits(data.activity.units);
        setProgress(data.progress);

        // Build answers map
        const ansMap = new Map<string, RecordedAnswer>();
        const fbMap = new Map<string, SubmitAnswerFeedback>();
        for (const ans of data.answers) {
          ansMap.set(ans.unitId, ans);
          const u = data.activity.units.find((unit: PracticeUnit) => unit.id === ans.unitId);
          if (u && u.correctAnswer) {
            fbMap.set(ans.unitId, {
              isCorrect: ans.isCorrect,
              correctAnswer: u.correctAnswer,
              explanation: u.explanation || "",
              submittedAnswer: ans.firstAnswer,
            });
          }
        }
        setAnswersMap(ansMap);
        setFeedbacksMap(fbMap);
        setSelectedAnswer("");
        setIsRetrying(false);
        setRetryAnswer("");
        setRetryFeedback(null);
        setSaveStatus("idle");
        setSubmitError(null);

        // Find first unanswered unit to resume smoothly
        const firstUnansweredIdx = data.activity.units.findIndex(
          (u: PracticeUnit) => !ansMap.has(u.id)
        );
        if (firstUnansweredIdx >= 0) {
          setCurrentIndex(firstUnansweredIdx);
        } else if (data.activity.units.length > 0) {
          // All already answered
          setCurrentIndex(0);
          if (data.progress.isComplete) {
            setViewCompletedScreen(true);
          }
        }
      } catch (err: any) {
        setError(formatPracticeError(err?.code || "INIT_FAILED", err?.message, locale));
      } finally {
        setLoading(false);
      }
    },
    [activityId, getToken, locale, sessionKey, t]
  );

  useEffect(() => {
    initAttempt(false);
  }, [initAttempt]);

  // Reset local answer/retry states when current question changes
  useEffect(() => {
    setSelectedAnswer("");
    setIsRetrying(false);
    setRetryAnswer("");
    setRetryFeedback(null);
    setSubmitError(null);
    setSaveStatus("idle");
  }, [currentIndex]);

  // 2. Submit Answer
  const handleSubmit = async () => {
    if (!currentUnit || !attempt) return;
    const answerToSubmit = isRetrying ? retryAnswer : selectedAnswer;
    if (!answerToSubmit) return;

    setIsSubmitting(true);
    setSaveStatus("saving");
    setSubmitError(null);

    try {
      const token = await getToken();
      if (!token) {
        throw { code: "SESSION_EXPIRED", message: "Session expired." };
      }

      // Generate a fresh operation key for each submission
      const opKey = generateOperationKey(isRetrying ? "retry" : "ans");
      const res = await submitPracticeAnswer(
        token,
        attempt.id,
        currentUnit.id,
        answerToSubmit,
        opKey
      );

      setSaveStatus("saved");

      if (isRetrying) {
        // Feedback for learning retry
        setRetryFeedback({
          isCorrect: res.feedback.isCorrect,
          answer: answerToSubmit,
        });
      } else {
        // First answer recording
        setAnswersMap((prev) => {
          const next = new Map(prev);
          next.set(currentUnit.id, {
            id: res.id,
            unitId: res.unitId,
            firstAnswer: res.firstAnswer,
            isCorrect: res.isCorrect,
            scoreUnits: res.scoreUnits,
            acceptedAt: res.acceptedAt,
          });
          return next;
        });

        setFeedbacksMap((prev) => {
          const next = new Map(prev);
          next.set(currentUnit.id, res.feedback);
          return next;
        });

        setProgress(res.progress);
        setAttempt((prev) =>
          prev
            ? {
                ...prev,
                score: res.score,
                scoreFormatted: res.scoreFormatted,
                rawScore: res.rawScore,
              }
            : null
        );
      }
    } catch (err: any) {
      setSaveStatus("error");
      setSubmitError(formatPracticeError(err?.code || "SUBMIT_FAILED", err?.message, locale));
    } finally {
      setIsSubmitting(false);
    }
  };

  // 3. Navigation
  const handleNext = () => {
    if (currentIndex < units.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      const firstUnanswered = units.findIndex((unit) => !answersMap.has(unit.id));
      if (firstUnanswered >= 0) {
        setCurrentIndex(firstUnanswered);
      } else {
        setViewCompletedScreen(true);
      }
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is inside an input field
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")) {
        return;
      }

      if (!currentUnit || loading || isSubmitting) return;

      const opts = currentUnit.options || [];

      // Digits 1-4 to select option
      if (["1", "2", "3", "4"].includes(e.key)) {
        const optIdx = parseInt(e.key, 10) - 1;
        if (optIdx >= 0 && optIdx < opts.length) {
          const targetOpt = opts[optIdx];
          if (!isAnswered) {
            setSelectedAnswer(targetOpt);
          } else if (isRetrying) {
            setRetryAnswer(targetOpt);
          }
        }
      }

      // Enter to submit or next
      if (e.key === "Enter") {
        if (!isAnswered && selectedAnswer) {
          handleSubmit();
        } else if (isRetrying && retryAnswer) {
          handleSubmit();
        } else if (isAnswered && !isRetrying) {
          handleNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentUnit,
    loading,
    isSubmitting,
    isAnswered,
    isRetrying,
    selectedAnswer,
    retryAnswer,
    handleNext,
  ]);

  // Restart practice (BR-01: Creates a new attempt)
  const handlePracticeAgain = () => {
    explicitAttemptId.current = undefined;
    setViewCompletedScreen(false);
    initAttempt(true);
  };

  // Calculate percentage of progress
  const answeredCount = progress?.answeredUnits ?? answersMap.size;
  const totalCount = units.length;
  const progressPercent = totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  // -------------------------------------------------------------
  // Render: Loading
  // -------------------------------------------------------------
  if (loading) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-card sm:p-10 space-y-6">
        <div className="flex items-center justify-between border-b border-lavender pb-4">
          <div className="h-6 w-36 rounded-lg bg-lavender animate-pulse" />
          <div className="h-6 w-20 rounded-lg bg-lavender animate-pulse" />
        </div>
        <div className="space-y-4 py-8">
          <div className="h-4 w-1/4 rounded bg-lavender animate-pulse" />
          <div className="h-8 w-3/4 rounded bg-lavender animate-pulse" />
          <div className="space-y-3 pt-6">
            <div className="h-12 w-full rounded-xl bg-canvas animate-pulse" />
            <div className="h-12 w-full rounded-xl bg-canvas animate-pulse" />
            <div className="h-12 w-full rounded-xl bg-canvas animate-pulse" />
            <div className="h-12 w-full rounded-xl bg-canvas animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // Render: Initialization Error
  // -------------------------------------------------------------
  if (error || !attempt || units.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-5">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-rose-100 text-rose-600 text-2xl font-bold">
          ✕
        </div>
        <h2 className="text-xl font-bold text-ink">
          {t("Không thể tải bài luyện tập", "Unable to load practice")}
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          {error || t("Hoạt động này chưa có câu hỏi nào.", "This activity has no questions.")}
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button type="button" onClick={() => initAttempt(false)} className="primary">
            {t("Thử lại", "Try again")}
          </button>
          <button type="button" onClick={onExit} className="secondary">
            {t("Quay lại bài học", "Back to lesson")}
          </button>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // Render: Completed Screen
  // -------------------------------------------------------------
  if (viewCompletedScreen) {
    const totalUnits = units.length;

    return (
      <PracticeCompletionGate key={attempt.id} attempt={attempt} onExit={onExit}>
      {(completion) => (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-6">
          <div className="mx-auto grid size-20 place-items-center rounded-full bg-mint/50 text-4xl">
            🏆
          </div>

          <div className="space-y-2">
            <span className="badge bg-mint text-forest text-xs font-semibold">
              {t("Hoàn thành bài luyện", "Practice completed")}
            </span>
            <h1 className="text-2xl font-bold text-ink sm:text-3xl">
              {t("Chúc mừng bạn đã hoàn thành!", "Congratulations on finishing!")}
            </h1>
            <p className="text-sm text-ink-muted">
              {lessonTitle} — {activityTitle}
            </p>
          </div>

          {/* Official 100-point score card (BR-01) */}
          <div className="mx-auto max-w-sm rounded-2xl border-2 border-forest/30 bg-[#faf8ff] p-6 space-y-2 shadow-xs">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
              {t("Điểm số chính thức (Thang 100)", "Official score (100-point scale)")}
            </span>
            <div className="text-4xl font-extrabold text-forest tracking-tight">
              {completion.scoreFormatted}{" "}
              <span className="text-xl font-normal text-ink-muted">/ 100</span>
            </div>
            <p className="text-xs text-ink-muted pt-1">
              {t(
                `Trả lời đúng ${completion.progress.correctUnits} / ${totalUnits} câu (tính theo câu trả lời đầu tiên - BR-01)`,
                `Answered ${completion.progress.correctUnits} / ${totalUnits} correct (based on first answer - BR-01)`
              )}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
            <button
              type="button"
              onClick={handlePracticeAgain}
              className="primary"
            >
              <span aria-hidden="true">🔄</span>
              {t("Luyện tập lại (Lượt mới)", "Practice again (New attempt)")}
            </button>
            <button
              type="button"
              onClick={() => {
                setViewCompletedScreen(false);
                setCurrentIndex(0);
              }}
              className="secondary"
            >
              {t("Xem lại các câu đã làm", "Review questions")}
            </button>
            <button
              type="button"
              onClick={onExit}
              className="secondary"
            >
              {t("Quay lại bài học", "Back to lesson")}
            </button>
          </div>
        </div>

        {/* Question Review List */}
        <div className="rounded-2xl bg-white p-6 shadow-card space-y-4">
          <h2 className="text-base font-bold text-ink">
            {t("Tổng kết chi tiết từng câu", "Detailed question review")}
          </h2>
          <div className="divide-y divide-lavender/60">
            {units.map((u, idx) => {
              const ans = answersMap.get(u.id);
              const fb = feedbacksMap.get(u.id);
              const isCorrect = ans?.isCorrect ?? false;

              return (
                <div key={u.id} className="py-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink-muted">
                      {t(`Câu ${idx + 1}`, `Question ${idx + 1}`)}
                    </span>
                    <span
                      className={`badge ${
                        isCorrect
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      <span aria-hidden="true">{isCorrect ? "✓" : "✕"}</span>
                      {isCorrect ? t("Đúng (+1 đơn vị)", "Correct (+1 unit)") : t("Sai (0 đơn vị)", "Incorrect (0 units)")}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-ink" lang="zh-Hans">
                    {u.prompt}
                  </p>

                  <div className="text-xs space-y-1 text-ink-muted">
                    <p>
                      {t("Câu trả lời đầu tiên của bạn: ", "Your first answer: ")}
                      <strong className={isCorrect ? "text-emerald-700" : "text-rose-700"}>
                        {ans?.firstAnswer || t("(Chưa làm)", "(Not answered)")}
                      </strong>
                    </p>
                    {!isCorrect && fb?.correctAnswer && (
                      <p>
                        {t("Đáp án chính xác: ", "Correct answer: ")}
                        <strong className="text-emerald-700">{fb.correctAnswer}</strong>
                      </p>
                    )}
                    {fb?.explanation && (
                      <p className="text-[11px] text-ink-muted/90 bg-lavender/40 p-2 rounded-lg mt-1">
                        💡 {fb.explanation}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}
      </PracticeCompletionGate>
    );
  }

  // -------------------------------------------------------------
  // Render: Active Question Screen
  // -------------------------------------------------------------
  if (!currentUnit) return null;

  const currentScoreDisplay =
    progress?.scoreFormatted ??
    (attempt?.score !== null && attempt?.score !== undefined
      ? attempt.score.toFixed(2)
      : "0.00");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Top Header: Progress & Score */}
      <div className="rounded-2xl bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-lavender/60 px-3 text-xs font-semibold text-ink hover:bg-lavender transition-colors"
              title={t("Thoát về bài học", "Exit to lesson")}
            >
              ← {t("Thoát", "Exit")}
            </button>
            <div>
              <span className="badge bg-mint text-forest text-xs font-semibold">
                {t("Trắc nghiệm", "Quiz")}
              </span>
              <h1 className="text-sm font-bold text-ink line-clamp-1">{activityTitle}</h1>
            </div>
          </div>

          {/* Current Score & Question Index */}
          <div className="flex items-center gap-4 text-right">
            <div>
              <span className="text-[11px] text-ink-muted block uppercase tracking-wider">
                {t("Điểm hiện tại", "Current score")}
              </span>
              <span className="text-base font-extrabold text-forest">
                {currentScoreDisplay} <span className="text-xs font-normal text-ink-muted">/ 100</span>
              </span>
            </div>
            <div className="border-l border-lavender pl-4">
              <span className="text-[11px] text-ink-muted block uppercase tracking-wider">
                {t("Tiến độ", "Progress")}
              </span>
              <span className="text-base font-bold text-ink">
                {currentIndex + 1} / {units.length}
              </span>
            </div>
          </div>
        </div>

        {/* Visual Progress Bar */}
        <div className="space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-lavender/70">
            <div
              className="h-full bg-forest transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t("Tiến độ hoàn thành", "Completion progress")}
            />
          </div>
          <div className="flex justify-between text-[11px] text-ink-muted">
            <span>
              {t(`Đã làm ${answeredCount} / ${totalCount} câu`, `${answeredCount} of ${totalCount} answered`)}
            </span>
            <span>{progressPercent}%</span>
          </div>
        </div>
      </div>

      {/* Main Question Card */}
      <div className="rounded-2xl bg-white p-6 shadow-card sm:p-8 space-y-6">
        {/* Unit header / audio if listening */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t(`Câu hỏi ${currentIndex + 1} / ${units.length}`, `Question ${currentIndex + 1} of ${units.length}`)}
            </span>

            {/* Persistence status badge (BR-06) */}
            <div className="text-[11px] flex items-center gap-1.5">
              {saveStatus === "saving" && (
                <span className="text-amber-700 font-medium animate-pulse">
                  ⏳ {t("Đang ghi nhận...", "Saving answer...")}
                </span>
              )}
              {saveStatus === "saved" && (
                <span className="text-emerald-700 font-medium">
                  ✓ {t("Đã lưu trên hệ thống", "Saved on server")}
                </span>
              )}
              {saveStatus === "error" && (
                <span className="text-rose-700 font-medium">
                  ✕ {t("Lưu thất bại", "Save failed")}
                </span>
              )}
              {isAnswered && saveStatus === "idle" && (
                <span className="text-ink-muted">
                  ✓ {t("Đã ghi nhận", "Recorded")}
                </span>
              )}
            </div>
          </div>

          {/* Audio Player for listening questions */}
          {(currentUnit.requiresAudio || currentUnit.audioAssetId) && (
            <div className="rounded-xl border border-mint/60 bg-[#faf8ff] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-forest">
                <span aria-hidden="true">🔊</span>
                <span>{t("Phát âm mẫu câu hỏi (Luyện nghe)", "Listening question audio")}</span>
              </div>
              {currentUnit.audioAssetId ? (
                <AudioPlayer
                  assetId={currentUnit.audioAssetId}
                  title={t("Âm thanh câu hỏi", "Question audio")}
                />
              ) : (
                <p className="text-xs text-rose-600">
                  {t("Câu hỏi yêu cầu nghe nhưng chưa có file âm thanh.", "Audio required but no asset attached.")}
                </p>
              )}
            </div>
          )}

          {/* Question Prompt */}
          <div className="space-y-1.5 pt-2">
            <h2
              className="text-2xl font-bold text-ink leading-relaxed font-sans"
              lang="zh-Hans"
            >
              {currentUnit.prompt}
            </h2>

            {currentUnit.pinyin && (
              <p className="text-sm font-medium text-forest/90" lang="zh-Latn">
                {currentUnit.pinyin}
              </p>
            )}

            {currentUnit.translation && (
              <p className="text-xs text-ink-muted leading-5">
                {currentUnit.translation}
              </p>
            )}
          </div>
        </div>

        {/* Options List */}
        <div className="space-y-3 pt-2" role="radiogroup" aria-label={t("Lựa chọn trả lời", "Answer options")}>
          {currentUnit.options?.map((opt, idx) => {
            const numKey = idx + 1;
            const isCurrentlySelected = isRetrying
              ? retryAnswer === opt
              : !isAnswered
              ? selectedAnswer === opt
              : currentRecordedAnswer?.firstAnswer === opt;

            // Feedback styling (AC-09: Not color-only, includes text and badges)
            let optionStyle =
              "border-lavender/80 bg-white hover:border-forest/50 hover:bg-canvas text-ink";
            let indicator = null;

            if (isAnswered && !isRetrying && currentFeedback) {
              const isCorrectOpt = opt === currentFeedback.correctAnswer;
              const isUserFirstChoice = opt === currentRecordedAnswer?.firstAnswer;

              if (isCorrectOpt) {
                optionStyle = "border-emerald-500 bg-emerald-50/70 text-emerald-900 font-semibold";
                indicator = (
                  <span className="badge bg-emerald-100 text-emerald-800 shrink-0 ml-auto">
                    <span aria-hidden="true">✓</span> {t("Đáp án đúng", "Correct")}
                  </span>
                );
              } else if (isUserFirstChoice && !currentRecordedAnswer?.isCorrect) {
                optionStyle = "border-rose-400 bg-rose-50/70 text-rose-900 line-through opacity-85";
                indicator = (
                  <span className="badge bg-rose-100 text-rose-800 shrink-0 ml-auto">
                    <span aria-hidden="true">✕</span> {t("Bạn đã chọn", "Your choice")}
                  </span>
                );
              } else {
                optionStyle = "border-lavender/40 bg-white opacity-55 text-ink-muted";
              }
            } else if (isRetrying) {
              if (retryAnswer === opt) {
                optionStyle = "border-forest bg-mint/20 text-forest font-bold ring-2 ring-forest/20";
              } else {
                optionStyle = "border-lavender/80 bg-white hover:border-forest/50 text-ink";
              }
            } else if (isCurrentlySelected) {
              optionStyle = "border-forest bg-mint/25 text-forest font-bold ring-2 ring-forest/20";
            }

            const canSelect = !isAnswered || isRetrying;

            return (
              <button
                key={opt}
                type="button"
                role="radio"
                aria-checked={isCurrentlySelected}
                disabled={!canSelect || isSubmitting}
                onClick={() => {
                  if (!canSelect) return;
                  if (isRetrying) {
                    setRetryAnswer(opt);
                  } else {
                    setSelectedAnswer(opt);
                  }
                }}
                className={`w-full text-left min-h-12 rounded-xl border-2 p-4 transition-all flex items-center justify-between gap-3 text-sm focus-visible:outline-forest ${optionStyle} ${
                  canSelect ? "cursor-pointer" : "cursor-default"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-7 place-items-center rounded-lg bg-lavender/60 text-xs font-bold text-ink shrink-0">
                    {numKey}
                  </span>
                  <span className="leading-snug">{opt}</span>
                </div>
                {indicator}
              </button>
            );
          })}
        </div>

        {/* Submit Error */}
        {submitError && (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
            {submitError}
          </div>
        )}

        {/* Immediate Feedback Box (FR-04, FR-09, BR-01, AC-09) */}
        {isAnswered && currentFeedback && !isRetrying && (
          <div
            role="region"
            aria-label={t("Phản hồi câu trả lời", "Answer feedback")}
            className={`rounded-2xl border-2 p-5 space-y-3 ${
              currentRecordedAnswer?.isCorrect
                ? "border-emerald-300 bg-emerald-50/70"
                : "border-rose-300 bg-rose-50/70"
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`grid size-9 place-items-center rounded-full text-lg font-bold ${
                  currentRecordedAnswer?.isCorrect
                    ? "bg-emerald-600 text-white"
                    : "bg-rose-600 text-white"
                }`}
                aria-hidden="true"
              >
                {currentRecordedAnswer?.isCorrect ? "✓" : "✕"}
              </span>
              <div>
                <h3
                  className={`text-base font-bold ${
                    currentRecordedAnswer?.isCorrect ? "text-emerald-900" : "text-rose-900"
                  }`}
                >
                  {currentRecordedAnswer?.isCorrect
                    ? t("Chính xác! (+1 đơn vị)", "Correct! (+1 unit)")
                    : t("Chưa chính xác (0 đơn vị)", "Incorrect (0 units)")}
                </h3>
                {!currentRecordedAnswer?.isCorrect && (
                  <p className="text-xs text-rose-800 font-medium">
                    {t("Đáp án đúng: ", "Correct answer: ")}
                    <strong>{currentFeedback.correctAnswer}</strong>
                  </p>
                )}
              </div>
            </div>

            {/* Explanation */}
            {currentFeedback.explanation && (
              <div className="pt-2 border-t border-black/10 text-xs text-ink-muted leading-relaxed">
                <span className="font-bold text-ink">💡 {t("Giải thích chi tiết:", "Explanation:")}</span>{" "}
                {currentFeedback.explanation}
              </div>
            )}
          </div>
        )}

        {/* Retry Feedback Banner if user just retried for learning */}
        {retryFeedback && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-1 ${
              retryFeedback.isCorrect
                ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                : "bg-amber-50 border-amber-300 text-amber-900"
            }`}
          >
            <p className="font-bold flex items-center gap-1.5">
              <span>{retryFeedback.isCorrect ? "✓" : "ℹ️"}</span>
              {retryFeedback.isCorrect
                ? t("Thử lại: Chính xác! Bạn đã chọn đúng.", "Retry: Correct! You selected the right answer.")
                : t(
                    "Thử lại: Vẫn chưa đúng. Hãy đọc kỹ phần giải thích nhé.",
                    "Retry: Still incorrect. Please review the explanation carefully."
                  )}
            </p>
            <p className="text-[11px] opacity-90">
              {t(
                "Lưu ý: Điểm số của bài luyện được giữ nguyên theo câu trả lời đầu tiên (BR-01).",
                "Note: Your practice score is preserved from your first answer (BR-01)."
              )}
            </p>
          </div>
        )}

        {/* Retry Learning Notice (BR-01) */}
        {isRetrying && (
          <div className="rounded-xl bg-lavender/70 border border-lavender p-3 text-xs text-ink-muted space-y-1">
            <p className="font-bold text-ink">
              🔄 {t("Chế độ ôn tập kiến thức (BR-01)", "Practice Review Mode (BR-01)")}
            </p>
            <p className="text-[11px] leading-relaxed">
              {t(
                `Câu trả lời đầu tiên của bạn ("${currentRecordedAnswer?.firstAnswer}") đã được khóa để tính điểm (${
                  currentRecordedAnswer?.isCorrect ? "Đúng" : "Sai"
                }). Bạn có thể chọn phương án khác để kiểm tra kiến thức, điểm số sẽ không thay đổi.`,
                `Your first answer ("${currentRecordedAnswer?.firstAnswer}") is locked for scoring (${
                  currentRecordedAnswer?.isCorrect ? "Correct" : "Incorrect"
                }). You may pick another option to test your understanding, but your score remains unchanged.`
              )}
            </p>
          </div>
        )}

        {/* Bottom Actions Bar */}
        <div className="pt-4 border-t border-lavender flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIndex === 0 || isSubmitting}
              onClick={handlePrevious}
              className="secondary text-xs"
            >
              ← {t("Câu trước", "Previous")}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* If NOT answered yet: Submit Answer Button */}
            {!isAnswered && (
              <button
                type="button"
                disabled={!selectedAnswer || isSubmitting}
                onClick={handleSubmit}
                className="primary text-xs"
              >
                {isSubmitting ? (
                  <>
                    <span className="animate-spin inline-block mr-1">◌</span>
                    {t("Đang chấm điểm...", "Grading...")}
                  </>
                ) : (
                  <>
                    {t("Kiểm tra câu trả lời", "Check answer")}
                    <span className="text-[11px] opacity-75 hidden sm:inline">(Enter)</span>
                  </>
                )}
              </button>
            )}

            {/* If answered and NOT retrying: Show "Retry question" & "Next" */}
            {isAnswered && !isRetrying && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setIsRetrying(true);
                    setRetryAnswer("");
                    setRetryFeedback(null);
                  }}
                  className="secondary text-xs"
                  title={t("Chọn lại để ôn tập kiến thức (BR-01)", "Retry to practice understanding (BR-01)")}
                >
                  <span aria-hidden="true">🔄</span>
                  {t("Thử chọn lại câu này", "Retry question")}
                </button>

                <button
                  type="button"
                  onClick={handleNext}
                  className="primary text-xs"
                >
                  {currentIndex === units.length - 1
                    ? t("Xem kết quả bài luyện →", "View results →")
                    : t("Câu tiếp theo →", "Next question →")}
                  <span className="text-[11px] opacity-75 hidden sm:inline">(Enter)</span>
                </button>
              </>
            )}

            {/* If in Retrying mode: Show "Check Retry" and "Back to results" */}
            {isRetrying && (
              <>
                <button
                  type="button"
                  onClick={() => setIsRetrying(false)}
                  className="secondary text-xs"
                >
                  {t("Hủy thử lại", "Cancel retry")}
                </button>

                <button
                  type="button"
                  disabled={!retryAnswer || isSubmitting}
                  onClick={handleSubmit}
                  className="primary text-xs"
                >
                  {isSubmitting
                    ? t("Đang kiểm tra...", "Checking...")
                    : t("Kiểm tra lại", "Check again")}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
