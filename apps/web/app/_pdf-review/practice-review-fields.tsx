import type { InteractiveKind } from "../activity-kinds";
import { TeacherAudioField } from "../teacher-audio-field";
import { useUi } from "../ui-provider";
import type { PdfPracticeUnit } from "./pdf-review-api";
import { fieldClass, labelClass } from "./review-fields";

export type ReviewPracticeUnit = PdfPracticeUnit & { keep: boolean };
export type ReviewAudioContext = { scope: "public" | "class"; classId?: string; lessonAudio?: string | null };

export function PracticeReviewFields({ unit, type, index, sourceUrl, fileName, disabled, media, getToken, onBusyChange, onChange }: {
  unit: ReviewPracticeUnit; type: InteractiveKind; index: number; sourceUrl?: string; fileName?: string; disabled: boolean;
  media: ReviewAudioContext; getToken: () => Promise<string | null>; onBusyChange: (busy: boolean) => void;
  onChange: (patch: Partial<ReviewPracticeUnit>) => void;
}) {
  const { t } = useUi();
  const sentence = type === "sentence_order";
  const dictation = type === "dictation";
  const vocabulary = !sentence && !dictation;
  return <fieldset className="authoring-group" disabled={disabled}>
    <legend>{t(`Mục ${index + 1}`, `Item ${index + 1}`)}</legend>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={unit.keep} onChange={event => onChange({ keep: event.target.checked })} />
        {t("Giữ mục này", "Keep this item")}
      </label>
      {sourceUrl && <a href={`${sourceUrl}#page=${unit.sourcePage}`} target="_blank" rel="noreferrer" className="text-sm underline">
        {fileName && `${fileName} · `}{t(`Trang ${unit.sourcePage}`, `Page ${unit.sourcePage}`)}
      </a>}
    </div>
    {unit.keep && <>
      {!dictation && <label className={labelClass}>{sentence ? t("Gợi ý câu", "Sentence cue") : t("Chữ Hán", "Chinese")}
        <input className={fieldClass} value={unit.prompt} onChange={event => onChange({ prompt: event.target.value })} />
      </label>}
      {sentence ? <label className={labelClass}>{t("Các thẻ theo thứ tự đúng, mỗi dòng một thẻ", "Tiles in the correct order, one per line")}
        <textarea className={fieldClass} rows={4} value={unit.options?.join("\n") ?? ""} onChange={event => {
          const options = event.target.value.split("\n");
          onChange({ options, correctAnswer: options.map(value => value.trim()).join("") });
        }} />
        <output className="text-sm font-bold" lang="zh-Hans">{unit.correctAnswer}</output>
      </label> : <label className={labelClass}>{dictation ? t("Câu chép từ PDF", "Transcript from the PDF") : t("Nghĩa", "Meaning")}
        <input className={fieldClass} value={unit.correctAnswer} maxLength={dictation ? 120 : 200}
          onChange={event => onChange({ correctAnswer: event.target.value })} />
      </label>}
      {vocabulary && <label className={labelClass}>Pinyin
        <input className={fieldClass} value={unit.pinyin ?? ""} onChange={event => onChange({ pinyin: event.target.value })} />
      </label>}
      {!vocabulary && <label className={labelClass}>{t("Giải thích", "Explanation")}
        <textarea className={fieldClass} rows={2} value={unit.explanation ?? ""}
          placeholder={t("Bổ sung lời giải thích trước khi lưu", "Add an explanation before saving")}
          onChange={event => onChange({ explanation: event.target.value })} />
      </label>}
      {dictation && <>
        {media.lessonAudio && !unit.audioAssetId && <button type="button" className="secondary" onClick={() => onChange({ audioAssetId: media.lessonAudio })}>
          {t("Dùng clip của bài học nếu đọc đúng câu này", "Use the lesson recording if it reads this sentence")}
        </button>}
        <TeacherAudioField title={t("Bản thu đọc đúng câu này", "Recording of this exact sentence")} getToken={getToken}
          scope={media.scope} classId={media.classId} assetId={unit.audioAssetId} disabled={disabled}
          onChange={audioAssetId => onChange({ audioAssetId })} onBusyChange={onBusyChange} />
      </>}
    </>}
  </fieldset>;
}
