"use client";

import { useEffect, useRef } from "react";
import type { PdfReviewProgress } from "./pdf-review-api";
import { KaZhenMascot } from "../mascot/kazhen-mascot";
import { useUi } from "../ui-provider";
import { LessonEnergy } from "../ui/credit-balances";

export type QuestionProgress = Extract<PdfReviewProgress, { type: "question" }>;
export type StageProgress = Exclude<PdfReviewProgress, QuestionProgress>;

export function pdfStageMessage(stage: StageProgress | null, t: (vi: string, en: string) => string, fileNames: string[], practice: boolean) {
  if (!stage) return t("Đang tải tài liệu lên.", "Uploading the document.");
  if (stage.type === "ready") return t("Đang kiểm tra tài liệu và hạn mức.", "Checking documents and credits.");
  if (stage.type === "reservation") return t("Đã tạm giữ credit để soạn bài.", "Credits reserved for generation.");
  if (stage.type === "balance") return t("Đã cập nhật số dư credit.", "Credit balance updated.");
  if (stage.type === "batch") {
    const sources = stage.sources ?? [{ fileIndex: 0, firstPage: stage.firstPage, lastPage: stage.lastPage }];
    const pages = sources.map(({ fileIndex, firstPage, lastPage }) => {
      const span = firstPage === lastPage ? `${firstPage}` : `${firstPage}–${lastPage}`;
      return fileNames.length > 1 ? `${fileNames[fileIndex]} (${span})` : span;
    }).join(", ");
    return practice ? t(`Đang soạn bài luyện từ trang ${pages}.`, `Drafting practice from pages ${pages}.`) :
      t(`Đang soạn câu hỏi từ trích đoạn ở trang ${pages}.`, `Writing questions from excerpts on pages ${pages}.`);
  }
  if (stage.type === "check") {
    return stage.accepted === undefined
      ? t("Nhóm " + stage.batch + "/" + stage.total + " · đang giải lại " + stage.reviewed + " câu để kiểm đáp án.", "Batch " + stage.batch + "/" + stage.total + " · independently checking " + stage.reviewed + " answers.")
      : t("Nhóm " + stage.batch + "/" + stage.total + " · giữ " + stage.accepted + ", loại " + (stage.reviewed - stage.accepted) + " sau kiểm tra.", "Batch " + stage.batch + "/" + stage.total + " · kept " + stage.accepted + ", rejected " + (stage.reviewed - stage.accepted) + ".");
  }
  const prefix = fileNames.length > 1 ? `${fileNames[stage.fileIndex ?? 0]} · ` : "";
  if (stage.stage === "image") return prefix + t(`Đang phân tích hình ở trang ${stage.page}.`, `Reading visuals on page ${stage.page}.`);
  if (stage.stage === "image-skipped") return prefix + t(`Chưa đọc được hình ở trang ${stage.page}.`, `Unable to interpret visuals on page ${stage.page}.`);
  if (stage.stage === "ocr") return prefix + t(`Đang đọc chữ trên ảnh ở trang ${stage.page}.`, `Reading the text in the scan on page ${stage.page}.`);
  if (stage.stage === "skipped") return prefix + t(`Trang ${stage.page} chưa có văn bản dùng để soạn câu.`, `Page ${stage.page} has no usable source text.`);
  return prefix + t(`Đã quét lớp chữ ${stage.processed}/${stage.total} trang.`, `Scanned the text layer of ${stage.processed} of ${stage.total} pages.`);
}

export function PdfReviewLog({ events, fileNames, practice = false }: { events: PdfReviewProgress[]; fileNames: string[]; practice?: boolean }) {
  const { t } = useUi();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [events]);
  return <ol ref={list} role="log" aria-label={t("Nhật ký tạo đề", "Review activity")}
    className="max-h-56 space-y-2 overflow-y-auto overscroll-contain px-3 py-2 text-sm">
    {events.length === 0 && <li>{t("Đang gửi tài liệu.", "Sending the document.")}</li>}
    {events.map((event, index) => <li key={index} className="break-words text-ink-muted">
      {event.type === "question" ? <>
        <p className="font-semibold text-ink">{practice ? t(`Mục ${event.index} có nguồn · trang ${event.page}`, `Item ${event.index} has a source · page ${event.page}`) :
          t(`Đã kiểm câu ${event.index} · trang ${event.page}`, `Checked question ${event.index} · page ${event.page}`)}{fileNames.length > 1 && ` · ${fileNames[event.fileIndex ?? 0]}`}</p>
        <p>{event.prompt}</p><p>{event.explanation}</p>
      </> : pdfStageMessage(event, t, fileNames, practice)}
    </li>)}
  </ol>;
}

export function PdfReviewLoading({ stage, events, verified, count, fileNames, onCancel, tracking, cancelling, cancelFailed, practice = false }: {
  stage: StageProgress | null;
  events: PdfReviewProgress[];
  verified: number;
  count: number;
  fileNames: string[];
  onCancel?: () => void;
  tracking?: "submitted" | "reconnecting" | "running";
  cancelling?: boolean;
  cancelFailed?: boolean;
  practice?: boolean;
}) {
  const { t, pdfCredits } = useUi();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  verified = Math.min(verified, count);
  const message = cancelling ? t("Đang gửi yêu cầu hủy…", "Sending cancellation…")
    : tracking === "reconnecting" ? t("Đang kết nối lại để kiểm tra phiên soạn bài…", "Reconnecting to check your generation session…")
    : tracking === "running" ? t("Máy chủ vẫn đang soạn bài. KaZhen sẽ tự lấy kết quả khi xong.", "The server is still working. KaZhen will retrieve the result when ready.")
    : pdfStageMessage(stage, t, fileNames, practice);

  return (
    <section aria-label={t("KaZhen đang tạo đề", "KaZhen is creating the review")}
      className="col-start-1 row-start-1 grid min-w-0 content-center">
      <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(150px,0.7fr)_minmax(0,1.6fr)] sm:gap-6">
        <div className="grid min-w-0 place-items-center">
          <KaZhenMascot state="processing" animateProcessing size={210} className="w-28! sm:w-[210px]!" />
        </div>
        <div className="min-w-0 space-y-4">
          <div>
            <h3 ref={heading} tabIndex={-1} className="text-xl font-bold text-ink">{t("Chờ chút nhé, KaZhen đang soạn bài cho bạn", "Hang tight, KaZhen is preparing your review")}</h3>
            <p role="status" className="mt-1 text-sm leading-relaxed text-ink-muted">{message}</p>
          </div>
          {!!pdfCredits?.reserved && <LessonEnergy balance={pdfCredits} />}
          <div className="space-y-1.5">
            <p className="text-sm font-semibold tabular-nums text-ink">{practice ? t(`${verified}/${count} mục có nguồn đối chiếu`, `${verified}/${count} items with a source`) : t(`${verified}/${count} câu đã đối chiếu`, `${verified}/${count} questions checked`)}</p>
            <progress value={verified} max={count} className="pdf-generation-progress" aria-label={t("Số mục đã đối chiếu", "Source-checked item count")} />
          </div>
          <div className="min-w-0 rounded-lg border border-line bg-canvas/60">
            <p className="border-b border-line px-3 py-2 text-xs font-bold text-ink">{t("Nhật ký tạo đề", "Review activity")}</p>
            <PdfReviewLog events={events} fileNames={fileNames} practice={practice} />
          </div>
          {tracking && <p className="text-sm text-ink-muted">{t("Bạn có thể rời trang. Mở lại màn hình soạn PDF trên trình duyệt này để tiếp tục.", "You can leave this page. Reopen the PDF review on this browser to continue.")}</p>}
          {cancelFailed && <p role="alert" className="text-sm text-rose-700">{t("Chưa xác nhận được yêu cầu hủy. Hãy thử lại khi có kết nối.", "Cancellation could not be confirmed. Try again when connected.")}</p>}
          {onCancel && <div className="flex justify-end">
            <button type="button" className="secondary min-h-11" onClick={onCancel} disabled={cancelling}>
              {tracking ? t("Hủy soạn bài", "Cancel generation") : t("Dừng ước tính", "Stop estimate")}
            </button>
          </div>}
        </div>
      </div>
    </section>
  );
}
