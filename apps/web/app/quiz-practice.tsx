"use client";

import { AppIcon } from "./ui/app-icon";
import { CountUp } from "./ui/count-up";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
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
  type StudentProgress,
  type SubmitAnswerFeedback,
} from "./practice-api";
import { ExerciseFooter, ExerciseHeading, PracticeFrame, PracticeSkeleton } from "./practice/practice-frame";
import { PracticeThinking, usePracticeMascot } from "./practice/practice-mascot";
import styles from "./practice/practice-flow.module.css";
import { Modal } from "./ui/modal";
import { useUi } from "./ui-provider";

interface QuizPracticeViewProps {
  activityId: string;
  lessonTitle: string;
  metrics: StudentProgress | null;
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
  metrics,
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
  const [pdfSourceNames, setPdfSourceNames] = useState<string[]>();
  const mascot = usePracticeMascot("quiz", attempt?.id, pdfSourceNames);
  const resetMascot = mascot.reset;
  const [activityTitle, setActivityTitle] = useState("");
  const [instructions, setInstructions] = useState<string | undefined>();
  const [units, setUnits] = useState<PracticeUnit[]>([]);
  const [answersMap, setAnswersMap] = useState<Map<string, RecordedAnswer>>(new Map());
  const [feedbacksMap, setFeedbacksMap] = useState<Map<string, SubmitAnswerFeedback>>(new Map());
  const [progress, setProgress] = useState<PracticeProgress | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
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
        setPdfSourceNames(data.activity.pdfSourceNames);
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
              isCorrect: ans.isCorrect === true,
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
        setSubmitError(null);
        resetMascot();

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
    [activityId, getToken, locale, onStartNewAttempt, resetMascot, sessionKey, t]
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
    resetMascot();
  }, [currentIndex, resetMascot]);

  // 2. Submit Answer
  const handleSubmit = async () => {
    if (!currentUnit || !attempt || isSubmitting || attempt.status === "completed" || (isAnswered && !isRetrying)) return;
    const answerToSubmit = isRetrying ? retryAnswer : selectedAnswer;
    if (!answerToSubmit) return;

    setIsSubmitting(true);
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
      if (!("feedback" in res)) throw new Error("Expected scored quiz feedback");


      if (isRetrying) {
        // Feedback for learning retry
        setRetryFeedback({
          isCorrect: res.feedback.isCorrect,
          answer: answerToSubmit,
        });
      } else {
        mascot.record(res, answersMap.values());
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
      setSubmitError(formatPracticeError(err?.code || "SUBMIT_FAILED", err?.message, locale));
    } finally {
      setIsSubmitting(false);
    }
  };

  // 3. Navigation
  const handleNext = () => mascot.proceed(currentUnit?.id, () => {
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
  });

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
      if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.closest(".workspace-chat"))) {
        return;
      }

      if (!currentUnit || loading || isSubmitting || mascot.interlude || viewCompletedScreen || showPaletteModal || showShortcutsModal || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;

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
            setRetryFeedback(null);
          }
        }
      }

      // Enter to submit or next
      if (e.key === "Enter") {
        if (activeEl?.closest("button:not([role='radio']), a, summary")) return;
        if (!isAnswered && selectedAnswer) {
          e.preventDefault();
          handleSubmit();
        } else if (isRetrying && retryAnswer) {
          e.preventDefault();
          handleSubmit();
        } else if (isAnswered && !isRetrying) {
          e.preventDefault();
          handleNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentUnit,
    mascot.interlude,
    loading,
    isSubmitting,
    isAnswered,
    isRetrying,
    viewCompletedScreen,
    showPaletteModal,
    showShortcutsModal,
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

  const answeredCount = progress?.answeredUnits ?? answersMap.size;
  const totalCount = units.length;
  const score = progress?.score ?? attempt?.score ?? 0;

  // -------------------------------------------------------------
  // Render: Loading
  // -------------------------------------------------------------
  if (loading) return <PracticeSkeleton type="quiz" onExit={onExit} />;

  if (error || !attempt || units.length === 0) {
    return (
      <PracticeFrame onExit={onExit} done={0} total={1} metrics={metrics}>
        <div className={`${styles.result} ${styles.panel}`}>
          <h1>{t("Không thể tải bài luyện tập", "Unable to load practice")}</h1>
          <p className={styles.alert} role="alert">{error || t("Hoạt động này chưa có câu hỏi nào.", "This activity has no questions.")}</p>
          <button type="button" onClick={() => initAttempt(false)} className={styles.primary}>{t("Thử lại", "Try again")}</button>
        </div>
      </PracticeFrame>
    );
  }

  // -------------------------------------------------------------
  // Render: Completed Screen
  // -------------------------------------------------------------
  if (viewCompletedScreen) {
    const totalUnits = units.length;

    return (
      <PracticeFrame onExit={onExit} done={answeredCount} total={totalCount} metrics={metrics} score={score} wide mascot={mascot} tutor={{ attemptId: attempt.id }}>
      <PracticeCompletionGate key={attempt.id} attempt={attempt} onExit={onExit}>
      {(completion) => (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className={`${styles.result} ${styles.panel} space-y-4`}>
          {completion.score !== null && <PracticeResultMascot score={completion.score} />}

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
          <div className="mx-auto max-w-sm rounded-xl border border-line bg-white px-5 py-4 space-y-2">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              {t("Điểm số chính thức (Thang 100)", "Official score (100-point scale)")}
            </span>
            <div className="text-4xl font-extrabold text-forest tracking-tight tabular-nums">
              <CountUp to={completion.score ?? 0} from={0} duration={0.7} decimals={2} />{" "}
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
              className={styles.primary}
            >
              <span aria-hidden="true"><AppIcon name="refresh" size={18} /></span>
              {t("Luyện tập lại (Lượt mới)", "Practice again (New attempt)")}
            </button>
            <button
              type="button"
              onClick={() => {
                setAttempt(completion.attempt);
                setViewCompletedScreen(false);
                setCurrentIndex(0);
              }}
              className={styles.button}
            >
              {t("Xem lại các câu đã làm", "Review questions")}
            </button>
            <button
              type="button"
              onClick={onExit}
              className={styles.button}
            >
              {t("Quay lại bài học", "Back to lesson")}
            </button>
          </div>
        </div>

        {/* Question Review List */}
        <div className={`${styles.panel} space-y-4`}>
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
      </PracticeFrame>
    );
  }

  if (!currentUnit) return null;

  const canSelect = !isAnswered || isRetrying;
  const choice = isRetrying ? retryAnswer : isAnswered ? currentRecordedAnswer?.firstAnswer : selectedAnswer;
  const feedback = isRetrying ? retryFeedback : currentFeedback;
  const tone = feedback ? feedback.isCorrect ? "correct" : "incorrect" : undefined;
  const nextUnanswered = units.findIndex((unit, index) => index > currentIndex && !answersMap.has(unit.id));
  const skipIndex = nextUnanswered >= 0 ? nextUnanswered : units.findIndex((unit, index) => index < currentIndex && !answersMap.has(unit.id));
  const resultNext = isAnswered && currentIndex === totalCount - 1 && answeredCount === totalCount;
  const footerTitle = isSubmitting ? t("Đang ghi nhận…", "Saving answer…") :
    feedback ? feedback.isCorrect ? t("Chính xác", "Correct") : t("Chưa chính xác", "Not quite") :
      isRetrying ? t("Chọn lại để ôn tập", "Try another answer") :
        isAnswered ? t("Đã lưu câu trả lời", "Answer recorded") : t("Phân tích và ghi nhớ", "Feedback and review");
  const footerText = isAnswered ? t("Điểm được tính theo câu trả lời đầu tiên.", "Your first answer counts toward your score.") :
    t("Chọn đáp án rồi kiểm tra để xem lời giải.", "Choose an answer and check it to see the explanation.");

  return (
    <PracticeFrame onExit={onExit} done={answeredCount} total={totalCount} metrics={metrics} score={score} mascot={mascot}
      tutor={{ attemptId: attempt.id, unitId: currentUnit.id }} footer={
      <ExerciseFooter title={footerTitle} text={footerText} tone={tone}>
        {isRetrying ? <>
          <button type="button" className={styles.button} disabled={isSubmitting} onClick={() => { setIsRetrying(false); setSubmitError(null); }}>
            {t("Hủy thử lại", "Cancel retry")}
          </button>
          <button type="button" className={styles.primary} disabled={!retryAnswer || isSubmitting} onClick={handleSubmit}>
            {t("Kiểm tra lại", "Check again")}
          </button>
        </> : <>
          {currentIndex > 0 && <button type="button" className={styles.button} disabled={isSubmitting} onClick={handlePrevious}>
            <AppIcon name="previous" size={17} />{t("Câu trước", "Previous")}
          </button>}
          {isAnswered ? <>
            {attempt.status !== "completed" && <button type="button" className={styles.button} onClick={() => {
              setIsRetrying(true); setRetryAnswer(""); setRetryFeedback(null);
            }}>{t("Thử chọn lại", "Retry question")}</button>}
            <button type="button" className={styles.primary} onClick={handleNext}>
              {resultNext ? t("Xem kết quả", "View results") : t("Câu tiếp", "Next")}
            </button>
          </> : <>
            {skipIndex >= 0 && <button type="button" className={styles.button} disabled={isSubmitting} onClick={() => setCurrentIndex(skipIndex)}>
              {t("Bỏ qua tạm", "Skip for now")}
            </button>}
            <button type="button" className={styles.primary} disabled={!selectedAnswer || isSubmitting} onClick={handleSubmit}>
              {t("Kiểm tra câu trả lời", "Check answer")}
            </button>
          </>}
        </>}
      </ExerciseFooter>
    }>
      <ExerciseHeading type="quiz" title={t(`Câu hỏi ${currentIndex + 1} / ${totalCount}`, `Question ${currentIndex + 1} of ${totalCount}`)}
        detail={activityTitle && activityTitle !== lessonTitle ? `${lessonTitle} · ${activityTitle}` : lessonTitle}
        action={<div className={styles.quizHeadingActions}>
          <button type="button" className={styles.button} aria-label={t("Bảng câu hỏi", "Question palette")} onClick={() => setShowPaletteModal(true)}>
            <AppIcon name="clipboard" size={17} /><span>{answeredCount}/{totalCount}</span>
          </button>
          <button type="button" className={styles.button} aria-label={t("Phím tắt", "Keyboard shortcuts")} onClick={() => setShowShortcutsModal(true)}>
            <AppIcon name="info" size={16} />{t("Phím tắt", "Keyboard shortcuts")} <kbd className="hidden sm:inline">1–4 / A–D</kbd>
          </button>
        </div>} />
      <section key={currentUnit.id} className={styles.group} aria-labelledby="quiz-question-prompt" aria-busy={isSubmitting}>
        <div className={`${styles.panel} ${styles.quizPrompt}`}>
          {readingText && <details className={styles.passage}>
            <summary className={styles.label}>{t("Đọc lại bài giáo viên giao", "Reread the assigned passage")}<AppIcon name="book" size={19} /></summary>
            <p>{readingText}</p>
          </details>}
          <div className={styles.promptWithMascot}>
            <h2 id="quiz-question-prompt">{currentUnit.prompt}</h2>
            <PracticeThinking active={!isAnswered && !isSubmitting} />
          </div>
          {currentUnit.hasPdfImage && <PdfQuestionImage attemptId={attempt.id} unitId={currentUnit.id} />}
          {currentUnit.pinyin && <p className={styles.label} lang="zh-Latn">{currentUnit.pinyin}</p>}
          {currentUnit.translation && <p className={styles.label}>{currentUnit.translation}</p>}
        </div>
        {instructions && <p className={styles.label}>{instructions}</p>}
        {lessonAudio && lessonAudio !== currentUnit.audioAssetId && (
          <AudioPlayer assetId={lessonAudio} title={t("Audio bài giáo viên giao", "Assignment recording")} practiceRates={[1]} />
        )}
        {currentUnit.audioAssetId ? <AudioPlayer assetId={currentUnit.audioAssetId} title={t("Âm thanh câu hỏi", "Question audio")} practiceRates={[1]} />
          : currentUnit.requiresAudio && <p role="alert" className={styles.alert}>{t("Câu hỏi yêu cầu nghe nhưng chưa có bản thu.", "Audio is required for this question, but no recording is attached.")}</p>}
      </section>

      <div className={styles.group} role="radiogroup" aria-label={t("Lựa chọn trả lời", "Answer options")}>
        {currentUnit.options.map((option, index) => {
          const selected = choice === option;
          const correct = !canSelect && currentFeedback?.correctAnswer === option;
          const incorrect = !canSelect && selected && !correct;
          const status = correct ? "correct" : incorrect ? "incorrect" : selected ? "selected" : undefined;
          return <button key={index} type="button" role="radio" aria-checked={selected} disabled={!canSelect || isSubmitting}
            data-state={status} className={`${styles.pair} ${styles.quizOption}`}
            onClick={() => {
              if (isRetrying) { setRetryAnswer(option); setRetryFeedback(null); } else setSelectedAnswer(option);
            }}>
            <span className={styles.pairKey} aria-hidden="true">{String.fromCharCode(65 + index)}</span>
            <span className={styles.optionText}>{option}</span>
            {correct ? <span className={styles.optionState}><AppIcon name="check" size={16} />{t("Đáp án đúng", "Correct answer")}</span>
              : incorrect ? <span className={styles.optionState}><AppIcon name="close" size={16} />{t("Bạn đã chọn", "Your choice")}</span>
                : selected && <span className={styles.choiceDot} aria-hidden="true" />}
          </button>;
        })}
      </div>

      {submitError && <p role="alert" className={styles.alert}>{submitError}</p>}
      {isAnswered && currentFeedback && <section className={`${styles.panel} ${styles.quizReview}`} aria-label={t("Lời giải", "Explanation")}>
        <p><strong>{t("Đáp án đúng", "Correct answer")}</strong> · {currentFeedback.correctAnswer}</p>
        {currentFeedback.explanation && <p>{currentFeedback.explanation}</p>}
      </section>}

      <Modal open={showPaletteModal} onOpenChange={setShowPaletteModal} title={t("Bảng câu hỏi", "Question palette")}
        subtitle={t(`Đã trả lời ${answeredCount}/${totalCount} câu. Chọn số câu để chuyển nhanh.`, `Answered ${answeredCount}/${totalCount}. Pick a number to jump to that question.`)}
        closeLabel={t("Đóng", "Close")}>
        <div className="flex flex-wrap gap-2">
          {units.map((unit, index) => {
            const answer = answersMap.get(unit.id);
            const status = answer ? (answer.isCorrect ? t("đúng", "correct") : t("sai", "incorrect")) : t("chưa trả lời", "unanswered");
            return <button key={unit.id} type="button" disabled={isSubmitting} aria-current={index === currentIndex ? "step" : undefined}
              aria-label={t(`Câu ${index + 1}, ${status}`, `Question ${index + 1}, ${status}`)}
              className={`secondary min-w-11 px-2 ${index === currentIndex ? "!bg-forest !text-white" : answer ? answer.isCorrect ? "!bg-emerald-100 !text-emerald-900" : "!bg-rose-100 !text-rose-900" : ""}`}
              onClick={() => { setCurrentIndex(index); setShowPaletteModal(false); }}>
              {index + 1}
            </button>;
          })}
        </div>
      </Modal>
      <Modal open={showShortcutsModal} onOpenChange={setShowShortcutsModal} title={t("Phím tắt và cách tính điểm", "Keyboard shortcuts and scoring")}
        closeLabel={t("Đóng", "Close")}>
        <dl className="grid gap-3 text-sm">
          <div className="flex justify-between gap-3"><dt>{t("Chọn đáp án", "Choose an answer")}</dt><dd><kbd>1–4 / A–D</kbd></dd></div>
          <div className="flex justify-between gap-3"><dt>{t("Kiểm tra hoặc sang câu tiếp", "Check or move to the next question")}</dt><dd><kbd>Enter</kbd></dd></div>
        </dl>
        <p className="mt-4 text-sm text-ink-muted">{t("Điểm tính theo đáp án đầu tiên. Bạn có thể chọn lại để ôn tập.", "Your first answer counts toward your score. You can retry for review.")}</p>
      </Modal>
    </PracticeFrame>
  );
}
