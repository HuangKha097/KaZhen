"use client";

import { ArrowDown, ArrowRight, FileText, Minus } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { useUi } from "../ui-provider";
import { isPdfJobActive, pdfJobHref, usePdfJobs } from "./pdf-job-provider";
import { pdfStageMessage } from "./pdf-review-loading";

export function PdfJobCard() {
  const { t } = useUi();
  const { job, cancel, dismiss } = usePdfJobs();
  const pathname = usePathname();
  const query = useSearchParams();
  const detailsId = useId();
  const [minimizedJob, setMinimizedJob] = useState<string>();
  if (!job) return null;
  const href = pdfJobHref(job.pointer);
  const { target, operationKey } = job.pointer;
  if (pathname === href.split("?")[0] && ("lessonId" in target || query.get("class") === target.classId)) return null;

  const active = isPdfJobActive(job.phase);
  const minimized = active && minimizedJob === operationKey;
  const complete = job.phase === "completed";
  const verified = complete ? job.count : Math.min(job.verified, job.count);
  const countLabel = job.practice ? t(`${verified}/${job.count} mục đã đối chiếu`, `${verified}/${job.count} items checked`)
    : t(`${verified}/${job.count} câu đã đối chiếu`, `${verified}/${job.count} questions checked`);
  const label = job.cancelling ? t("Đang hủy", "Cancelling")
    : job.phase === "reconnecting" ? t("Kết nối lại", "Reconnecting")
    : active ? t("Đang xử lý", "In progress")
    : complete ? t("Đã soạn xong", "Ready")
    : job.phase === "cancelled" ? t("Đã hủy", "Cancelled") : t("Soạn bài thất bại", "Generation failed");
  const actionClass = "inline-flex min-h-9 items-center rounded-lg px-2 font-bold text-forest hover:bg-peach focus-visible:outline-2";
  return <section aria-label={t("Tiến trình soạn bài PDF", "PDF generation progress")}
    className="pdf-job-card surface space-y-2.5 rounded-2xl px-3.5 py-2.5 text-xs shadow-lg">
    <header className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-peach text-forest"><FileText size={17} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h2 className="font-extrabold text-ink">{t("Soạn bài từ PDF", "PDF lesson generation")}</h2>
        <p role="status" className={active || complete ? "font-bold text-emerald-800" : "text-ink-muted"}>{label}</p>
      </div>
      {active && <button type="button" onClick={() => setMinimizedJob(minimized ? undefined : operationKey)} className={actionClass}
        aria-label={minimized ? t("Mở rộng tiến trình", "Expand progress") : t("Thu gọn tiến trình", "Minimize progress")}
        aria-expanded={!minimized} aria-controls={detailsId}>
        {minimized ? <ArrowDown size={16} aria-hidden /> : <Minus size={16} aria-hidden />}
      </button>}
      <button type="button" className={actionClass} onClick={active ? cancel : dismiss} disabled={job.cancelling}>
        {active ? t("Hủy", "Cancel") : t("Ẩn", "Hide")}
      </button>
    </header>
    <div id={detailsId} hidden={minimized} className="space-y-1.5">
      {active && <p className="text-ink-muted">{t("Bạn có thể tiếp tục dùng KaZhen trong lúc chờ.", "You can keep using KaZhen while you wait.")}</p>}
      {(active || complete) && <progress className="pdf-generation-progress block h-2 w-full" value={verified} max={job.count}
        aria-label={t("Số mục đã đối chiếu", "Checked item count")} />}
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        {(active || complete) && <span className="font-semibold tabular-nums">{countLabel}</span>}
        <Link href={href} className="ml-auto inline-flex min-h-9 items-center gap-1 font-bold text-forest hover:underline">
          {complete ? t("Xem kết quả", "View result") : t("Xem chi tiết", "View details")} <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      {active && job.phase !== "reconnecting" && !job.cancelling && <p className="truncate text-ink-muted">
        {job.phase === "running" && !job.stage ? t("Máy chủ đang soạn bài.", "The server is generating the review.")
          : pdfStageMessage(job.stage, t, job.fileNames, job.practice)}
      </p>}
    </div>
    {job.cancelFailed && <p role="alert" className="text-rose-700">{t("Chưa xác nhận được yêu cầu hủy. Hãy thử lại khi có kết nối.", "Cancellation could not be confirmed. Try again when connected.")}</p>}
  </section>;
}
