import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ActivityKind } from "../activity-kinds";
import { requestApiResponse } from "../api-response";
import type { RecordedAnswer, SubmitAnswerResponse } from "../practice-api";
import { AppIcon } from "../ui/app-icon";
import { useUi } from "../ui-provider";
import styles from "./practice-flow.module.css";

const messages = {
  streak: [
    ["Giỏi quá!", "Nicely done!"],
    ["Bạn đang vào guồng rồi!", "You’re on a roll!"],
    ["KaZhen cổ vũ bạn!", "KaZhen is cheering you on!"],
    ["Phong độ quá!", "You’re flying!"],
  ],
  encourage: [
    ["Thử nhớ lại điều bạn vừa học nhé.", "Take a moment to recall what you learned."],
    ["Chậm lại một nhịp. Bạn làm được mà.", "Take it one step at a time. You’ve got this."],
    ["Nhớ lại một ví dụ quen thuộc rồi thử tiếp nhé.", "Think of a familiar example, then give it another go."],
  ],
} as const;

type InterludeVariant = keyof typeof messages;
type Cue = {
  unitId: string;
  variant: InterludeVariant;
  count: number;
  message: readonly [string, string];
  advance?: () => void;
};

const mascotPath = (variant: InterludeVariant | "thinking") => `/mascot/practice-${variant}`;
const outcome = (answer: RecordedAnswer) => answer.rating ? answer.rating === "remembered" : answer.isCorrect;

function Mascot({ variant }: { variant: InterludeVariant | "thinking" }) {
  const src = mascotPath(variant);
  return <picture className={styles.practiceMascot} aria-hidden="true">
    <source media="(prefers-reduced-motion: reduce)" srcSet={`${src}-still.webp`} />
    <img src={`${src}.webp`} alt="" width={192} height={192} draggable={false} />
  </picture>;
}

export function PracticeThinking({ active }: { active: boolean }) {
  const [show] = useState(() => Math.random() < 1 / 3);
  if (!show) return null;
  return <span className={styles.practiceThinking} aria-hidden="true">{active && <Mascot variant="thinking" />}</span>;
}

function ReviewSources({ attemptId, names, onContinue, leaving }: {
  attemptId: string; names: string[]; onContinue: () => void; leaving: boolean;
}) {
  const { getToken } = useAuth();
  const { t } = useUi();
  const request = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => request.current?.abort(), []);

  async function open(index: number) {
    if (request.current || leaving) return;
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setOpening(index);
    try {
      const path = `/practice-attempts/${encodeURIComponent(attemptId)}/review-sources/${index}`;
      const response = await requestApiResponse(path, await getToken(), { signal: controller.signal });
      const pdf = await response.blob();
      controller.signal.throwIfAborted();
      if (pdf.type !== "application/pdf") throw new Error("The original PDF could not be opened");
      const resume = new URL(window.location.href);
      resume.searchParams.set("attemptId", attemptId);
      window.history.replaceState(window.history.state, "", resume);
      window.location.assign(URL.createObjectURL(pdf));
      window.addEventListener("pageshow", event => {
        if (event.persisted) window.location.reload();
      }, { once: true });
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setOpening(null);
    }
  }

  return <section className={styles.reviewSources} aria-label={t("Ôn lại bài ngay", "Review the lesson now")}>
    <h2>{t("Ôn lại bài ngay", "Review the lesson now")}</h2>
    <ul>
      {names.map((name, index) => <li key={index}>
        <button className={styles.button} type="button" disabled={opening !== null || leaving} onClick={() => void open(index)}>
          <AppIcon name="book" size={18} />
          <span>{opening === index ? t(`Đang mở ${name}…`, `Opening ${name}…`) : name}</span>
          <AppIcon name="external" size={15} />
        </button>
      </li>)}
    </ul>
    {failed && <p role="alert" className={styles.alert}>{t("Chưa mở được PDF. Hãy thử lại hoặc tiếp tục luyện tập.", "Could not open the PDF. Try again or continue practicing.")}</p>}
    <button className={styles.primary} type="button" disabled={opening !== null || leaving} onClick={onContinue}>{t("Tiếp tục", "Continue")}</button>
  </section>;
}

export function usePracticeMascot(type: ActivityKind, attemptId?: string, pdfSourceNames?: string[]) {
  const { t } = useUi();
  const [cue, setCue] = useState<Cue | null>(null);
  const [phase, setPhase] = useState<"leaving" | "returning" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reset = useCallback(() => {
    setCue(null);
    setPhase(current => current === "leaving" ? null : current);
  }, []);
  const advance = cue?.advance;
  const canReview = cue?.variant === "encourage" && Boolean(attemptId && pdfSourceNames?.length);

  useEffect(() => {
    if (advance) heading.current?.focus();
  }, [advance]);

  useEffect(() => {
    if (phase === "returning") {
      const timer = window.setTimeout(() => setPhase(null), 220);
      return () => window.clearTimeout(timer);
    }
    if (!advance || (canReview && phase !== "leaving")) return;
    const timer = phase === "leaving"
      ? window.setTimeout(() => { setCue(null); setPhase("returning"); advance(); }, 240)
      : window.setTimeout(() => setPhase("leaving"), 2600);
    return () => window.clearTimeout(timer);
  }, [advance, canReview, phase]);

  function record(answer: SubmitAnswerResponse, prior: Iterable<RecordedAnswer>) {
    const correct = outcome(answer);
    if (correct === null || ("feedback" in answer && !answer.isFirstAnswer)) return;
    const saved = Array.from(prior);
    if (saved.some(item => item.unitId === answer.unitId)) return;

    // Saved answers are ordered by submission, including when the learner skipped ahead.
    let count = 1;
    for (const previous of saved.reverse()) {
      if (outcome(previous) !== correct) break;
      count++;
    }
    const milestone = correct ? count === 3 || count % 5 === 0 : count === 2;
    if (!milestone) { reset(); return; }

    const variant = correct ? "streak" : "encourage";
    const options = messages[variant];
    const message = options[Math.floor(Math.random() * options.length)]!;
    setCue({ unitId: answer.unitId, variant, count, message });
  }

  function proceed(unitId: string | undefined, next: () => void) {
    if (advance) return;
    if (cue && cue.unitId === unitId) setCue({ ...cue, advance: next });
    else next();
  }

  let interlude = null;
  if (cue && advance) {
    const message = t(cue.message[0], cue.message[1]);
    const detail = cue.variant === "encourage" ? message : type === "flashcard"
      ? t(`Bạn đã nhớ ${cue.count} thẻ liên tiếp.`, `You remembered ${cue.count} cards in a row.`)
      : type === "matching"
        ? t(`Bạn đã ghép đúng ${cue.count} cặp liên tiếp.`, `You matched ${cue.count} pairs in a row.`)
        : t(`Bạn đã đúng ${cue.count} câu liên tiếp.`, `You got ${cue.count} right in a row.`);
    interlude = <div className={styles.practiceInterlude} data-interactive-practice data-leaving={phase === "leaving" || undefined}>
      <div className={styles.interludeContent}>
        <Mascot variant={cue.variant} />
        <div className={styles.mascotMessage}>
          <h1 ref={heading} tabIndex={-1} aria-describedby="practice-mascot-message">
            {cue.variant === "encourage" ? t("Cố lên, bạn nhé!", "Keep going!") : message}
          </h1>
          <p id="practice-mascot-message">{detail}</p>
        </div>
        {canReview && attemptId && pdfSourceNames && <ReviewSources attemptId={attemptId} names={pdfSourceNames}
          leaving={phase === "leaving"} onContinue={() => setPhase("leaving")} />}
      </div>
    </div>;
  }

  const src = cue && mascotPath(cue.variant);
  const preload = src && <>
    <link rel="preload" as="image" href={`${src}.webp`} media="(prefers-reduced-motion: no-preference)" />
    <link rel="preload" as="image" href={`${src}-still.webp`} media="(prefers-reduced-motion: reduce)" />
  </>;
  return { record, proceed, reset, interlude, preload, returning: phase === "returning" };
}
