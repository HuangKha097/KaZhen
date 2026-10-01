"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

interface MatchingPracticeViewProps {
  activityId: string;
  lessonTitle: string;
  onExit: () => void;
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
  onExit,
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
        const solved = new Set<string>();

        for (const ans of data.answers) {
          ansMap.set(ans.unitId, ans);
          // If first answer was correct, consider it solved already
          if (ans.isCorrect) {
            solved.add(ans.unitId);
          }
        }

        setAnswersMap(ansMap);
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
    [activityId, getToken, locale, sessionKey, t]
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

  // Trigger evaluation when both a Hanzi and Meaning are selected
  useEffect(() => {
    if (selectedHanziId && selectedMeaningId && !isEvaluating) {
      evaluatePair(selectedHanziId, selectedMeaningId);
    }
  }, [selectedHanziId, selectedMeaningId, isEvaluating, evaluatePair]);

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
    progress?.scoreFormatted ??
    (attempt?.score !== null && attempt?.score !== undefined
      ? attempt.score.toFixed(2)
      : "0.00");

  // -------------------------------------------------------------
  // Render: Loading
  // -------------------------------------------------------------
  if (loading) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl bg-white p-6 shadow-card sm:p-10 space-y-6">
        <div className="flex items-center justify-between border-b border-lavender pb-4">
          <div className="h-6 w-36 rounded-lg bg-lavender animate-pulse" />
          <div className="h-6 w-20 rounded-lg bg-lavender animate-pulse" />
        </div>
        <div className="grid grid-cols-2 gap-4 py-8">
          <div className="space-y-3">
            <div className="h-16 rounded-xl bg-canvas animate-pulse" />
            <div className="h-16 rounded-xl bg-canvas animate-pulse" />
            <div className="h-16 rounded-xl bg-canvas animate-pulse" />
          </div>
          <div className="space-y-3">
            <div className="h-16 rounded-xl bg-canvas animate-pulse" />
            <div className="h-16 rounded-xl bg-canvas animate-pulse" />
            <div className="h-16 rounded-xl bg-canvas animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // Render: Error
  // -------------------------------------------------------------
  if (error || !attempt || units.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-5">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-rose-100 text-rose-600 text-2xl font-bold">
          ✕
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
        <div className="rounded-2xl bg-white p-6 shadow-card sm:p-10 text-center space-y-6">
          <div className="mx-auto grid size-20 place-items-center rounded-full bg-mint/50 text-4xl">
            🧩
          </div>

          <div className="space-y-2">
            <span className="badge bg-mint text-forest text-xs font-semibold">
              {t("Hoàn thành trò chơi ghép cặp", "Matching game completed")}
            </span>
            <h1 className="text-2xl font-bold text-ink sm:text-3xl">
              {t("Chúc mừng bạn đã ghép đúng tất cả các cặp!", "Congratulations on matching all pairs!")}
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
                `Ghép đúng ngay lần đầu ${completion.progress.correctUnits} / ${totalUnits} cặp (chấm theo lựa chọn đầu tiên - BR-01)`,
                `${completion.progress.correctUnits} / ${totalUnits} pairs correct on first try (scored on first choice - BR-01)`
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
              {t("Chơi lại (Lượt mới)", "Play again (New attempt)")}
            </button>
            <button
              type="button"
              onClick={() => setViewCompletedScreen(false)}
              className="secondary"
            >
              {t("Xem lại các cặp", "Review pairs")}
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
                      <span aria-hidden="true">{wasFirstCorrect ? "✓" : "✕"}</span>
                      {wasFirstCorrect
                        ? t("Lần đầu đúng (+1 đơn vị)", "First try correct (+1)")
                        : t("Lần đầu sai (0 đơn vị)", "First try incorrect (0)")}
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
    <div className="mx-auto max-w-4xl space-y-6">
      {saveError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{t("Chưa xác nhận cặp vừa chọn đã lưu. Hãy thử ghép lại. ", "The last pair was not confirmed saved. Try matching it again. ")}{saveError}</div>}
      {/* Top Header: Title, Progress, Score */}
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
                {t("Game Ghép Cặp", "Matching Game")}
              </span>
              <h1 className="text-sm font-bold text-ink line-clamp-1">{activityTitle}</h1>
            </div>
          </div>

          {/* Current Score & Solved Counter */}
          <div className="flex items-center gap-4 text-right">
            <div>
              <span className="text-[11px] text-ink-muted block uppercase tracking-wider">
                {t("Điểm số (BR-01)", "Score (BR-01)")}
              </span>
              <span className="text-base font-extrabold text-forest">
                {currentScoreDisplay}{" "}
                <span className="text-xs font-normal text-ink-muted">/ 100</span>
              </span>
            </div>
            <div className="border-l border-lavender pl-4">
              <span className="text-[11px] text-ink-muted block uppercase tracking-wider">
                {t("Đã ghép", "Matched")}
              </span>
              <span className="text-base font-bold text-ink">
                {solvedCount} / {totalCount}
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
              {t(
                `Đã ghép ${solvedCount} / ${totalCount} cặp từ`,
                `${solvedCount} of ${totalCount} pairs matched`
              )}
            </span>
            <span>{progressPercent}%</span>
          </div>
        </div>
      </div>

      {/* Instructions Banner (FR-05) */}
      <div className="rounded-xl border border-mint/60 bg-[#faf8ff] p-4 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">💡</span>
          <p>
            {instructions ||
              t(
                "Hướng dẫn: Chọn 1 thẻ chữ Hán bên trái và 1 thẻ nghĩa/pinyin bên phải để ghép cặp. Trò chơi không giới hạn thời gian hay số lần thử (FR-05, BR-01).",
                "Instructions: Pair a Hanzi card on the left with its meaning/pinyin on the right. No timer or error limits (FR-05, BR-01)."
              )}
          </p>
        </div>
        <span className="badge bg-lavender text-ink-muted text-[11px] shrink-0">
          {t("Dùng chuột, chạm hoặc phím [1-9] & [A-I]", "Use touch, mouse or keys [1-9] & [A-I]")}
        </span>
      </div>

      {/* Game Board: Two Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
                "border-lavender bg-white hover:border-forest/50 hover:bg-canvas text-ink";
              let badge = null;

              if (isSolved) {
                cardStyle =
                  "border-emerald-300 bg-emerald-50/70 text-emerald-900 opacity-60 cursor-default";
                badge = (
                  <span className="badge bg-emerald-100 text-emerald-800 text-[11px]">
                    <span aria-hidden="true">✓</span> {t("Đã ghép", "Matched")}
                  </span>
                );
              } else if (isFeedbackTarget) {
                if (feedbackIsCorrect) {
                  cardStyle =
                    "border-emerald-500 bg-emerald-100 text-emerald-900 font-bold scale-[1.02] transition-transform";
                  badge = (
                    <span className="badge bg-emerald-200 text-emerald-900 text-[11px]">
                      <span aria-hidden="true">✓</span> {t("Chính xác!", "Correct!")}
                    </span>
                  );
                } else {
                  cardStyle =
                    "border-rose-400 bg-rose-100 text-rose-900 font-bold animate-shake";
                  badge = (
                    <span className="badge bg-rose-200 text-rose-900 text-[11px]">
                      <span aria-hidden="true">✕</span> {t("Chưa đúng", "Incorrect")}
                    </span>
                  );
                }
              } else if (isSelected) {
                cardStyle =
                  "border-forest bg-mint/25 text-forest font-bold ring-2 ring-forest/20 scale-[1.02] transition-transform";
              }

              return (
                <button
                  key={card.unitId}
                  type="button"
                  disabled={isSolved || isEvaluating}
                  onClick={() => handleSelectHanzi(card.unitId)}
                  className={`w-full min-h-[56px] rounded-xl border-2 p-3.5 flex items-center justify-between gap-3 text-left transition-all ${cardStyle}`}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-7 place-items-center rounded-lg bg-lavender/70 text-xs font-bold text-ink shrink-0">
                      {card.keyLabel}
                    </span>
                    <div>
                      <span className="text-xl font-bold leading-none" lang="zh-Hans">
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
                "border-lavender bg-white hover:border-forest/50 hover:bg-canvas text-ink";
              let badge = null;

              if (isSolved) {
                cardStyle =
                  "border-emerald-300 bg-emerald-50/70 text-emerald-900 opacity-60 cursor-default";
                badge = (
                  <span className="badge bg-emerald-100 text-emerald-800 text-[11px]">
                    <span aria-hidden="true">✓</span> {t("Đã ghép", "Matched")}
                  </span>
                );
              } else if (isFeedbackTarget) {
                if (feedbackIsCorrect) {
                  cardStyle =
                    "border-emerald-500 bg-emerald-100 text-emerald-900 font-bold scale-[1.02] transition-transform";
                  badge = (
                    <span className="badge bg-emerald-200 text-emerald-900 text-[11px]">
                      <span aria-hidden="true">✓</span> {t("Chính xác!", "Correct!")}
                    </span>
                  );
                } else {
                  cardStyle =
                    "border-rose-400 bg-rose-100 text-rose-900 font-bold animate-shake";
                  badge = (
                    <span className="badge bg-rose-200 text-rose-900 text-[11px]">
                      <span aria-hidden="true">✕</span> {t("Chưa đúng", "Incorrect")}
                    </span>
                  );
                }
              } else if (isSelected) {
                cardStyle =
                  "border-forest bg-mint/25 text-forest font-bold ring-2 ring-forest/20 scale-[1.02] transition-transform";
              }

              return (
                <button
                  key={card.unitId}
                  type="button"
                  disabled={isSolved || isEvaluating}
                  onClick={() => handleSelectMeaning(card.unitId)}
                  className={`w-full min-h-[56px] rounded-xl border-2 p-3.5 flex items-center justify-between gap-3 text-left transition-all ${cardStyle}`}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-7 place-items-center rounded-lg bg-lavender/70 text-xs font-bold text-ink shrink-0">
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

      {/* Bottom status & action bar */}
      <div className="rounded-xl border border-lavender bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-ink-muted">
          {solvedCount === totalCount ? (
            <span className="text-emerald-700 font-bold">
              🎉 {t("Bạn đã ghép đúng tất cả các cặp!", "You have matched all pairs!")}
            </span>
          ) : (
            <span>
              {t(
                `Còn lại ${totalCount - solvedCount} cặp cần ghép. Tiếp tục ghép để hoàn thành bài học.`,
                `${totalCount - solvedCount} pairs remaining. Keep matching to finish the lesson.`
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {solvedCount === totalCount && (
            <button
              type="button"
              onClick={() => setViewCompletedScreen(true)}
              className="primary text-xs font-semibold"
            >
              {t("Xem kết quả tổng kết →", "View completion results →")}
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="secondary text-xs"
          >
            {t("Quay lại bài học", "Back to lesson")}
          </button>
        </div>
      </div>
    </div>
  );
}
