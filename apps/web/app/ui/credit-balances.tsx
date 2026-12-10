"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { requestApiData } from "../api-response";
import { useUi } from "../ui-provider";

export function formatCredit(amount: number, locale: string, milli = false) {
  return Number.isFinite(amount) ? (milli ? amount / 1000 : amount).toLocaleString(locale, { maximumFractionDigits: 3 }) : "—";
}

export function CreditBalances({ history = false }: { history?: boolean }) {
  const { t, entitlement, creditError, pdfCredits, locale, refreshCredits } = useUi();
  const [showHistory, setShowHistory] = useState(false);
  const tutor = entitlement?.credits;
  const pdf = pdfCredits?.enabled ? pdfCredits : null;
  const date = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
  return <section aria-label={t("Hạn mức AI", "AI allowances")} className="my-4 space-y-3 rounded-xl border border-line bg-surface p-4 text-sm">
    <h2 className="font-bold text-forest">{t("Hạn mức AI", "AI allowances")}</h2>
    {!tutor ? <p role="status" className="min-h-6 text-ink-muted">{creditError ? <button type="button" className="underline" onClick={refreshCredits}>{t("Tải lại hạn mức", "Retry loading allowances")}</button> : t("Đang tải hạn mức…", "Loading allowances…")}</p> : <div className={pdf ? "grid gap-4 sm:grid-cols-2" : undefined}>
      <BalanceRow title={t("Lượt AI Tutor", "AI Tutor turns")} {...tutor} note={tutor.resetsAt
        ? t(`Làm mới ${date(tutor.resetsAt)}`, `Resets ${date(tutor.resetsAt)}`)
        : entitlement?.paid ? t("Chu kỳ kết thúc khi gói hết hạn", "Cycle ends when the plan expires") : t("Lượt trải nghiệm cấp một lần", "One-time trial turns")} />
      {pdf && <div className="space-y-2">
        {pdf.configured ? <BalanceRow title={t("Credit soạn bài PDF", "PDF generation credits")} {...pdf} frozen={pdf.frozenAmount} milli note={pdf.resetsAt
          ? t(`Làm mới ${date(pdf.resetsAt)}`, `Resets ${date(pdf.resetsAt)}`) : t("Hạn mức Pro kết thúc khi gói hết hạn", "Pro allowance ends when the plan expires")} />
          : <p className="text-ink-muted">{t("Hạn mức Credit soạn bài PDF chưa được cấu hình.", "The PDF generation allowance is not configured.")}</p>}
        {history && <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(value => !value)} className="font-semibold text-forest underline underline-offset-2">{showHistory ? t("Ẩn lịch sử PDF", "Hide PDF history") : t("Lịch sử Credit PDF", "PDF credit history")}</button>}
      </div>}
    </div>}
    {pdf && history && showHistory && <PdfCreditHistory balanceVersion={`${pdf.used}:${pdf.reserved}:${pdf.adjusted}:${pdf.period}`} />}
  </section>;
}

function BalanceRow({ title, granted, used, available, reserved, frozen, bonus, adjusted, milli = false, note }: {
  title: string; granted: number; used: number; available: number; reserved: number; frozen: number; bonus?: number; adjusted?: number; milli?: boolean; note: string;
}) {
  const { t, locale } = useUi();
  const amount = (value: number) => formatCredit(value, locale, milli);
  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"><h3 className="font-semibold">{title}</h3><span className="font-extrabold tabular-nums text-forest">{t(`${amount(available)} khả dụng`, `${amount(available)} available`)}</span></div>
    {granted > 0 && <progress className="block h-1.5 w-full accent-forest" value={Math.min(used, granted)} max={granted} aria-label={t(`Đã dùng ${amount(used)} ${title}`, `Used ${amount(used)} ${title}`)} />}
    <p className="text-ink-muted">{t(`Đã dùng ${amount(used)} · Được cấp ${amount(granted)}`, `${amount(used)} used · ${amount(granted)} granted`)}</p>
    <p className="text-ink-muted">{[reserved > 0 && t(`${amount(reserved)} tạm giữ`, `${amount(reserved)} reserved`), frozen > 0 && t(`${amount(frozen)} đóng băng`, `${amount(frozen)} frozen`),
      !!bonus && t(`${amount(bonus)} lượt bổ sung`, `${amount(bonus)} bonus turns`), !!adjusted && t(`${amount(adjusted)} điều chỉnh`, `${amount(adjusted)} adjusted`), note].filter(Boolean).join(" · ")}</p>
  </div>;
}

type CreditTransaction = { kind: "GRANT" | "RESERVE" | "COMMIT" | "RELEASE" | "ADJUST"; amount: number; balance: number; at: string };

function PdfCreditHistory({ balanceVersion }: { balanceVersion: string }) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState<{ items: CreditTransaction[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const limit = 10;
  useEffect(() => {
    const controller = new AbortController();
    setRows(undefined);
    setFailed(false);
    void requestApiData<{ items: CreditTransaction[]; total: number }>(getToken, `/pdf-review/credit-history?page=${page}&limit=${limit}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    }).then(value => { if (!controller.signal.aborted) setRows(value); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [balanceVersion, getToken, page, retry, userId]);
  const labels = { GRANT: t("Cấp theo gói", "Plan grant"), RESERVE: t("Tạm giữ", "Reservation"), COMMIT: t("Đã dùng", "Usage"), RELEASE: t("Giải phóng", "Release"), ADJUST: t("Điều chỉnh", "Adjustment") };
  if (failed) return <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>{t("Tải lại lịch sử Credit PDF", "Retry loading PDF credit history")}</button>;
  if (!rows?.items.length) return <p role="status" className="text-ink-muted">{rows ? t("Chưa có giao dịch Credit PDF.", "No PDF credit transactions yet.") : t("Đang tải lịch sử…", "Loading history…")}</p>;
  return <div className="space-y-2 border-t border-line pt-2">
    <ul className="divide-y divide-line" aria-label={t("Lịch sử Credit PDF", "PDF credit history")}>{rows.items.map((item, index) => <li key={`${item.at}:${item.kind}:${index}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 tabular-nums">
      <span>{labels[item.kind]} · {formatCredit(item.amount, locale, true)}</span><time dateTime={item.at} className="text-ink-muted">{new Date(item.at).toLocaleDateString(locale, { timeZone: "Asia/Ho_Chi_Minh" })}</time>
    </li>)}</ul>
    {rows.total > limit && <nav aria-label={t("Trang lịch sử Credit PDF", "PDF credit history pages")} className="flex items-center gap-3"><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="secondary">{t("Trước", "Previous")}</button><span>{page}</span><button type="button" disabled={page * limit >= rows.total} onClick={() => setPage(value => value + 1)} className="secondary">{t("Sau", "Next")}</button></nav>}
  </div>;
}
