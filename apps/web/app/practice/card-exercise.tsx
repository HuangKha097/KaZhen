"use client";

import { useId, useState } from "react";
import type { InteractiveKind } from "../activity-kinds";
import { AudioPlayer } from "../audio-player";
import type { PracticeUnit, SubmitAnswerResponse } from "../practice-api";
import { AppIcon } from "../ui/app-icon";
import { useUi } from "../ui-provider";
import type { ExerciseSession } from "./interactive-practice";
import { ExerciseFooter, ExerciseHeading, PracticeFrame } from "./practice-frame";
import styles from "./practice-flow.module.css";

type CardKind = Exclude<InteractiveKind, "matching">;

export function CardExercise(session: ExerciseSession & { type: CardKind }) {
  const { data, finish, onExit } = session;
  const { units } = data.activity;
  const answered = new Set(data.answers.map(answer => answer.unitId));
  const [index, setIndex] = useState(() => Math.max(0, units.findIndex(unit => !answered.has(unit.id))));
  const unit = units[index]!;
  const nextIndex = units.slice(index + 1).findIndex(item => !answered.has(item.id));
  const another = nextIndex < 0 ? units.findIndex((item, position) => position !== index && !answered.has(item.id)) : index + 1 + nextIndex;

  return <CardQuestion key={unit.id} {...session} unit={unit} index={index}
    onNext={() => another >= 0 ? setIndex(another) : finish()}
    onSkip={session.type === "flashcard" ? undefined : () => another >= 0 ? setIndex(another) : onExit()} />;
}

function CardQuestion({ type, unit, index, data, metrics, busy, error, submit, onExit, onNext, onSkip, mascot }: ExerciseSession & {
  type: CardKind; unit: PracticeUnit; index: number; onNext: () => void; onSkip?: () => void;
}) {
  const { t } = useUi();
  const transcriptionId = useId();
  const [tiles, setTiles] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [reply, setReply] = useState<SubmitAnswerResponse>();
  const sentence = type === "sentence_order";
  const dictation = type === "dictation";
  const card = type === "flashcard";
  const total = data.activity.units.length;
  const answer = sentence ? tiles.map(tile => unit.options[tile]).join("") : typed.trim();
  const canCheck = Boolean(answer) && (!sentence || tiles.length === unit.options.length);
  const feedback = reply && "feedback" in reply ? reply.feedback : undefined;
  const rating = reply && "rating" in reply ? reply.rating : undefined;
  const tone = feedback ? feedback.isCorrect ? "correct" : "incorrect" : undefined;

  async function save(value: string) {
    if (busy || reply) return;
    const saved = await submit(unit.id, value);
    if (saved) setReply(saved);
  }

  const title = sentence ? t("Xếp thành câu tiếng Trung", "Build this sentence in Chinese") :
    dictation ? t("Gõ lại câu bạn nghe", "Type what you hear") : t("Nhớ nghĩa rồi lật thẻ", "Recall and flip the card");
  const instruction = sentence ? t("Chạm thẻ trong khay để bỏ ra trước khi kiểm tra.", "Tap a tile in your tray to remove it before checking.") :
    dictation ? t("Dùng Nghe chậm nếu bạn cần nghe rõ hơn.", "Use Slow audio if you need a clearer listen.") :
      t("Lật thẻ để xem pinyin và nghĩa, rồi tự đánh giá.", "Flip to see pinyin and meaning, then rate your recall.");
  const nextLabel = data.progress.isComplete ? t("Hoàn thành", "Finish") : card ? t("Thẻ tiếp theo", "Next card") : t("Tiếp tục", "Continue");
  const flip = () => setFlipped(value => !value);
  const genericSentencePrompt = unit.prompt === "Xếp các thẻ thành câu." || unit.prompt === "Arrange the tiles into a sentence.";

  return <PracticeFrame done={data.progress.answeredUnits} total={total} metrics={metrics} onExit={onExit} wide={sentence} mascot={mascot}
    tutor={{ attemptId: data.attempt.id, unitId: unit.id }} footer={
    <ExerciseFooter title={busy ? t("Đang lưu…", "Saving…") : feedback
      ? feedback.isCorrect ? t("Chính xác", "Correct") : t("Chưa chính xác", "Not quite")
      : rating ? (rating === "remembered" ? t("Đã nhớ", "Remembered") : t("Đánh dấu để ôn lại", "Marked for review"))
      : sentence ? t("Chạm các thẻ để ghép câu", "Tap tiles to assemble") : dictation ? t("Lắng nghe", "Listen carefully") : t("Thử sức ghi nhớ", "Test your memory")}
      text={feedback ? [feedback.correctAnswer, feedback.explanation].filter(Boolean).join(" · ") : rating ? undefined : instruction} tone={tone}>
      {reply ? <button type="button" className={styles.primary} onClick={() => mascot.proceed(unit.id, onNext)}>{nextLabel}</button> : !card && <>
        {onSkip && <button type="button" className={styles.button} disabled={busy} onClick={onSkip}>
          {dictation ? t("Để nghe sau", "Listen later") : t("Bỏ qua tạm", "Skip for now")}
        </button>}
        <button type="button" className={styles.primary} disabled={busy || !canCheck} onClick={() => void save(answer)}>{t("Kiểm tra", "Check")}</button>
      </>}
    </ExerciseFooter>
  }>
    <ExerciseHeading type={type} title={title} detail={card ? t(`Thẻ ${index + 1}/${total}`, `Card ${index + 1} of ${total}`) : `${index + 1}/${total}`}
      thinking={!busy && !reply && !flipped}
      action={card && <button type="button" className={styles.button} onClick={flip} aria-pressed={flipped}>
        <AppIcon name="refresh" size={16} />{t("Lật thẻ", "Flip card")}
      </button>} />
    {data.activity.instructions && <p>{data.activity.instructions}</p>}
    {sentence && <>
      {!genericSentencePrompt && <p className={styles.panel}>{unit.prompt}</p>}
      {unit.audioAssetId && <AudioPlayer assetId={unit.audioAssetId} title={t("Nghe câu", "Listen to the sentence")} practiceRates={[1]} />}
      <div className={styles.group}>
        <div className={styles.trayHead}>
          <span className={styles.label}>{t("Câu của bạn", "Your sentence")}</span>
          {tiles.length > 0 && !reply && <button type="button" className={styles.clear} disabled={busy} onClick={() => setTiles([])}>{t("Xóa hết", "Clear all")}</button>}
        </div>
        <div className={`${styles.panel} ${styles.tray}`} role="group" aria-label={t("Câu của bạn", "Your sentence")}>
          {tiles.length ? tiles.map(tile => <button key={tile} type="button" className={styles.tile} disabled={busy || Boolean(reply)} data-selected
            aria-label={t(`Bỏ thẻ ${unit.options[tile]}`, `Remove ${unit.options[tile]}`)} onClick={() => setTiles(items => items.filter(item => item !== tile))}>
            <span lang="zh-Hans">{unit.options[tile]}</span>{!reply && <AppIcon name="close" size={14} />}
          </button>) : <span className={styles.label}>{t("Thẻ đã chọn sẽ hiện ở đây", "Selected tiles appear here")}</span>}
        </div>
      </div>
      {!reply && <div className={styles.group}>
        <p className={styles.label}>{t("Chạm để thêm thẻ", "Tap tiles to add")}</p>
        <div className={styles.tileRow}>{unit.options.map((tile, position) => !tiles.includes(position) && <button key={position} type="button" className={styles.tile} lang="zh-Hans" disabled={busy}
          onClick={() => setTiles(items => [...items, position])}>{tile}</button>)}</div>
      </div>}
    </>}
    {dictation && <>
      {unit.audioAssetId
        ? <AudioPlayer assetId={unit.audioAssetId} title={t("Phát âm thanh", "Play audio")} practiceRates={data.activity.playbackRates ?? [1, 0.75]} />
        : <p role="alert" className={styles.alert}>{t("Câu này chưa có bản thu.", "There is no recording for this question.")}</p>}
      <div className={styles.group}>
        <label className={styles.label} htmlFor={transcriptionId}>{t("Câu bạn chép", "Your transcription")}</label>
        <textarea id={transcriptionId} value={typed} readOnly={Boolean(reply)} disabled={busy} rows={3}
          onChange={event => setTyped(event.target.value)}
          onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !event.nativeEvent.isComposing && canCheck) { event.preventDefault(); void save(answer); } }}
          placeholder={t("Gõ lại bằng chữ Hán…", "Type in Chinese characters…")} className={`${styles.panel} ${styles.input}`} />
      </div>
    </>}
    {card && <>
      <button type="button" className={styles.flashcard} onClick={flip} aria-pressed={flipped}>
        <span className={styles.eyebrow}>{flipped ? t("Pinyin và nghĩa", "Pinyin and meaning") : t("Chạm để xem nghĩa", "Tap to reveal the meaning")}</span>
        <strong lang="zh-Hans">{unit.prompt}</strong>
        {flipped && <><span>{unit.pinyin}</span><span>{unit.translation}</span></>}
      </button>
      <div className={styles.ratings}>
        <button type="button" className={styles.button} disabled={!flipped || busy || Boolean(reply)} onClick={() => void save("review")}><AppIcon name="refresh" size={17} />{t("Ôn lại", "Review")}</button>
        <button type="button" className={styles.primary} disabled={!flipped || busy || Boolean(reply)} onClick={() => void save("remembered")}><AppIcon name="check" size={17} />{t("Đã nhớ", "Remembered")}</button>
      </div>
    </>}
    {error && <p role="alert" className={styles.alert}>{error}</p>}
  </PracticeFrame>;
}
