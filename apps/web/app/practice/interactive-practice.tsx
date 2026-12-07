"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import type { InteractiveKind } from "../activity-kinds";
import { PracticeCompletionGate, PracticeResultMascot } from "../practice-completion";
import {
  formatPracticeError, generateOperationKey, getPracticeAttempt, startPracticeAttempt, submitPracticeAnswer,
  type ApiError, type GetAttemptResponse, type StudentProgress, type SubmitAnswerResponse,
} from "../practice-api";
import { useUi } from "../ui-provider";
import { MatchingExercise } from "./matching-exercise";
import { CardExercise } from "./card-exercise";
import { PracticeFrame, PracticeSkeleton } from "./practice-frame";
import { usePracticeMascot } from "./practice-mascot";
import styles from "./practice-flow.module.css";

interface Props {
  type: InteractiveKind;
  activityId: string;
  lessonId: string;
  attemptId?: string;
  saved?: GetAttemptResponse;
  metrics: StudentProgress | null;
  onExit: () => void;
  onStartNewAttempt: () => void;
}

export type ExerciseSession = {
  data: GetAttemptResponse;
  metrics: StudentProgress | null;
  busy: boolean;
  error: string;
  submit: (unitId: string, value: string) => Promise<SubmitAnswerResponse | undefined>;
  finish: () => void;
  onExit: () => void;
  mascot: Pick<ReturnType<typeof usePracticeMascot>, "interlude" | "preload" | "proceed" | "returning">;
};

export function InteractivePractice({ type, activityId, lessonId, attemptId, saved, metrics, onExit, onStartNewAttempt }: Props) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const [data, setData] = useState<GetAttemptResponse | null>(null);
  const mascot = usePracticeMascot(type, data?.attempt.id, data?.activity.pdfSourceNames);
  const resetMascot = mascot.reset;
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [round, setRound] = useState(0);
  const [retry, setRetry] = useState(0);
  const inFlight = useRef(false);
  const pending = useRef<{ unitId: string; value: string; key: string } | null>(null);
  const sessionKey = type === "matching" ? `kazhen_matching_attempt_${userId}_${activityId}` : `kazhen_practice_${userId}_${activityId}`;

  useEffect(() => {
    let active = true;
    resetMascot();
    setLoadError("");
    setData(null);
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw { code: "SESSION_EXPIRED" };
        const explicit = round === 0 ? attemptId : undefined;
        const previous = explicit ?? sessionStorage.getItem(sessionKey);
        let next = round === 0 ? saved : undefined;
        if (!next && previous) {
          try {
            next = await getPracticeAttempt(token, previous);
          } catch (cause) {
            if (explicit || (cause as ApiError).statusCode !== 404) throw cause;
            sessionStorage.removeItem(sessionKey);
          }
        }
        if (!next) {
          const startKey = sessionKey + "_start";
          const key = sessionStorage.getItem(startKey) ?? generateOperationKey("start");
          sessionStorage.setItem(startKey, key);
          const started = await startPracticeAttempt(token, activityId, undefined, key);
          sessionStorage.setItem(sessionKey, started.id);
          sessionStorage.removeItem(startKey);
          next = await getPracticeAttempt(token, started.id);
        }
        if (next.attempt.activityId !== activityId || next.attempt.lessonId !== lessonId ||
            next.activity.type !== type || next.contentRestricted || next.attempt.status === "abandoned" || !next.activity.units.length) {
          throw { code: "FORBIDDEN" };
        }
        if (active) {
          setFinished(next.attempt.status === "completed" || (type !== "matching" && next.progress.isComplete));
          setData(next);
        }
      } catch (cause) {
        const failure = cause as ApiError;
        if (active) setLoadError(formatPracticeError(failure.code ?? "INIT_FAILED", failure.message, locale));
      }
    })();
    return () => { active = false; };
  }, [activityId, attemptId, getToken, lessonId, locale, resetMascot, retry, round, saved, sessionKey, type]);

  async function submit(unitId: string, value: string) {
    if (!data || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };
      if (pending.current?.unitId !== unitId || pending.current.value !== value) {
        pending.current = { unitId, value, key: generateOperationKey("answer") };
      }
      const reply = await submitPracticeAnswer(token, data.attempt.id, unitId, value, pending.current.key);
      pending.current = null;
      mascot.record(reply, data.answers);
      setData(current => current && {
        ...current,
        progress: reply.progress,
        answers: current.answers.some(answer => answer.unitId === unitId) ? current.answers : [...current.answers, reply],
        ...("feedback" in reply ? { activity: {
          ...current.activity, units: current.activity.units.map(unit => unit.id === unitId ? { ...unit, correctAnswer: reply.correctAnswer } : unit),
        } } : {}),
      });
      return reply;
    } catch (cause) {
      const failure = cause as ApiError;
      setError(formatPracticeError(failure.code || "SUBMIT_FAILED", failure.message, locale));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function restart() {
    sessionStorage.removeItem(sessionKey);
    sessionStorage.removeItem(sessionKey + "_start");
    pending.current = null;
    setData(null);
    setError("");
    setFinished(false);
    setRound(value => value + 1);
    onStartNewAttempt();
  }

  if (loadError) return <PracticeFrame done={0} total={1} metrics={metrics} onExit={onExit}>
    <p role="alert" className={styles.alert}>{loadError}</p>
    <button type="button" className={styles.button} onClick={() => setRetry(value => value + 1)}>{t("Thử lại", "Try again")}</button>
  </PracticeFrame>;
  if (!data) return <PracticeSkeleton type={type} onExit={onExit} />;

  if (finished) {
    const total = data.activity.units.length;
    const result = (score: number | null, formatted: string | null) => <div className={styles.result}>
      {score !== null && <PracticeResultMascot score={score} />}
      <h1>{t("Đã hoàn thành lượt luyện", "Practice complete")}</h1>
      {formatted && <p>{formatted} / 100</p>}
      {(type === "flashcard" || type === "matching") && <ul aria-label={t("Nội dung đã luyện", "Reviewed material")}>
        {data.activity.units.map(unit => {
          const rating = data.answers.find(answer => answer.unitId === unit.id)?.rating;
          return <li key={unit.id} className={styles.panel}><span lang="zh">{unit.prompt}</span>
            <small>{type === "matching" ? unit.correctAnswer : rating === "remembered" ? t("Đã nhớ", "Remembered") : t("Ôn lại", "Review")}</small>
          </li>;
        })}
      </ul>}
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={onExit}>{t("Về bài học", "Back to lesson")}</button>
        <button type="button" className={styles.primary} onClick={restart}>{t("Luyện lại", "Practice again")}</button>
      </div>
    </div>;
    return <PracticeFrame done={total} total={total} metrics={metrics} onExit={onExit} wide mascot={mascot} tutor={{ attemptId: data.attempt.id }}>
      {data.attempt.status === "completed" ? result(data.attempt.score, data.attempt.scoreFormatted)
        : <PracticeCompletionGate attempt={data.attempt} onExit={onExit}>{savedResult => result(savedResult.score, savedResult.scoreFormatted)}</PracticeCompletionGate>}
    </PracticeFrame>;
  }

  const session = { data, metrics, busy, error, submit, finish: () => setFinished(true), onExit, mascot };
  return type === "matching" ? <MatchingExercise key={data.attempt.id} {...session} /> : <CardExercise key={data.attempt.id} type={type} {...session} />;
}
