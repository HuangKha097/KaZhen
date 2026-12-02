"use client";

import { AppIcon } from "./ui/app-icon";
import { CountUp } from "./ui/count-up";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioPlayer } from "./audio-player";
import { PracticeCompletionGate, PracticeResultMascot } from "./practice-completion";
import {
  formatPracticeError,
  generateOperationKey,
  getPracticeAttempt,
  getPracticeQuestionImage,
  startPracticeAttempt,
  submitPracticeAnswer,
  type PracticeAttempt,
  type PracticeProgress,
  type PracticeUnit,
  type RecordedAnswer,
  type SubmitAnswerFeedback,
} from "./practice-api";
import { AnimatedButton } from "./ui/animated-button";
import { PracticeSkeleton } from "./ui/workspace-skeletons";
import { Modal } from "./ui/modal";
import { useUi } from "./ui-provider";

interface QuizPracticeViewProps {
  activityId: string;
  lessonTitle: string;
  currentStreak?: number | null;
  onExit: () => void;
  onStartNewAttempt?: () => void;
  attemptId?: string;
  lessonAudio?: string;
  readingText?: string;
  passScore?: number | null;
}

function PdfQuestionImage({ attemptId, unitId }: { attemptId: string; unitId: string }) {
  const { getToken } = useAuth();
  const { t } = useUi();
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    let url = "";
    async function load() {
      const token = await getToken();
      request.signal.throwIfAborted();
      if (!token) throw new Error("Missing session");
      const image = await getPracticeQuestionImage(token, attemptId, unitId, request.signal);
      request.signal.throwIfAborted();
      url = URL.createObjectURL(image);
      setSource(url);
    }
    void load().catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => { request.abort(); if (url) URL.revokeObjectURL(url); };
  }, [attemptId, getToken, unitId]);

  if (failed) return <p role="status" className="text-sm text-ink-muted">{t("Chưa tải được hình của câu hỏi.", "The question image could not load.")}</p>;
  if (!source) return <p role="status" className="text-sm text-ink-muted">{t("Đang tải hình câu hỏi…", "Loading question image…")}</p>;
  return <img src={source} className="mx-auto max-h-80 max-w-full rounded-lg object-contain" alt={t("Hình minh họa từ tài liệu của câu hỏi", "Reference image for this question")} />;
}

export function QuizPracticeView({
  activityId,
  lessonTitle,
  currentStreak,
  onExit,
  onStartNewAttempt,
  attemptId,
  lessonAudio,
  readingText,
  passScore,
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

  // UX Popup Modals
  const [showPaletteModal, setShowPaletteModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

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
          if (forceNew) onStartNewAttempt?.();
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
    [activityId, getToken, locale, onStartNewAttempt, sessionKey, t]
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

      // Number and letter shortcuts match the visible A–D answer badges.
      if (["1", "2", "3", "4", "A", "B", "C", "D"].includes(e.key.toUpperCase())) {
        const optIdx = /^[1-4]$/.test(e.key)
          ? parseInt(e.key, 10) - 1
          : e.key.toUpperCase().charCodeAt(0) - 65;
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
  if (loading) return <PracticeSkeleton label={t("Đang mở bài luyện tập…", "Opening practice…")} />;

  if (error || !attempt || units.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-5">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-rose-100 text-rose-600 text-2xl font-bold">
          <AppIcon name="close" size={48} />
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
          <PracticeResultMascot score={completion.score} />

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
          <div className="mx-auto max-w-sm rounded-2xl border border-forest/20 bg-canvas p-6 space-y-2 shadow-xs">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              {t("Điểm số chính thức (Thang 100)", "Official score (100-point scale)")}
            </span>
            <div className="text-4xl font-extrabold text-forest tracking-tight tabular-nums">
              <CountUp to={Math.round(completion.score ?? 0)} from={0} duration={0.7} decimals={0} />{" "}
              <span className="text-xl font-normal text-ink-muted">/ 100</span>
            </div>
            {passScore != null && <p className="text-sm font-semibold">{(completion.rawScore ?? completion.score ?? 0) >= passScore ? t("Đạt yêu cầu", "Passed") : t("Chưa đạt yêu cầu", "Below passing score")} · {t(`Ngưỡng ${passScore}/100`, `Target ${passScore}/100`)}</p>}
            <p className="text-xs text-ink-muted pt-1 leading-relaxed">
              {t(
                `Trả lời đúng ${completion.progress.correctUnits} / ${totalUnits} câu (tính theo câu trả lời đầu tiên)`,
                `Answered ${completion.progress.correctUnits} / ${totalUnits} correct (based on first answer)`
              )}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handlePracticeAgain}
              className="primary active:scale-[0.98]"
            >
              <span aria-hidden="true"><AppIcon name="refresh" size={18} /></span>
              {t("Luyện tập lại (Lượt mới)", "Practice again (New attempt)")}
            </button>
            <button
              type="button"
              onClick={() => {
                setViewCompletedScreen(false);
                setCurrentIndex(0);
              }}
              className="secondary active:scale-[0.98]"
            >
              {t("Xem lại các câu đã làm", "Review questions")}
            </button>
            <button
              type="button"
              onClick={onExit}
              className="secondary active:scale-[0.98]"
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
                <details key={u.id} className="py-4 space-y-2">
                  <summary className="min-h-11 cursor-pointer space-x-3">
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
                      <span aria-hidden="true"><AppIcon name={isCorrect ? "check" : "close"} size={20} /></span>
                      {isCorrect ? t("Đúng", "Correct") : t("Sai", "Incorrect")}
                    </span>
                  </summary>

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
                        <AppIcon name="idea" size={20} /> {fb.explanation}
                      </p>
                    )}
                  </div>
                </details>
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
    progress?.rawScore !== undefined && progress?.rawScore !== null
      ? Math.round(progress.rawScore)
      : (attempt?.score !== null && attempt?.score !== undefined
          ? Math.round(attempt.score)
          : 0);

  return (
    <div className="space-y-5">
      {/* Top Header: Progress & Score */}
      <div className="rounded-2xl bg-white p-4 shadow-card sm:p-5 space-y-5 border border-line">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-canvas border border-line px-3 text-xs font-semibold text-ink transition-all hover:bg-lavender/50 active:scale-[0.98]"
              title={t("Thoát về bài học", "Exit to lesson")}
            >
              <AppIcon name="close" size={20} />
              {t("Tạm dừng", "Pause")}
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge bg-mint/50 text-forest font-bold">{t("Trắc nghiệm", "Quiz")}</span>
                <span className="text-[11px] text-ink-muted">{activityTitle}</span>
              </div>
              <h1 className="truncate text-base font-bold text-ink sm:text-lg">{lessonTitle}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPaletteModal(true)}
              className="secondary min-h-10 text-xs font-semibold"
              title={t("Mở bảng danh sách câu hỏi", "Open question palette")}
            >
              <AppIcon name="progress" size={16} />
              <span className="hidden sm:inline">{t("Bảng câu hỏi", "Questions")}</span>
              <span className="font-bold">({answeredCount}/{totalCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              className="secondary min-h-10 text-xs font-semibold"
              title={t("Phím tắt & Quy tắc chấm điểm", "Shortcuts & Scoring Rules")}
            >
              <AppIcon name="idea" size={16} />
              <span className="hidden sm:inline">{t("Hướng dẫn", "Guide")}</span>
            </button>
            {currentStreak !== null && currentStreak !== undefined && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-1.5 text-xs font-bold text-amber-800 shadow-xs">
                <AppIcon name="streak" size={20} />
                {t(`${currentStreak} ngày`, `${currentStreak} days`)}
              </span>
            )}
            <div className="rounded-xl bg-canvas border border-line px-3.5 py-1.5 text-right shadow-xs">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">{t("Điểm số", "Score")}</span>
              <span className="text-lg font-extrabold text-forest tabular-nums">{currentScoreDisplay}</span>
              <span className="ml-1 text-xs text-ink-muted">/ 100</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5 font-semibold text-forest">
              {t(`Tiến độ câu hỏi: ${answeredCount}/${totalCount}`, `Question progress: ${answeredCount}/${totalCount}`)}
            </span>
            <span>{t(`Hoàn thành ${progressPercent}%`, `${progressPercent}% complete`)}</span>
          </div>
          <div className="flex h-2 gap-1" role="progressbar" aria-valuenow={answeredCount} aria-valuemin={0} aria-valuemax={totalCount} aria-label={t("Tiến độ hoàn thành", "Completion progress")}>
            {units.map((unit, idx) => {
              const answer = answersMap.get(unit.id);
              return (
                <span
                  key={unit.id}
                  className={`min-w-0 flex-1 rounded-full ${
                    answer ? (answer.isCorrect ? "bg-emerald-600" : "bg-rose-600") : "bg-lavender"
                  } ${idx === currentIndex ? "ring-1 ring-forest ring-offset-1" : ""}`}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)]">
      <div className="min-w-0 space-y-4">
      {/* Main Question Card */}
      <div key={currentUnit.id} className="practice-question rounded-2xl bg-white p-5 shadow-card sm:p-6 space-y-5 border border-line">
        {/* Unit header / audio if listening */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest">
              <AppIcon name="headphones" size={18} />
              {t(`Câu hỏi ${currentIndex + 1} / ${units.length}`, `Question ${currentIndex + 1} of ${units.length}`)}
            </span>

            {/* Persistence status badge (BR-06) */}
            <div className="text-[11px] flex items-center gap-1.5">
              {saveStatus === "saving" && (
                <span className="text-amber-700 font-medium animate-pulse">
                  <AppIcon name="clock" size={16} /> {t("Đang ghi nhận...", "Saving answer...")}
                </span>
              )}
              {saveStatus === "saved" && (
                <span className="text-emerald-700 font-medium">
                  <AppIcon name="check" size={16} /> {t("Đã lưu câu trả lời", "Answer saved")}
                </span>
              )}
              {saveStatus === "error" && (
                <span className="text-rose-700 font-medium">
                  <AppIcon name="close" size={16} /> {t("Lưu thất bại", "Save failed")}
                </span>
              )}
              {isAnswered && saveStatus === "idle" && (
                <span className="text-ink-muted">
                  <AppIcon name="check" size={16} /> {t("Đã ghi nhận", "Recorded")}
                </span>
              )}
            </div>
          </div>

          {lessonAudio && <AudioPlayer assetId={lessonAudio} title={t("Audio bài giáo viên giao", "Assignment recording")} />}
          {readingText && (
            <details className="rounded-2xl border border-line bg-canvas p-4 text-sm">
              <summary className="cursor-pointer font-bold text-forest">{t("Đọc lại bài giáo viên giao", "Reread the assigned passage")}</summary>
              <div lang="zh-Hans" className="mt-3 whitespace-pre-wrap break-words leading-relaxed">{readingText}</div>
            </details>
          )}

          {/* Audio Player for listening questions */}
          {(currentUnit.requiresAudio || currentUnit.audioAssetId) && (
            <div className="rounded-2xl bg-canvas border border-line/80 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-forest">
                <span aria-hidden="true"><AppIcon name="speaker" size={18} /></span>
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
              className="text-2xl font-extrabold leading-relaxed text-ink sm:text-3xl"
            >
              {currentUnit.prompt}
            </h2>

            {currentUnit.hasPdfImage && attempt && <PdfQuestionImage key={`${attempt.id}:${currentUnit.id}`} attemptId={attempt.id} unitId={currentUnit.id} />}

            {currentUnit.pinyin && (
              <p className="text-sm font-semibold text-forest/90" lang="zh-Latn">
                {currentUnit.pinyin}
              </p>
            )}

            {currentUnit.translation && (
              <p className="text-xs text-ink-muted leading-relaxed">
                {currentUnit.translation}
              </p>
            )}
          </div>
        </div>
      </div>

        {/* Options List */}
        <div className="space-y-2" role="radiogroup" aria-label={t("Lựa chọn trả lời", "Answer options")}>
          <div className="flex flex-wrap justify-between gap-2 px-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            <span>{t("Các phương án lựa chọn", "Answer choices")}</span>
            <span>{t("Phím tắt: [1–4] / [A–D]", "Keys: [1–4] / [A–D]")}</span>
          </div>
          {currentUnit.options?.map((opt, idx) => {
            const numKey = idx + 1;
            const isCurrentlySelected = isRetrying
              ? retryAnswer === opt
              : !isAnswered
              ? selectedAnswer === opt
              : currentRecordedAnswer?.firstAnswer === opt;

            // Feedback styling (AC-09: Not color-only, includes text and badges)
            let optionStyle =
              "border-line bg-white hover:border-forest/50 hover:bg-canvas text-ink shadow-xs";
            let indicator = null;

            if (isAnswered && !isRetrying && currentFeedback) {
              const isCorrectOpt = opt === currentFeedback.correctAnswer;
              const isUserFirstChoice = opt === currentRecordedAnswer?.firstAnswer;

              if (isCorrectOpt) {
                optionStyle = "border-emerald-500 bg-emerald-50/70 text-emerald-950 font-semibold shadow-xs";
                indicator = (
                  <span className="badge bg-emerald-100 text-emerald-800 shrink-0 ml-auto font-bold">
                    <span aria-hidden="true"><AppIcon name="check" size={16} /></span> {t("Đáp án đúng", "Correct")}
                  </span>
                );
              } else if (isUserFirstChoice && !currentRecordedAnswer?.isCorrect) {
                optionStyle = "border-rose-400 bg-rose-50 text-rose-950";
                indicator = (
                  <span className="badge bg-rose-100 text-rose-800 shrink-0 ml-auto font-bold">
                    <span aria-hidden="true"><AppIcon name="close" size={16} /></span> {t("Bạn đã chọn", "Your choice")}
                  </span>
                );
              } else {
                optionStyle = "border-line/60 bg-white text-ink-muted opacity-80";
              }
            } else if (isRetrying) {
              if (retryAnswer === opt) {
                optionStyle = "border-forest bg-mint/20 text-forest font-bold ring-2 ring-forest/20 shadow-xs";
              } else {
                optionStyle = "border-line bg-white hover:border-forest/50 text-ink shadow-xs";
              }
            } else if (isCurrentlySelected) {
              optionStyle = "border-forest bg-mint/20 text-forest font-bold ring-2 ring-forest/20 shadow-xs";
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
                className={`practice-option w-full min-h-[56px] rounded-2xl border-2 p-3.5 text-left shadow-xs transition-all sm:p-4 flex flex-wrap items-center justify-between gap-3 text-sm focus-visible:outline-forest active:scale-[0.98] ${optionStyle} ${
                  canSelect ? "cursor-pointer" : "cursor-default"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`grid size-8 place-items-center rounded-xl text-xs font-bold shrink-0 transition-colors ${
                    isCurrentlySelected ? "bg-forest text-white" : "bg-lavender/70 text-ink"
                  }`}>
                    {String.fromCharCode(64 + numKey)}
                  </span>
                  <span className="leading-snug">{opt}</span>
                </div>
                {indicator}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1" aria-busy={isSubmitting}>
          {/* If NOT answered yet: Submit Answer Button */}
          {!isAnswered && (
            <AnimatedButton
              type="button"
              disabled={!selectedAnswer || isSubmitting}
              onClick={handleSubmit}
              className="primary text-xs py-2.5 px-4 active:scale-[0.98]"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="loading-spinner size-3.5" aria-hidden="true" />
                  <span>{t("Đang chấm điểm…", "Grading…")}</span>
                </span>
              ) : (
                <>
                  {t("Kiểm tra câu trả lời", "Check answer")}
                  <span className="text-[11px] opacity-75 hidden sm:inline">(Enter)</span>
                </>
              )}
            </AnimatedButton>
          )}

          {/* If in Retrying mode: Show "Check Retry" and "Back to results" */}
          {isRetrying && (
            <>
              <button
                type="button"
                onClick={() => setIsRetrying(false)}
                className="secondary text-xs py-2 px-3.5 active:scale-[0.98]"
              >
                {t("Hủy thử lại", "Cancel retry")}
              </button>

              <button
                type="button"
                disabled={!retryAnswer || isSubmitting}
                onClick={handleSubmit}
                className="primary text-xs py-2.5 px-4 active:scale-[0.98]"
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <span className="loading-spinner size-3.5" aria-hidden="true" />
                    <span>{t("Đang kiểm tra...", "Checking...")}</span>
                  </span>
                ) : (
                  t("Kiểm tra lại", "Check again")
                )}
              </button>
            </>
          )}
        </div>
        {/* Submit Error */}
        {submitError && (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
            {submitError}
          </div>
        )}
      </div>

      <aside className={`min-w-0 space-y-4 rounded-2xl bg-white p-5 shadow-card sm:p-6 ${!isAnswered && !isRetrying ? "hidden lg:block" : "practice-feedback"}`} aria-label={t("Phân tích và ghi nhớ", "Feedback and review")}>
        {!isAnswered && <div className="rounded-xl bg-lavender/70 p-5"><h2 className="font-bold text-ink">{t("Phân tích & ghi nhớ chi tiết", "Feedback and review")}</h2><p className="mt-2 text-sm text-ink-muted">{t("Chọn đáp án và kiểm tra để xem kết quả, đáp án đúng và lời giải thích.", "Choose an answer and check it to see the result, correct answer and explanation.")}</p></div>}

        {/* Immediate Feedback Box (FR-04, FR-09, BR-01, AC-09) */}
        {isAnswered && currentFeedback && !isRetrying && (
          <div
            role="status"
            aria-label={t("Phản hồi câu trả lời", "Answer feedback")}
            className={`rounded-xl p-5 space-y-3 ${
              currentRecordedAnswer?.isCorrect
                ? "bg-lavender/70"
                : "bg-rose-50"
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                key={currentRecordedAnswer?.isCorrect ? "correct" : "incorrect"}
                className="grid size-9 place-items-center shrink-0 animate-bump"
                aria-hidden="true"
              >
                {currentRecordedAnswer?.isCorrect ? <AppIcon name="check" size={38} /> : <AppIcon name="close" size={38} />}
              </span>
              <div>
                <h3
                  className={`text-base font-bold ${
                    currentRecordedAnswer?.isCorrect ? "text-emerald-900" : "text-rose-900"
                  }`}
                >
                  {currentRecordedAnswer?.isCorrect
                    ? t("Chính xác!", "Correct!")
                    : t("Chưa chính xác", "Incorrect")}
                </h3>
                {!currentRecordedAnswer?.isCorrect && (
                  <p className="text-xs text-rose-800 font-medium">
                    {t("Đáp án đúng: ", "Correct answer: ")}
                    <strong>{currentFeedback.correctAnswer}</strong>
                  </p>
                )}
              </div>
            </div>

          </div>
        )}

        {isAnswered && currentFeedback && <div className="space-y-4 border-t border-lavender pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xs font-bold uppercase tracking-wide text-ink-muted">{t("Phân tích & ghi nhớ chi tiết", "Detailed review")}</h2><span className="badge bg-mint text-forest">{t("Đáp án đã xác nhận", "Verified answer")}</span></div>
          <div className="flex items-center gap-4 rounded-xl bg-canvas p-4">
            <span className="min-w-0 break-words rounded-xl bg-white px-3 py-2 text-center text-3xl font-bold text-forest" lang="zh-Hans">{currentFeedback.correctAnswer}</span>
            <div className="min-w-0"><p className="text-[11px] font-bold uppercase text-ink-muted">{t("Đáp án đúng", "Correct answer")}</p><p className="break-words text-sm font-semibold text-ink">{currentFeedback.correctAnswer}</p></div>
          </div>
          {currentFeedback.explanation && <div className="rounded-xl bg-lavender/60 p-4 text-xs leading-relaxed text-ink-muted"><strong className="mb-1 block text-forest">{t("Ghi nhớ", "Remember")}</strong>{currentFeedback.explanation}</div>}
        </div>}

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
              <span><AppIcon name={retryFeedback.isCorrect ? "check" : "idea"} size={24} /></span>
              {retryFeedback.isCorrect
                ? t("Thử lại: Chính xác! Bạn đã chọn đúng.", "Retry: Correct! You selected the right answer.")
                : t(
                    "Thử lại: Vẫn chưa đúng. Hãy đọc kỹ phần giải thích nhé.",
                    "Retry: Still incorrect. Please review the explanation carefully."
                  )}
            </p>
            <p className="text-[11px] opacity-90">
              {t(
                "Lưu ý: Điểm số của bài luyện được giữ nguyên theo câu trả lời đầu tiên.",
                "Note: Your practice score is preserved from your first answer."
              )}
            </p>
          </div>
        )}

        {/* Retry Learning Notice (BR-01) */}
        {isRetrying && (
          <div className="rounded-xl bg-lavender/70 border border-lavender p-3 text-xs text-ink-muted space-y-1">
            <p className="font-bold text-ink">
              <AppIcon name="refresh" size={20} /> {t("Ôn tập kiến thức", "Practice review")}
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
        {isAnswered && <p className="text-[11px] leading-relaxed text-ink-muted">{t("Điểm của lượt này chỉ tính đáp án đầu tiên. Chọn lại để ôn tập không đổi điểm.", "This attempt is scored from the first answer. Retrying for review does not change the score.")}</p>}
      </aside>
      </div>

        {/* Bottom Actions Bar */}
        <div className="ux-sticky-bar ux-practice-actions flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIndex === 0 || isSubmitting}
              onClick={handlePrevious}
              className="secondary text-xs active:scale-[0.98]"
            >
              <AppIcon name="back" size={16} /> {t("Câu trước", "Previous")}
            </button>
            <button
              type="button"
              onClick={() => setShowPaletteModal(true)}
              className="secondary text-xs active:scale-[0.98]"
            >
              <AppIcon name="progress" size={16} />
              {t(`Câu ${currentIndex + 1}/${units.length}`, `Q ${currentIndex + 1}/${units.length}`)}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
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
                  className="secondary text-xs active:scale-[0.98]"
                  title={t("Chọn lại để ôn tập kiến thức", "Retry to practice understanding")}
                >
                  <span aria-hidden="true"><AppIcon name="refresh" size={16} /></span>
                  {t("Thử chọn lại câu này", "Retry question")}
                </button>

                <button
                  type="button"
                  onClick={handleNext}
                  className="primary text-xs active:scale-[0.98]"
                >
                  {currentIndex === units.length - 1
                    ? t("Xem kết quả bài luyện", "View results")
                    : t("Câu tiếp theo", "Next question")}
                  <AppIcon name="next" size={16} />
                  <span className="text-[11px] opacity-75 hidden sm:inline">(Enter)</span>
                </button>
              </>
            )}
          </div>
        </div>

      {/* Question Palette Modal */}
      <Modal
        open={showPaletteModal}
        onOpenChange={setShowPaletteModal}
        title={t("Bảng danh sách câu hỏi", "Question Palette")}
        subtitle={t(
          `Đã hoàn thành ${answeredCount} / ${totalCount} câu hỏi. Chạm vào số câu để chuyển nhanh.`,
          `Completed ${answeredCount} / ${totalCount} questions. Tap any number to jump.`
        )}
        closeLabel={t("Đóng", "Close")}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-full bg-emerald-500" />
              {t("Trả lời đúng", "Correct")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-full bg-rose-500" />
              {t("Trả lời sai", "Incorrect")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-full bg-lavender border border-line" />
              {t("Chưa trả lời", "Unanswered")}
            </span>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2.5">
            {units.map((unit, idx) => {
              const ans = answersMap.get(unit.id);
              const isCurrent = idx === currentIndex;
              let btnClass = "bg-canvas border-line text-ink hover:border-forest/50";
              if (ans) {
                btnClass = ans.isCorrect
                  ? "bg-emerald-50 border-emerald-400 text-emerald-900 font-bold"
                  : "bg-rose-50 border-rose-400 text-rose-900 font-bold";
              }
              if (isCurrent) {
                btnClass += " ring-2 ring-forest ring-offset-1";
              }
              return (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => {
                    setCurrentIndex(idx);
                    setShowPaletteModal(false);
                  }}
                  className={`min-h-11 rounded-xl border p-2 text-center text-sm font-semibold transition ${btnClass}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Keyboard Shortcuts & Scoring Rules Modal */}
      <Modal
        open={showShortcutsModal}
        onOpenChange={setShowShortcutsModal}
        title={t("Phím tắt & Quy tắc tính điểm", "Keyboard Shortcuts & Scoring Rules")}
        subtitle={t(
          "Dùng phím tắt để chọn đáp án hoặc chuyển câu.",
          "Use keyboard shortcuts to choose an answer or move between questions."
        )}
        closeLabel={t("Đóng", "Close")}
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-line bg-canvas p-4 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-forest">
              {t("Phím tắt bàn phím", "Keyboard Shortcuts")}
            </p>
            <div className="grid gap-2 text-xs">
              <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60">
                <span className="text-ink-muted">{t("Chọn phương án trả lời", "Select answer choice")}</span>
                <kbd className="rounded-lg bg-white border border-line px-2 py-1 font-mono font-bold text-ink">1 – 4 / A – D</kbd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60">
                <span className="text-ink-muted">{t("Kiểm tra đáp án / Câu tiếp theo", "Check answer / Next question")}</span>
                <kbd className="rounded-lg bg-white border border-line px-2 py-1 font-mono font-bold text-ink">Enter</kbd>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-forest/20 bg-mint/25 p-4 space-y-1.5 text-xs">
            <p className="font-bold text-forest">
              {t("Quy tắc tính điểm câu trả lời đầu tiên", "First-Answer Scoring Rule")}
            </p>
            <p className="text-ink-muted leading-relaxed">
              {t(
                "Điểm số chính thức của lượt luyện tập được ghi nhận dựa trên câu trả lời đầu tiên của bạn ở mỗi câu hỏi. Nếu chọn sai, bạn vẫn có thể bấm 'Thử chọn lại câu này' để ôn lại kiến thức mà không làm thay đổi điểm.",
                "Your official attempt score is recorded based on your first answer to each question. If incorrect, you can still click 'Retry question' to review without altering your score."
              )}
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
