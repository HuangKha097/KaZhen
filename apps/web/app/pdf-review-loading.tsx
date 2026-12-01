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
  if (stage.stage === "ocr") return t(`Đang đọc chữ trên ảnh ở trang ${stage.page}.`, `Reading the text in the scan on page ${stage.page}.`);
  if (stage.stage === "skipped") return t(`Trang ${stage.page} chưa đọc được. KaZhen đang tiếp tục với các trang khác.`, `KaZhen could not read page ${stage.page} and is continuing with the other pages.`);
  return t(`Đã đọc ${stage.processed}/${stage.total} trang.`, `Read ${stage.processed} of ${stage.total} pages.`);
}

export function PdfReviewLoading({ stage, questions, count, onCancel }: {
  stage: StageProgress | null;
  questions: QuestionProgress[];
  count: number;
  onCancel: () => void;
}) {
  const { t } = useUi();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancel.current?.focus({ preventScroll: true }); }, []);
  const verified = Math.min(questions.at(-1)?.index ?? 0, count);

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
            <ol role="log" aria-label={t("Nhật ký tạo đề", "Review activity")}
              className="min-h-16 max-h-36 space-y-2 overflow-y-auto overscroll-contain px-3 py-2 text-sm">
              {questions.length === 0 ? <li className="text-ink-muted">{t("Câu hỏi sẽ hiện ở đây khi KaZhen đối chiếu xong với tài liệu.", "Questions will appear here after KaZhen checks them against the document.")}</li> :
                [...questions].reverse().map(question => <li key={question.index} className="break-words">
                  <p className="font-semibold text-ink">{t(`Đã đối chiếu câu ${question.index} với trang ${question.page}.`, `Checked question ${question.index} against page ${question.page}.`)}</p>
                  <p className="text-ink-muted">{question.prompt}</p>
                </li>)}
            </ol>
          </div>
          <div className="flex justify-end">
            <button ref={cancel} type="button" className="secondary min-h-11" onClick={onCancel}>{t("Dừng tạo đề", "Stop generation")}</button>
          </div>
        </div>
      </div>
    </section>
  );
}
