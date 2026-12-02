"use client";

import { useEffect, useRef } from "react";
import type { PdfReviewProgress } from "./lessons-api";
import { KaZhenMascot } from "./mascot/kazhen-mascot";
import { useUi } from "./ui-provider";

export type QuestionProgress = Extract<PdfReviewProgress, { type: "question" }>;
export type StageProgress = Exclude<PdfReviewProgress, QuestionProgress>;

function statusMessage(stage: StageProgress | null, t: (vi: string, en: string) => string) {
  if (!stage) return t("Đang tải tài liệu lên.", "Uploading the document.");
  if (stage.type === "ready") return t("KaZhen đang mở tài liệu.", "KaZhen is opening the document.");
  if (stage.type === "batch") {
    const pages = stage.firstPage === stage.lastPage ? `${stage.firstPage}` : `${stage.firstPage}–${stage.lastPage}`;
    return t(`Đang soạn câu hỏi dựa trên trang ${pages}.`, `Writing questions using ${stage.firstPage === stage.lastPage ? "page" : "pages"} ${pages}.`);
  }
  if (stage.type === "check") {
    return stage.accepted === undefined
      ? t("Nhóm " + stage.batch + "/" + stage.total + " · đang giải lại " + stage.reviewed + " câu để kiểm đáp án.", "Batch " + stage.batch + "/" + stage.total + " · independently checking " + stage.reviewed + " answers.")
      : t("Nhóm " + stage.batch + "/" + stage.total + " · giữ " + stage.accepted + ", loại " + (stage.reviewed - stage.accepted) + " sau kiểm tra.", "Batch " + stage.batch + "/" + stage.total + " · kept " + stage.accepted + ", rejected " + (stage.reviewed - stage.accepted) + ".");
  }
  if (stage.stage === "image") return t("Đang phân tích hình, bảng hoặc biểu đồ ở trang " + stage.page + ".", "Reading visuals on page " + stage.page + ".");
  if (stage.stage === "image-skipped") return t("Chưa đọc được hình ở trang " + stage.page + ".", "Unable to interpret visuals on page " + stage.page + ".");
  if (stage.stage === "ocr") return t(`Đang đọc chữ trên ảnh ở trang ${stage.page}.`, `Reading the text in the scan on page ${stage.page}.`);
  if (stage.stage === "skipped") return t(`Trang ${stage.page} chưa đọc được. KaZhen đang tiếp tục với các trang khác.`, `KaZhen could not read page ${stage.page} and is continuing with the other pages.`);
  return t(`Đã đọc ${stage.processed}/${stage.total} trang.`, `Read ${stage.processed} of ${stage.total} pages.`);
}

export function PdfReviewLog({ events }: { events: PdfReviewProgress[] }) {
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
        <p className="font-semibold text-ink">{t("Đã kiểm câu " + event.index + " · trang " + event.page, "Checked question " + event.index + " · page " + event.page)}</p>
        <p>{event.prompt}</p><p>{event.explanation}</p>
      </> : statusMessage(event, t)}
    </li>)}
  </ol>;
}

export function PdfReviewLoading({ stage, events, verified, count, onCancel }: {
  stage: StageProgress | null;
  events: PdfReviewProgress[];
  verified: number;
  count: number;
  onCancel: () => void;
}) {
  const { t } = useUi();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancel.current?.focus({ preventScroll: true }); }, []);
  verified = Math.min(verified, count);

  return (
    <section aria-label={t("KaZhen đang tạo đề", "KaZhen is creating the review")}
      className="col-start-1 row-start-1 grid min-w-0 content-center">
      <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(150px,0.7fr)_minmax(0,1.6fr)] sm:gap-6">
        <div className="grid min-w-0 place-items-center">
          <KaZhenMascot state="processing" size={210} className="w-28! sm:w-[210px]!" />
        </div>
        <div className="min-w-0 space-y-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold text-ink-muted">
              <span aria-hidden="true" className="size-2 rounded-full bg-forest" />{t("AI đang làm việc", "AI is working")}
            </p>
            <h3 className="mt-1 text-xl font-bold text-ink">{t("Đang soạn bài ôn", "Creating the review")}</h3>
            <p role="status" className="mt-1 text-sm leading-relaxed text-ink-muted">{statusMessage(stage, t)}</p>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold tabular-nums text-ink">{t(`${verified}/${count} câu đã đối chiếu`, `${verified}/${count} questions checked`)}</p>
            <progress value={verified} max={count} className="pdf-generation-progress" aria-label={t("Số câu đã đối chiếu", "Checked question count")} />
          </div>
          <div className="min-w-0 rounded-lg border border-line bg-canvas/60">
            <p className="border-b border-line px-3 py-2 text-xs font-bold text-ink">{t("Nhật ký tạo đề", "Review activity")}</p>
            <PdfReviewLog events={events} />
          </div>
          <div className="flex justify-end">
            <button ref={cancel} type="button" className="secondary min-h-11" onClick={onCancel}>{t("Dừng tạo đề", "Stop generation")}</button>
          </div>
        </div>
      </div>
    </section>
  );
}
