import type { ReactNode } from "react";
import { useUi } from "../ui-provider";
import { fieldClass, labelClass, type ReviewQuestion } from "./review-fields";

type Props = {
  question: ReviewQuestion;
  index: number;
  sourceUrl: string;
  fileName?: string;
  isOcrSource: boolean;
  promptLimit: number;
  disabled: boolean;
  onChange: (patch: Partial<ReviewQuestion>) => void;
  children?: ReactNode;
};

export function ReviewQuestionFields({ question, index, sourceUrl, fileName, isOcrSource, promptLimit, disabled, onChange, children }: Props) {
  const { t } = useUi();
  return <fieldset className="min-w-0 space-y-3 rounded-lg border border-lavender p-3" disabled={disabled}>
    <legend className="px-1 text-sm font-semibold">{t(`Câu ${index + 1}`, `Question ${index + 1}`)}</legend>
    <label className="inline-flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" checked={question.keep} onChange={event => onChange({ keep: event.target.checked })} />
      {t("Giữ câu này", "Keep this question")}
    </label>
    <div className="rounded-lg bg-canvas p-3 text-sm">
      {fileName && <p className="mb-1 font-semibold">{fileName}</p>}
      <a className="font-semibold underline" target="_blank" rel="noopener noreferrer" href={`${sourceUrl}#page=${question.sourcePage}`}>
        {t(`Mở PDF ở trang ${question.sourcePage}`, `Open PDF at page ${question.sourcePage}`)}
      </a>
      {question.sourceImage && <span className="ml-2 text-xs font-semibold">{t("Nguồn hình ảnh", "Image evidence")}</span>}
      {isOcrSource && <span className="ml-2 text-xs text-ink-muted">{t("Nguồn OCR", "OCR source")}</span>}
      <blockquote className="mt-1 break-words text-ink-muted">{question.sourceQuote}</blockquote>
    </div>
    {children}
    <label className={labelClass}>
      {t("Nội dung câu hỏi", "Question text")}
      <textarea className={fieldClass} rows={3} maxLength={promptLimit} value={question.prompt} onChange={event => onChange({ prompt: event.target.value })} />
    </label>
    <p className="text-sm">{t("Chọn một đáp án đúng", "Select one correct answer")}</p>
    {question.options.map((option, position) => (
      <div key={position} className="flex items-center gap-3">
        <input type="radio" className="shrink-0" name={`pdf-answer-${index}`} checked={question.answerIndex === position}
          aria-label={t(`Đáp án đúng là phương án ${position + 1}`, `Option ${position + 1} is correct`)}
          onChange={() => onChange({ answerIndex: position })} />
        <input className={fieldClass} value={option} maxLength={200} aria-label={t(`Phương án ${position + 1}`, `Option ${position + 1}`)}
          onChange={event => onChange({ options: question.options.map((value, optionIndex) => optionIndex === position ? event.target.value : value) })} />
      </div>
    ))}
    <label className={labelClass}>
      {t("Giải thích đáp án", "Answer explanation")}
      <textarea className={fieldClass} rows={2} maxLength={600} value={question.explanation} onChange={event => onChange({ explanation: event.target.value })} />
    </label>
  </fieldset>;
}
