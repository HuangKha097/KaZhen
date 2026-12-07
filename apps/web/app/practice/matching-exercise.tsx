"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { AppIcon } from "../ui/app-icon";
import { useUi } from "../ui-provider";
import type { ExerciseSession } from "./interactive-practice";
import { ExerciseFooter, ExerciseHeading, PracticeFrame } from "./practice-frame";
import styles from "./practice-flow.module.css";

function shuffle(values: string[]) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap]!, result[index]!];
  }
  return result;
}

const labelKey = (text: string) => text.trim().toLowerCase();

export function MatchingExercise({ data, metrics, busy, error, submit, finish, onExit, mascot }: ExerciseSession) {
  const { t } = useUi();
  const { units, matchingChoices } = data.activity;
  const cacheKey = `kazhen_matched_${data.attempt.id}_`;
  const [choices] = useState(() => shuffle(matchingChoices ?? units.map(unit => unit.correctAnswer || unit.translation || unit.pinyin || "")));
  const [solved, setSolved] = useState(() => new Map(data.answers.flatMap(answer => {
    const unit = units.find(item => item.id === answer.unitId);
    return unit && (answer.isCorrect || sessionStorage.getItem(cacheKey + unit.id) === "1")
      ? [[unit.id, unit.correctAnswer ?? answer.firstAnswer] as const] : [];
  })));
  const [left, setLeft] = useState<number | null>(null);
  const [right, setRight] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ correct: boolean; text: string; left: number; right: number }>();
  const noticeUnitId = notice && units[notice.left]?.id;
  const matched = solved.size;
  const allMatched = matched === units.length;
  const meanings = [...solved.values()].map(labelKey);
  const positions = [...choices.keys()];
  if (notice?.correct) positions.unshift(...positions.splice(notice.right, 1));
  const lockedChoices = new Set<number>();
  for (const position of positions) {
    const found = meanings.indexOf(labelKey(choices[position]!));
    if (found >= 0) {
      lockedChoices.add(position);
      meanings.splice(found, 1);
    }
  }

  function clear() {
    mascot.proceed(noticeUnitId, () => {
      setLeft(null);
      setRight(null);
      setNotice(undefined);
    });
  }

  async function check(word: number, meaning: number) {
    const unit = units[word];
    const value = choices[meaning];
    if (!unit || !value || solved.has(unit.id) || lockedChoices.has(meaning)) return;
    const reply = await submit(unit.id, value);
    if (!reply || !("feedback" in reply)) return;
    if (reply.feedback.isCorrect) {
      setSolved(previous => new Map(previous).set(unit.id, value));
      sessionStorage.setItem(cacheKey + unit.id, "1");
    }
    setLeft(null);
    setRight(null);
    setNotice({ correct: reply.feedback.isCorrect, text: `${unit.prompt} ↔ ${value}`, left: word, right: meaning });
  }

  function pick(column: "hanzi" | "meaning", index: number) {
    if (busy || allMatched) return;
    if (column === "hanzi" ? !units[index] || solved.has(units[index]!.id) : !choices[index] || lockedChoices.has(index)) return;
    mascot.proceed(noticeUnitId, () => {
      setNotice(undefined);
      if (column === "hanzi") {
        setLeft(left === index ? null : index);
        if (right !== null && left !== index) void check(index, right);
      } else {
        setRight(right === index ? null : index);
        if (left !== null && right !== index) void check(left, index);
      }
    });
  }

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (mascot.interlude || event.repeat || event.altKey || event.ctrlKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/u.test((event.target as HTMLElement | null)?.tagName ?? "")) return;
    if (event.key === "Escape") clear();
    if (/^[1-9]$/u.test(event.key)) pick("hanzi", Number(event.key) - 1);
    if (/^[a-i]$/iu.test(event.key)) pick("meaning", event.key.toUpperCase().charCodeAt(0) - 65);
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleShortcut(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const tone = notice ? notice.correct ? "correct" : "incorrect" : undefined;
  return <PracticeFrame done={matched} total={units.length} metrics={metrics} onExit={onExit} wide mascot={mascot}
    tutor={{ attemptId: data.attempt.id, unitId: left === null ? noticeUnitId : units[left]?.id }} footer={
    <ExerciseFooter title={busy ? t("Đang kiểm tra…", "Checking…") : notice
      ? notice.correct ? t("Ghép đúng", "Nice match") : t("Cặp này chưa đúng", "Try another pair")
      : t("Chạm để ghép từ", "Tap to match")} text={notice?.text ?? t("Chọn một từ và nghĩa tương ứng. Dùng phím 1–9 và A–I để chọn nhanh.", "Choose a word and its meaning. Use keys 1–9 and A–I to select quickly.")} tone={tone}>
      {error && left !== null && right !== null && <button type="button" className={styles.primary} disabled={busy} onClick={() => void check(left, right)}>{t("Thử lại", "Retry")}</button>}
      {allMatched ? <button type="button" className={styles.primary} onClick={() => mascot.proceed(noticeUnitId, finish)}>{t("Hoàn thành", "Finish")}</button>
        : notice && <button type="button" className={styles.primary} onClick={clear}>{t("Tiếp tục", "Continue")}</button>}
    </ExerciseFooter>
  }>
    <ExerciseHeading key={matched} type="matching" title={t("Chạm vào các cặp từ", "Tap the matching pairs")} thinking={!busy && !notice && !allMatched} action={
      <span className={styles.label}>{t(`${matched}/${units.length} cặp đúng`, `${matched}/${units.length} matched`)}</span>
    } />
    {data.activity.instructions && <p>{data.activity.instructions}</p>}
    <div className={styles.matching}>
      <div className={styles.group} role="group" aria-label={t("Chữ Hán", "Chinese")}>
        <p className={styles.label}>{t("Chữ Hán", "Chinese")}</p>
        {units.map((unit, index) => {
          const state = solved.has(unit.id) ? "correct" : !notice?.correct && notice?.left === index ? "incorrect" : left === index ? "selected" : undefined;
          return <button key={unit.id} type="button" className={styles.pair} data-state={state} aria-pressed={left === index} disabled={state === "correct"} onClick={() => pick("hanzi", index)}>
            <span className={styles.pairKey} aria-hidden="true">{state === "correct" ? <AppIcon name="check" size={15} /> : index + 1}</span>
            <span lang="zh-Hans">{unit.prompt}</span>{unit.pinyin && <small>{unit.pinyin}</small>}
            {state === "correct" && <span className="sr-only">{t("Đã ghép", "Matched")}</span>}
          </button>;
        })}
      </div>
      <div className={styles.group} role="group" aria-label={t("Nghĩa", "Meaning")}>
        <p className={styles.label}>{t("Nghĩa", "Meaning")}</p>
        {choices.map((choice, index) => {
          const state = lockedChoices.has(index) ? "correct" : !notice?.correct && notice?.right === index ? "incorrect" : right === index ? "selected" : undefined;
          return <button key={index} type="button" className={styles.pair} data-state={state} aria-pressed={right === index} disabled={state === "correct"} onClick={() => pick("meaning", index)}>
            <span className={styles.pairKey} aria-hidden="true">{state === "correct" ? <AppIcon name="check" size={15} /> : index < 26 ? String.fromCharCode(65 + index) : index + 1}</span>
            <span>{choice}</span>{state === "correct" && <span className="sr-only">{t("Đã ghép", "Matched")}</span>}
          </button>;
        })}
      </div>
    </div>
    {error && <p role="alert" className={styles.alert}>{error}</p>}
  </PracticeFrame>;
}
