import { useId } from "react";
import { ACTIVITY_KINDS, INTERACTIVE_KINDS, type ActivityKind } from "../activity-kinds";
import { useUi } from "../ui-provider";
import { LessonEnergy, formatCredit } from "../ui/credit-balances";
import { fieldClass, labelClass } from "./review-fields";
import type { PdfCreditEntitlement, PdfEstimate, PdfReviewSources } from "./pdf-review-api";

export function PdfCreditSummary({ estimate, balance, credits, approved, onApprove }: { estimate?: PdfEstimate; balance: PdfCreditEntitlement | null; credits?: PdfReviewSources["credits"]; approved: boolean; onApprove: (value: boolean) => void }) {
  const { t, locale } = useUi();
  const amount = (milli: number) => formatCredit(milli, locale, true);
  const canReserve = estimate?.canReserve && balance?.available !== undefined && balance.available >= estimate.estimate.maximum && !balance.frozen;
  const cacheLabel = estimate && {
    miss: t("Cần xử lý tài liệu mới", "New processing required"),
    partial: t("Tái sử dụng một phần kiến thức", "Partial knowledge reuse"),
    knowledge: t("Tái sử dụng kiến thức đã xử lý", "Reusing processed knowledge"),
    result: t("Có kết quả tương thích để sử dụng lại", "Compatible result available for reuse"),
  }[estimate.cacheStatus];
  return <div className="space-y-2 text-sm">
    {balance?.configured ? <LessonEnergy balance={balance} /> : balance && <p role="status">{t("Hạn mức soạn bài chưa sẵn sàng.", "Lesson credits are unavailable.")}</p>}
    {credits && <div role="status" className="text-ink-muted">
      <p>{t(`Đã soạn bài · Đã dùng ${amount(credits.committed)} credit.`, `Review ready · Used ${amount(credits.committed)} credits.`)}</p>
      {!!credits.savings && <p>{t(`Tiết kiệm ${amount(credits.savings)} credit nhờ tái sử dụng.`, `Saved ${amount(credits.savings)} credits through reuse.`)}</p>}
    </div>}
    {estimate?.enabled && <>
      <div role="status" className="space-y-1 text-ink-muted">
        <p>{cacheLabel}</p>
        <p>{t(`Dự kiến ${amount(estimate.estimate.maximum)} credit tối đa.`, `Estimated maximum of ${amount(estimate.estimate.maximum)} credits.`)}
          {canReserve && ` ${t(`Còn ít nhất ${amount(estimate.remainingAfterMaximum)} credit sau thao tác.`, `At least ${amount(estimate.remainingAfterMaximum)} credits left after generation.`)}`}</p>
        {estimate.savings > 0 && <p>{t(`Đã xác nhận tiết kiệm ${amount(estimate.savings)} credit nhờ tái sử dụng.`, `Confirmed savings of ${amount(estimate.savings)} credits through reuse.`)}</p>}
      </div>
      {!canReserve && !approved ? <p role="status" className="text-red-800 dark:text-red-300">{balance?.frozen ? t("Credit trả phí đang được tạm khóa để xét hoàn tiền.", "Paid credits are held during refund review.")
        : t("Số dư không đủ cho mức tạm giữ. Hãy giảm số câu hoặc chọn ít tài liệu hơn.", "Available credits do not cover the reservation. Request fewer items or select fewer documents.")}</p>
        : <label className="flex items-start gap-2"><input type="checkbox" checked={approved} onChange={event => onApprove(event.target.checked)} />
          {t("Đồng ý tạm giữ mức dự kiến. Credit được quyết toán khi bài qua kiểm định.", "Approve the estimated reservation. Credits settle after the review passes validation.")}</label>}
    </>}
  </div>;
}

export type GenerationOptions = {
  requirements: string;
  count: number;
  pageMode: "all" | "range";
  startPage: string;
  endPage: string;
};

type Props = {
  files: File[];
  maxQuestions: number;
  maxFiles: number;
  maxPages: number;
  disabled: boolean;
  options: GenerationOptions;
  activityType?: ActivityKind;
  onActivityTypeChange?: (type: ActivityKind) => void;
  onChange: (options: GenerationOptions) => void;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
};

export function ReviewUploadFields({ files, maxQuestions, maxFiles, maxPages, disabled, options, activityType, onActivityTypeChange, onChange, onAddFiles, onRemoveFile }: Props) {
  const { t } = useUi();
  const fileHintId = useId();
  const minQuestions = Math.max(activityType === "matching" ? 2 : 1, files.length);
  const { count, requirements, pageMode, startPage, endPage } = options;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      {activityType && <label className={labelClass}>{t("Loại bài", "Activity type")}
        <select className={fieldClass} value={activityType} onChange={event => onActivityTypeChange?.(event.target.value as ActivityKind)}>
          {(["quiz", ...INTERACTIVE_KINDS] as const).map(type => <option key={type} value={type}>{t(ACTIVITY_KINDS[type].vi, ACTIVITY_KINDS[type].en)}</option>)}
        </select>
      </label>}
      <label className={labelClass}>{t("Yêu cầu soạn đề (tùy chọn)", "Question writing requirements (optional)")}
        <textarea className={`${fieldClass} resize-y`} rows={3} value={requirements} maxLength={1000} onChange={event => onChange({ ...options, requirements: event.target.value })} placeholder={t("Ví dụ: HSK 3, kiểm tra tình huống ứng dụng, giải thích bằng tiếng Việt", "For example: HSK 3, application questions, explanations in English")} />
      </label>
      <div className="space-y-1.5">
        <label className={labelClass}>
          {t("Tệp PDF", "PDF file")}
          <span className="relative flex min-h-11 min-w-0 items-center gap-3 rounded-xl border border-line bg-surface p-1.5 focus-within:outline-2 focus-within:outline-forest">
            <input className="absolute inset-0 size-full cursor-pointer opacity-0" type="file" accept="application/pdf,.pdf" multiple aria-describedby={fileHintId}
              onChange={event => { onAddFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
            <span aria-hidden="true" className="shrink-0 rounded-lg bg-lavender px-3 py-1.5">{t("Chọn tệp", "Choose files")}</span>
            <span aria-hidden="true" className="min-w-0 truncate pr-2 font-normal text-ink-muted">{t(`${files.length}/${maxFiles} tệp đã chọn`, `${files.length}/${maxFiles} files selected`)}</span>
          </span>
        </label>
        <p id={fileHintId} className="text-xs text-ink-muted">{t(`Tối đa ${maxFiles} tệp, tổng ${maxPages} trang. Mỗi tệp 25 MiB.`, `Up to ${maxFiles} files and ${maxPages} pages combined. 25 MiB per file.`)}</p>
        {!!files.length && <p className="text-xs text-ink-muted">{t(`Tổng dung lượng: ${(files.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024).toFixed(1)} MiB.`, `Total size: ${(files.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024).toFixed(1)} MiB.`)}</p>}
        {files.length > 0 && <ul className="divide-y divide-line rounded-xl border border-line px-3 text-sm">
          {files.map((file, index) => <li key={`${file.name}:${file.size}:${file.lastModified}`} className="flex items-center justify-between gap-2">
            <span className="min-w-0 break-words py-2">{file.name}</span>
            <button type="button" className="shrink-0 rounded-lg px-2 font-semibold text-forest hover:bg-lavender" aria-label={t(`Bỏ ${file.name}`, `Remove ${file.name}`)}
              onClick={() => onRemoveFile(index)}>{t("Bỏ", "Remove")}</button>
          </li>)}
        </ul>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className={labelClass}>{t("Phạm vi trang", "Pages")}
          <select className={fieldClass} value={pageMode} disabled={files.length > 1} onChange={event => onChange({ ...options, pageMode: event.target.value === "all" ? "all" : "range" })}>
            <option value="all">{t("Tất cả", "All")}</option>
            <option value="range">{t("Chọn khoảng trang", "Page range")}</option>
          </select>
        </label>
        <label className={labelClass}>{t("Từ trang", "From page")}
          <input className={fieldClass} type="number" min={1} step={1} value={startPage} disabled={pageMode === "all"} required={pageMode === "range"} onChange={event => onChange({ ...options, startPage: event.target.value })} />
        </label>
        <label className={labelClass}>{t("Đến trang", "To page")}
          <input className={fieldClass} type="number" min={Number(startPage) || 1} step={1} value={endPage} disabled={pageMode === "all"} required={pageMode === "range"} onChange={event => onChange({ ...options, endPage: event.target.value })} />
        </label>
        <label className={labelClass}>{activityType === "matching" ? t("Số cặp cần tạo", "Pairs to generate") : activityType === "flashcard" ? t("Số thẻ cần tạo", "Cards to generate") : t("Số câu cần tạo", "Questions to generate")}
          <select className={fieldClass} value={count} onChange={event => onChange({ ...options, count: Number(event.target.value) })}>
            {Array.from({ length: maxQuestions - minQuestions + 1 }, (_, index) => index + minQuestions).map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>
    </fieldset>
  );
}
