"use client";

import { AppIcon } from "./ui/app-icon";
import { CountUp } from "./ui/count-up";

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
import { AnimatedButton } from "./ui/animated-button";
import { LoadingState } from "./ui/loading-state";
import { Modal } from "./ui/modal";
import { useUi } from "./ui-provider";

interface MatchingPracticeViewProps {
  activityId: string;
  lessonTitle: string;
  currentStreak?: number | null;
  onExit: () => void;
  onStartNewAttempt?: () => void;
  attemptId?: string;
}

interface HanziCard {
  unitId: string;
  hanzi: string;
  pinyin?: string;
  keyLabel: string;
}

interface MeaningCard {
  unitId: string;
  meaning: string;
  keyLabel: string;
}

// Utility: Fisher-Yates shuffle
function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i]!;
    result[i] = result[j]!;
    result[j] = temp;
  }
  return result;
}

const HANZI_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const MEANING_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];

export function MatchingPracticeView({
  activityId,
  lessonTitle,
  currentStreak,
  onExit,
  onStartNewAttempt,
  attemptId,
}: MatchingPracticeViewProps) {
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

  // Cards layout
  const [hanziCards, setHanziCards] = useState<HanziCard[]>([]);
  const [meaningCards, setMeaningCards] = useState<MeaningCard[]>([]);

  // Selection state
  const [selectedHanziId, setSelectedHanziId] = useState<string | null>(null);
  const [selectedMeaningId, setSelectedMeaningId] = useState<string | null>(null);

  // Solved cards set (cards that are successfully paired)
  const [solvedUnitIds, setSolvedUnitIds] = useState<Set<string>>(new Set());

  // Transient pairing feedback: { hanziId, meaningId, isCorrect }
  const [pairFeedback, setPairFeedback] = useState<{
    hanziId: string;
    meaningId: string;
    isCorrect: boolean;
  } | null>(null);

  const [isEvaluating, setIsEvaluating] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [viewCompletedScreen, setViewCompletedScreen] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

  const sessionKey = `kazhen_matching_attempt_${userId}_${activityId}`;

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
            generateOperationKey("start_match")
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

        // Build answers map and determine already solved units
        const ansMap = new Map<string, RecordedAnswer>();
        const fbMap = new Map<string, SubmitAnswerFeedback>();
        const solved = new Set<string>();

        for (const ans of data.answers) {
          ansMap.set(ans.unitId, ans);
          const answeredUnit = data.activity.units.find((unit: PracticeUnit) => unit.id === ans.unitId);
          if (answeredUnit?.correctAnswer) fbMap.set(ans.unitId, {
            isCorrect: ans.isCorrect,
            correctAnswer: answeredUnit.correctAnswer,
            explanation: answeredUnit.explanation || "",
            submittedAnswer: ans.firstAnswer,
          });
          // If first answer was correct, consider it solved already
          if (ans.isCorrect) {
            solved.add(ans.unitId);
          }
        }

        setAnswersMap(ansMap);
        setFeedbacksMap(fbMap);
        setSolvedUnitIds(solved);
        setSelectedHanziId(null);
        setSelectedMeaningId(null);
        setPairFeedback(null);
        setSaveError(null);

        // Build cards
        const rawUnits: PracticeUnit[] = data.activity.units;
        const hCards: HanziCard[] = rawUnits.map((u, idx) => ({
          unitId: u.id,
          hanzi: u.prompt,
          pinyin: u.pinyin,
          keyLabel: HANZI_KEYS[idx % HANZI_KEYS.length] || `${idx + 1}`,
        }));

        const mCards: MeaningCard[] = rawUnits.map((u) => ({
          unitId: u.id,
          meaning: u.correctAnswer || u.translation || "",
          keyLabel: "",
        }));

        // Shuffle meaning cards so they are not in the same order as Hanzi
        const shuffledMeanings = shuffleArray(mCards).map((m, idx) => ({
          ...m,
          keyLabel: MEANING_KEYS[idx % MEANING_KEYS.length] || `${String.fromCharCode(65 + idx)}`,
        }));

        setHanziCards(hCards);
        setMeaningCards(shuffledMeanings);

        if (data.attempt.status === "completed" || (data.progress.isComplete && solved.size >= rawUnits.length)) {
          setViewCompletedScreen(true);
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

  // 2. Handle Pairing Evaluation
  const evaluatePair = useCallback(
    async (hanziId: string, meaningId: string) => {
      if (!attempt || isEvaluating) return;
      setIsEvaluating(true);

      const targetUnit = units.find((u) => u.id === hanziId);
      const chosenMeaningCard = meaningCards.find((m) => m.unitId === meaningId);

      if (!targetUnit || !chosenMeaningCard) {
        setIsEvaluating(false);
        return;
      }

      const submittedAnswer = chosenMeaningCard.meaning;
      setSaveError(null);

      try {
        const token = await getToken();
        if (!token) throw { code: "SESSION_EXPIRED" };

        const isAlreadyAnswered = answersMap.has(hanziId);
        const opKey = generateOperationKey(isAlreadyAnswered ? "retry_match" : "match");

        const res = await submitPracticeAnswer(
          token,
          attempt.id,
          hanziId,
          submittedAnswer,
          opKey
        );
        const isCorrect = res.feedback.isCorrect;
        setFeedbacksMap((prev) => new Map(prev).set(hanziId, res.feedback));
        setPairFeedback({ hanziId, meaningId, isCorrect });

        // Update progress and attempt score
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

        // If this was first answer submission, save to answersMap
        if (!isAlreadyAnswered) {
          setAnswersMap((prev) => {
            const next = new Map(prev);
            next.set(hanziId, {
              id: res.id,
              unitId: res.unitId,
              firstAnswer: res.firstAnswer,
              isCorrect: res.isCorrect,
              scoreUnits: res.scoreUnits,
              acceptedAt: res.acceptedAt,
            });
            return next;
          });
        }

        // Handle animation / resolution delay
        setTimeout(() => {
          if (isCorrect) {
            // Pair is matched!
            setSolvedUnitIds((prev) => {
              const next = new Set(prev);
              next.add(hanziId);

              // Check if all units solved
              if (next.size >= units.length) {
                setTimeout(() => setViewCompletedScreen(true), 500);
              }
              return next;
            });
          }

          // Clear selection and feedback
          setSelectedHanziId(null);
          setSelectedMeaningId(null);
          setPairFeedback(null);
          setIsEvaluating(false);
        }, 900);
      } catch (err: any) {
        setSaveError(formatPracticeError(err?.code || "SUBMIT_FAILED", err?.message, locale));
        // Reset selections on error
        setTimeout(() => {
          setSelectedHanziId(null);
          setSelectedMeaningId(null);
          setPairFeedback(null);
          setIsEvaluating(false);
        }, 900);
      }
    },
    [answersMap, attempt, isEvaluating, meaningCards, units, getToken, locale]
  );

  // 3. Selection Handlers
  const handleSelectHanzi = (unitId: string) => {
    if (isEvaluating || solvedUnitIds.has(unitId)) return;
    if (selectedHanziId === unitId) {
      setSelectedHanziId(null); // Deselect
    } else {
      setSelectedHanziId(unitId);
    }
  };

  const handleSelectMeaning = (unitId: string) => {
    if (isEvaluating || solvedUnitIds.has(unitId)) return;
    if (selectedMeaningId === unitId) {
      setSelectedMeaningId(null); // Deselect
    } else {
      setSelectedMeaningId(unitId);
    }
  };

  // 4. Keyboard Shortcuts for accessibility (AC-09, FR-05)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")) {
        return;
      }

      if (loading || isEvaluating || viewCompletedScreen) return;

      const keyUpper = e.key.toUpperCase();

      // Hanzi keys: 1-9
      const hCard = hanziCards.find((h) => h.keyLabel === e.key);
      if (hCard && !solvedUnitIds.has(hCard.unitId)) {
        handleSelectHanzi(hCard.unitId);
        return;
      }

      // Meaning keys: A-I
      const mCard = meaningCards.find((m) => m.keyLabel === keyUpper);
      if (mCard && !solvedUnitIds.has(mCard.unitId)) {
        handleSelectMeaning(mCard.unitId);
        return;
      }

      // Escape to clear selection
      if (e.key === "Escape") {
        setSelectedHanziId(null);
        setSelectedMeaningId(null);
      }
      if (e.key === "Enter" && selectedHanziId && selectedMeaningId &&
          (activeEl?.tagName !== "BUTTON" || activeEl.hasAttribute("data-pair-card"))) {
        e.preventDefault();
        void evaluatePair(selectedHanziId, selectedMeaningId);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    hanziCards,
    meaningCards,
    solvedUnitIds,
    loading,
    isEvaluating,
    viewCompletedScreen,
    selectedHanziId,
    selectedMeaningId,
    evaluatePair,
  ]);

  // Restart practice (BR-01: Creates a new attempt)
  const handlePracticeAgain = () => {
    explicitAttemptId.current = undefined;
    setViewCompletedScreen(false);
    initAttempt(true);
  };

  const solvedCount = solvedUnitIds.size;
  const totalCount = units.length;
  const progressPercent = totalCount > 0 ? Math.round((solvedCount / totalCount) * 100) : 0;

  const currentScoreDisplay =
    progress?.rawScore !== undefined && progress?.rawScore !== null
      ? Math.round(progress.rawScore)
      : (attempt?.score !== null && attempt?.score !== undefined
          ? Math.round(attempt.score)
          : 0);
  const featureUnit = units.find((unit) => unit.id === selectedHanziId) ?? units.find((unit) => !solvedUnitIds.has(unit.id)) ?? units[0];
  const featureFeedback = featureUnit ? feedbacksMap.get(featureUnit.id) : undefined;
  const selectedMeaningCard = meaningCards.find((card) => card.unitId === selectedMeaningId);

  // -------------------------------------------------------------
  // Render: Loading
  // -------------------------------------------------------------
  if (loading) return <LoadingState scope="page" label={t("Đang mở bài luyện tập…", "Opening practice…")} />;

  if (error || !attempt || units.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-5">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-rose-100 text-rose-600 text-2xl font-bold">
          <AppIcon name="close" size={48} />
        </div>
        <h2 className="text-xl font-bold text-ink">
          {t("Không thể tải trò chơi ghép cặp", "Unable to load matching game")}
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          {error || t("Hoạt động này chưa có cặp ghép nào.", "This activity has no matching pairs.")}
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
        <div className="rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-6 border border-line">
          <div className="mx-auto grid size-20 place-items-center rounded-3xl bg-mint/40 text-forest text-4xl shadow-xs animate-bump">
            <AppIcon name="puzzle" size={48} />
          </div>

          <div className="space-y-2">
            <span className="badge bg-mint/60 text-forest text-xs font-bold">
              {t("Hoàn thành trò chơi ghép cặp", "Matching game completed")}
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {t("Chúc mừng bạn đã ghép đúng tất cả các cặp!", "Congratulations on matching all pairs!")}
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
            <p className="text-xs text-ink-muted pt-1 leading-relaxed">
              {t(
                `Ghép đúng ngay lần đầu ${completion.progress.correctUnits} / ${totalUnits} cặp (chấm theo lựa chọn đầu tiên - BR-01)`,
                `${completion.progress.correctUnits} / ${totalUnits} pairs correct on first try (scored on first choice - BR-01)`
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
              {t("Chơi lại (Lượt mới)", "Play again (New attempt)")}
            </button>
            <button
              type="button"
              onClick={() => setViewCompletedScreen(false)}
              className="secondary active:scale-[0.98]"
            >
              {t("Xem lại các cặp", "Review pairs")}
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

        {/* Pairs Review List */}
        <div className="rounded-2xl bg-white p-6 shadow-card space-y-4">
          <h2 className="text-base font-bold text-ink">
            {t("Tổng kết chi tiết các cặp từ", "Vocabulary pairs review")}
          </h2>
          <div className="divide-y divide-lavender/60">
            {units.map((u, idx) => {
              const ans = answersMap.get(u.id);
              const wasFirstCorrect = ans?.isCorrect ?? false;

              return (
                <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-ink" lang="zh-Hans">
                        {u.prompt}
                      </span>
                      {u.pinyin && (
                        <span className="text-xs text-forest/90 font-medium" lang="zh-Latn">
                          ({u.pinyin})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {t("Nghĩa: ", "Meaning: ")}
                      <strong className="text-ink">{u.correctAnswer || u.translation}</strong>
                    </p>
                  </div>

                  <div>
                    <span
                      className={`badge ${
                        wasFirstCorrect
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      <span aria-hidden="true"><AppIcon name={wasFirstCorrect ? "check" : "close"} size={20} /></span>
                      {wasFirstCorrect
                        ? t("Lần đầu đúng", "First try correct")
                        : t("Lần đầu sai", "First try incorrect")}
                    </span>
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
  // Render: Active Matching Game
  // -------------------------------------------------------------
  return (
    <div className="space-y-5">
      {saveError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{t("Chưa xác nhận cặp vừa chọn đã lưu. Hãy thử ghép lại. ", "The last pair was not confirmed saved. Try matching it again. ")}{saveError}</div>}
      {/* Top Header: Title, Progress, Score */}
      <div className="rounded-2xl bg-white p-4 shadow-card sm:p-5 space-y-5 border border-line">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-canvas border border-line px-3 text-xs font-semibold text-ink hover:bg-lavender/50 transition-all active:scale-[0.98]"
              title={t("Thoát về bài học", "Exit to lesson")}
            >
              <AppIcon name="close" size={20} />
              <span className="sr-only">{t("Tạm dừng và quay lại bài học", "Pause and return to lesson")}</span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge bg-mint/50 text-forest font-bold">MATCHING GAME</span>
                <span className="text-[11px] text-ink-muted">{activityTitle}</span>
              </div>
              <h1 className="truncate text-base font-bold text-ink sm:text-lg">{lessonTitle}</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowShortcutsModal(true)}
              className="secondary min-h-10 text-xs font-semibold"
              title={t("Phím tắt & Quy tắc chấm điểm", "Shortcuts & Scoring Rules")}
            >
              <AppIcon name="idea" size={16} />
              <span className="hidden sm:inline">{t("Hướng dẫn & Phím tắt", "Guide & Keys")}</span>
            </button>
            {currentStreak !== null && currentStreak !== undefined && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-1.5 text-xs font-bold text-amber-800 shadow-xs">
                <AppIcon name="streak" size={20} />
                {t(`${currentStreak} ngày`, `${currentStreak} days`)}
              </span>
            )}
            <div className="rounded-xl bg-canvas border border-line px-3.5 py-1.5 text-right shadow-xs">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-muted">{t("Điểm lượt này", "Attempt score")}</span>
              <span className="text-lg font-extrabold text-forest tabular-nums">{currentScoreDisplay}</span>
              <span className="ml-1 text-xs text-ink-muted">/ 100</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AppIcon name="progress" size={18} />
              {t("Tiến độ:", "Progress:")} <strong className="text-ink font-semibold">{solvedCount}/{totalCount} {t("cặp", "pairs")} ({progressPercent}%)</strong>
            </span>
            <span className="font-semibold text-forest">
              {t(`Còn ${totalCount - solvedCount} cặp chưa giải`, `${totalCount - solvedCount} pairs remaining`)}
            </span>
          </div>
          <div className="flex gap-1.5" role="progressbar" aria-valuenow={solvedCount} aria-valuemin={0} aria-valuemax={totalCount} aria-label={t("Tiến độ hoàn thành", "Completion progress")}>
            {units.map((unit) => (
              <span
                key={unit.id}
                className={`h-2 min-w-0 flex-1 rounded-full transition-colors duration-300 ${
                  solvedUnitIds.has(unit.id)
                    ? "bg-emerald-500"
                    : answersMap.get(unit.id)?.isCorrect === false
                    ? "bg-rose-500"
                    : "bg-lavender"
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(300px,1fr)]">
      <div className="min-w-0 space-y-4">
      {/* Instructions Banner (FR-05) */}
      <div className="rounded-2xl bg-lavender/40 border border-line/70 p-3.5 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className="text-forest"><AppIcon name="idea" size={20} /></span>
          <p>
            {instructions ||
              t(
                "Chọn chữ Hán [1–9] và nghĩa [A–I], rồi nhấn Enter để xác nhận. Esc để hủy chọn.",
                "Select Hanzi [1–9] and meaning [A–I], then press Enter to confirm. Esc clears selection."
              )}
          </p>
        </div>
        <span className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-forest border border-line/60 shrink-0">
          {t("CHẠM & BÀN PHÍM", "TOUCH & KEYBOARD")}
        </span>
      </div>

      {/* Game Board: Two Columns */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Left Column: Hanzi Cards */}
        <div className="space-y-3" role="region" aria-label={t("Cột chữ Hán", "Hanzi Column")}>
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center justify-between">
            <span>{t("Chữ Hán (Chọn 1 thẻ)", "Hanzi (Pick 1 card)")}</span>
            <span className="text-[11px] font-normal text-forest">{t("Phím [1-9]", "Keys [1-9]")}</span>
          </h2>

          <div className="space-y-2.5">
            {hanziCards.map((card) => {
              const isSolved = solvedUnitIds.has(card.unitId);
              const isSelected = selectedHanziId === card.unitId;
              const isFeedbackTarget = pairFeedback?.hanziId === card.unitId;
              const feedbackIsCorrect = pairFeedback?.isCorrect;

              let cardStyle =
                "border-line bg-white hover:border-forest/50 hover:bg-canvas text-ink shadow-xs";
              let badge = null;

              if (isSolved) {
                cardStyle =
                  "border-emerald-200/80 bg-emerald-50/70 text-emerald-950 cursor-default opacity-85 shadow-none";
                badge = (
                  <span className="badge bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                    <AppIcon name="check" size={16} /> {t("Đã giải", "Solved")}
                  </span>
                );
              } else if (isFeedbackTarget) {
                if (feedbackIsCorrect) {
                  cardStyle =
                    "border-emerald-500 bg-emerald-100 text-emerald-950 font-bold scale-[1.01] shadow-xs transition-transform";
                  badge = (
                    <span className="badge bg-emerald-200 text-emerald-900 text-[11px] font-bold">
                      <span aria-hidden="true"><AppIcon name="check" size={16} /></span> {t("Chính xác!", "Correct!")}
                    </span>
                  );
                } else {
                  cardStyle =
                    "border-rose-400 bg-rose-50 text-rose-950 font-bold animate-shake";
                  badge = (
                    <span className="badge bg-rose-200 text-rose-900 text-[11px] font-bold">
                      <span aria-hidden="true"><AppIcon name="close" size={16} /></span> {t("Chưa đúng", "Incorrect")}
                    </span>
                  );
                }
              } else if (isSelected) {
                cardStyle =
                  "border-forest bg-mint/15 text-forest font-bold ring-2 ring-forest/20 shadow-xs";
                badge = <span className="badge bg-forest text-white text-[11px] font-bold">● {t("Đang chọn", "Selected")}</span>;
              } else if (answersMap.get(card.unitId)?.isCorrect === false) {
                cardStyle = "border-rose-200 bg-rose-50/70 text-rose-900";
                badge = <span className="badge bg-rose-700 text-white text-[11px]"><AppIcon name="close" size={16} /> {t("Sai lần đầu", "First try wrong")}</span>;
              }

              return (
                <button
                  key={card.unitId}
                  data-pair-card="true"
                  type="button"
                  disabled={isSolved || isEvaluating}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectHanzi(card.unitId)}
                  className={`practice-option w-full min-h-[64px] rounded-2xl border-2 p-3.5 flex flex-wrap items-center justify-between gap-3 text-left transition-all active:scale-[0.98] ${cardStyle}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`grid size-7 place-items-center rounded-lg text-xs font-bold shrink-0 transition-colors ${
                      isSelected ? "bg-forest text-white" : isSolved ? "bg-emerald-200 text-emerald-900" : "bg-lavender/70 text-ink"
                    }`}>
                      {card.keyLabel}
                    </span>
                    <div>
                      <span className="text-2xl font-bold leading-none sm:text-3xl text-ink" lang="zh-Hans">
                        {card.hanzi}
                      </span>
                      {card.pinyin && (
                        <p className="text-[11px] text-forest/90 font-medium mt-0.5" lang="zh-Latn">
                          {card.pinyin}
                        </p>
                      )}
                    </div>
                  </div>
                  {badge}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Meaning Cards */}
        <div className="space-y-3" role="region" aria-label={t("Cột nghĩa / pinyin", "Meaning Column")}>
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center justify-between">
            <span>{t("Nghĩa / Pinyin tương ứng", "Meaning / Pinyin")}</span>
            <span className="text-[11px] font-normal text-forest">{t("Phím [A-I]", "Keys [A-I]")}</span>
          </h2>

          <div className="space-y-2.5">
            {meaningCards.map((card) => {
              const isSolved = solvedUnitIds.has(card.unitId);
              const isSelected = selectedMeaningId === card.unitId;
              const isFeedbackTarget = pairFeedback?.meaningId === card.unitId;
              const feedbackIsCorrect = pairFeedback?.isCorrect;

              let cardStyle =
                "border-line bg-white hover:border-forest/50 hover:bg-canvas text-ink shadow-xs";
              let badge = null;

              if (isSolved) {
                cardStyle =
                  "border-emerald-200/80 bg-emerald-50/70 text-emerald-950 cursor-default opacity-85 shadow-none";
                badge = (
                  <span className="badge bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                    <span aria-hidden="true"><AppIcon name="check" size={16} /></span> {t("Đã ghép", "Matched")}
                  </span>
                );
              } else if (isFeedbackTarget) {
                if (feedbackIsCorrect) {
                  cardStyle =
                    "border-emerald-500 bg-emerald-100 text-emerald-950 font-bold scale-[1.01] shadow-xs transition-transform";
                  badge = (
                    <span className="badge bg-emerald-200 text-emerald-900 text-[11px] font-bold">
                      <span aria-hidden="true"><AppIcon name="check" size={16} /></span> {t("Chính xác!", "Correct!")}
                    </span>
                  );
                } else {
                  cardStyle =
                    "border-rose-400 bg-rose-50 text-rose-950 font-bold animate-shake";
                  badge = (
                    <span className="badge bg-rose-200 text-rose-900 text-[11px] font-bold">
                      <span aria-hidden="true"><AppIcon name="close" size={16} /></span> {t("Chưa đúng", "Incorrect")}
                    </span>
                  );
                }
              } else if (isSelected) {
                cardStyle =
                  "border-forest bg-mint/15 text-forest font-bold ring-2 ring-forest/20 shadow-xs";
              }

              return (
                <button
                  key={card.unitId}
                  data-pair-card="true"
                  type="button"
                  disabled={isSolved || isEvaluating}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectMeaning(card.unitId)}
                  className={`practice-option w-full min-h-[64px] rounded-2xl border-2 p-3.5 flex flex-wrap items-center justify-between gap-3 text-left transition-all active:scale-[0.98] ${cardStyle}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`grid size-7 place-items-center rounded-lg text-xs font-bold shrink-0 transition-colors ${
                      isSelected ? "bg-forest text-white" : isSolved ? "bg-emerald-200 text-emerald-900" : "bg-lavender/70 text-ink"
                    }`}>
                      {card.keyLabel}
                    </span>
                    <span className="text-sm font-semibold leading-snug">
                      {card.meaning}
                    </span>
                  </div>
                  {badge}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selection and confirmation dock */}
      <div className="ux-sticky-bar flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-ink-muted">
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className={`size-2.5 rounded-full ${selectedHanziId && selectedMeaningCard ? "bg-forest animate-pulse" : "bg-emerald-500"}`} />
            {selectedHanziId && selectedMeaningCard ? (
              <span className="flex items-center gap-2 font-medium">
                <span className="text-ink-muted">{t("Đang ghép:", "Pairing:")}</span>
                <span className="rounded-lg bg-mint/40 px-2 py-0.5 font-bold text-forest text-sm" lang="zh-Hans">
                  {units.find((unit) => unit.id === selectedHanziId)?.prompt}
                </span>
                <span aria-hidden="true" className="text-forest">→</span>
                <span className="rounded-lg bg-lavender/70 px-2 py-0.5 font-bold text-ink text-sm">
                  {selectedMeaningCard.meaning}
                </span>
              </span>
            ) : (
              <span>{t("Chọn một thẻ ở mỗi cột để ghép cặp.", "Choose one card from each column to make a pair.")}</span>
            )}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!selectedHanziId && !selectedMeaningId}
            onClick={() => { setSelectedHanziId(null); setSelectedMeaningId(null); }}
            className="secondary text-xs py-2 px-3.5 active:scale-[0.98]"
          >
            {t("Hủy chọn (Esc)", "Clear (Esc)")}
          </button>
          <AnimatedButton
            aria-busy={isEvaluating}
            disabled={!selectedHanziId || !selectedMeaningId || isEvaluating}
            onClick={() => { if (selectedHanziId && selectedMeaningId) void evaluatePair(selectedHanziId, selectedMeaningId); }}
            className="primary text-xs py-2 px-4 active:scale-[0.98]"
          >
            {isEvaluating ? (
              <span className="flex items-center gap-2">
                <span className="loading-spinner size-3.5" aria-hidden="true" />
                <span>{t("Đang kiểm tra…", "Checking…")}</span>
              </span>
            ) : (
              t("Xác nhận ghép (Enter)", "Confirm pair (Enter)")
            )}
          </AnimatedButton>
        </div>
      </div>
      </div>
      <aside className={`min-w-0 space-y-4 ${!pairFeedback && solvedCount === 0 ? "hidden lg:block" : ""}`} aria-label={t("Chi tiết từ vựng và phản hồi", "Vocabulary details and feedback")}>
        <div className={`rounded-2xl p-5 shadow-card border ${pairFeedback?.isCorrect === false ? "bg-rose-50 border-rose-200" : "bg-mint/40 border-forest/20"}`} role="status">
          <h2 className="flex items-center gap-2 text-base font-bold text-forest">
            <AppIcon name="puzzle" size={24} />
            {pairFeedback ? (pairFeedback.isCorrect ? t("Ghép chính xác!", "Correct match!") : t("Chưa đúng, thử lại nhé", "Not quite, try again")) : t("Tiến độ của bạn", "Your progress")}
          </h2>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">{t(`Đã giải ${solvedCount}/${totalCount} cặp. ${progress?.correctUnits ?? 0} cặp đúng ở lựa chọn đầu tiên.`, `${solvedCount}/${totalCount} pairs solved. ${progress?.correctUnits ?? 0} pairs correct on the first try.`)}</p>
        </div>
        {featureUnit && <div className="space-y-4 rounded-2xl bg-white p-5 shadow-card border border-line">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-forest">{t("Tiêu điểm từ vựng", "Vocabulary focus")}</h2>
            <span className="badge bg-mint/50 text-forest text-xs font-semibold">{t("Bài đang học", "Current lesson")}</span>
          </div>
          <div className="flex items-end gap-3">
            <span lang="zh-Hans" className="text-4xl sm:text-5xl font-extrabold text-ink">{featureUnit.prompt}</span>
            <span lang="zh-Latn" className="pb-1 text-sm font-semibold text-forest">{featureUnit.pinyin}</span>
          </div>
          {answersMap.has(featureUnit.id) ? <>
            {(featureFeedback?.correctAnswer || featureUnit.translation) && <p className="text-sm text-ink-muted">{t("Nghĩa: ", "Meaning: ")}<strong className="text-ink">{featureFeedback?.correctAnswer || featureUnit.translation}</strong></p>}
            {(featureFeedback?.explanation || featureUnit.explanation) && <div className="rounded-xl bg-canvas border border-line/70 p-4 text-xs leading-relaxed text-ink-muted"><strong className="mb-1 block text-forest font-bold">{t("Ghi nhớ", "Remember")}</strong>{featureFeedback?.explanation || featureUnit.explanation}</div>}
          </> : <p className="text-xs text-ink-muted">{t("Xác nhận một cặp để xem thêm nội dung ghi nhớ.", "Confirm a pair to reveal more study details.")}</p>}
          {featureUnit.audioAssetId && <div className="rounded-xl bg-canvas p-3 border border-line/70"><AudioPlayer assetId={featureUnit.audioAssetId} title={t("Phát âm từ vựng", "Vocabulary audio")} /></div>}
        </div>}
        <div className="rounded-2xl bg-white p-5 text-xs leading-relaxed text-ink-muted shadow-card border border-line"><h2 className="mb-2 font-bold text-ink">{t("Cơ chế chấm điểm lần chọn đầu", "First-choice scoring")}</h2><p>{t("Cặp chọn sai lần đầu nhận 0 điểm; bạn vẫn có thể ghép lại để hoàn thành. Điểm của cặp không thay đổi.", "A pair matched incorrectly on the first try scores zero; you can try again to finish. Its score does not change.")}</p></div>
      </aside>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-card border border-line">
        <button type="button" onClick={onExit} className="secondary text-xs active:scale-[0.98]">{t("Tạm dừng & lưu tiến độ", "Pause and save progress")}</button>
        <span className="text-xs text-ink-muted hidden sm:inline">{t("Chạm thẻ hoặc dùng phím để chọn cặp", "Tap cards or use keys to select a pair")}</span>
        <button type="button" disabled={solvedCount !== totalCount} onClick={() => setViewCompletedScreen(true)} className="primary text-xs active:scale-[0.98]">{t("Hoàn tất & xem tổng kết", "Finish and view results")} →</button>
      </div>

      {/* Shortcuts & Scoring Rules Modal */}
      <Modal
        open={showShortcutsModal}
        onOpenChange={setShowShortcutsModal}
        title={t("Hướng dẫn ghép cặp & Phím tắt", "Matching Guide & Keyboard Shortcuts")}
        subtitle={t(
          "Chọn 1 thẻ chữ Hán và 1 thẻ nghĩa tương ứng, sau đó xác nhận ghép cặp.",
          "Pick 1 Hanzi card and 1 matching meaning card, then confirm the pair."
        )}
        closeLabel={t("Đóng", "Close")}
      >
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-line bg-canvas p-4 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-forest">
              {t("Phím tắt thao tác nhanh", "Keyboard Shortcuts")}
            </p>
            <div className="grid gap-2 text-xs">
              <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60">
                <span className="text-ink-muted">{t("Chọn thẻ chữ Hán (Cột trái)", "Select Hanzi card (Left column)")}</span>
                <kbd className="rounded-lg bg-white border border-line px-2 py-1 font-mono font-bold text-ink">1 – 9</kbd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60">
                <span className="text-ink-muted">{t("Chọn thẻ nghĩa / Pinyin (Cột phải)", "Select Meaning card (Right column)")}</span>
                <kbd className="rounded-lg bg-white border border-line px-2 py-1 font-mono font-bold text-ink">A – I</kbd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60">
                <span className="text-ink-muted">{t("Xác nhận ghép cặp đã chọn", "Confirm selected pair")}</span>
                <kbd className="rounded-lg bg-white border border-line px-2 py-1 font-mono font-bold text-ink">Enter</kbd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-ink-muted">{t("Hủy lựa chọn hiện tại", "Clear current selection")}</span>
                <kbd className="rounded-lg bg-white border border-line px-2 py-1 font-mono font-bold text-ink">Esc</kbd>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-forest/20 bg-mint/25 p-4 space-y-1.5 text-xs">
            <p className="font-bold text-forest">
              {t("Cơ chế tính điểm lần chọn đầu tiên (BR-01)", "First-Choice Scoring Rule (BR-01)")}
            </p>
            <p className="text-ink-muted leading-relaxed">
              {t(
                "Mỗi cặp từ được tính điểm dựa trên lần ghép đầu tiên của thẻ chữ Hán đó. Nếu ghép sai ở lần đầu, bạn vẫn tiếp tục ghép lại cho đến khi hoàn thành toàn bộ bảng từ vựng để nhận EXP và ghi nhận tiến độ.",
                "Each pair is scored based on your first attempt for that Hanzi card. If incorrect on the first try, you can continue matching until all pairs are solved to earn EXP and complete the activity."
              )}
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
