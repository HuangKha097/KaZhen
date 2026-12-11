"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { requestApiData } from "../api-response";
import { useUi } from "../ui-provider";
import type { PdfCreditEntitlement } from "../_pdf-review/pdf-review-api";
import type { Entitlement } from "./chat-api";
import { formatCredit, RemainingEnergy } from "./remaining-energy";

export { formatCredit } from "./remaining-energy";

export function CreditBalances() {
  const { t, entitlement, creditError, pdfCredits, refreshCredits } = useUi();
  const [showHistory, setShowHistory] = useState(false);
  const pdf = pdfCredits?.enabled && pdfCredits.configured ? pdfCredits : null;
  return <section aria-labelledby="profile-ai-allowances" className="surface space-y-4 p-4 sm:p-6">
    <h2 id="profile-ai-allowances" className="text-lg font-extrabold text-ink">{t("Hạn mức AI", "AI allowances")}</h2>
    {!entitlement?.credits ? <p role="status" className="min-h-6 text-sm text-ink-muted">{creditError ? <button type="button" className="underline" onClick={refreshCredits}>{t("Tải lại hạn mức", "Retry loading allowances")}</button> : t("Đang tải hạn mức…", "Loading allowances…")}</p> : <div className="divide-y divide-line">
      <div className={pdf ? "pb-4" : undefined}><TutorEnergy entitlement={entitlement} /></div>
      {pdf && <div className="space-y-2 pt-4">
        <LessonEnergy balance={pdf} />
        <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(value => !value)} className="text-xs font-semibold text-forest underline underline-offset-2">{showHistory ? t("Ẩn lịch sử PDF", "Hide PDF history") : t("Lịch sử credit PDF", "PDF credit history")}</button>
      </div>}
    </div>}
    {pdf && showHistory && <PdfCreditHistory balanceVersion={`${pdf.used}:${pdf.reserved}:${pdf.adjusted}:${pdf.period}`} />}
  </section>;
}

function balanceDate(value: string, locale: string) {
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
}

export function LessonEnergy({ balance, compact }: { balance: PdfCreditEntitlement; compact?: boolean }) {
  const { t, locale } = useUi();
  if (!balance.enabled || !balance.configured) return null;
  const reset = balance.resetsAt && balanceDate(balance.resetsAt, locale);
  const expires = balance.expiresAt && balanceDate(balance.expiresAt, locale);
  return <RemainingEnergy label={t("Credit soạn bài PDF", "PDF lesson credits")} unit="credit" t={t} locale={locale} compact={compact}
    total={balance.total} remaining={balance.remaining} available={balance.available} frozen={balance.frozenAmount} reserved={balance.reserved}
    note={reset ? t(`Làm mới ${reset}`, `Resets ${reset}`) : expires ? t(`Hết hạn ${expires}`, `Expires ${expires}`) : undefined} />;
}

export function TutorEnergy({ entitlement, compact }: { entitlement: Entitlement; compact?: boolean }) {
  const { t, locale } = useUi();
  const { credits } = entitlement;
  const reset = credits.resetsAt && balanceDate(credits.resetsAt, locale);
  const expires = entitlement.plan.expiresAt && balanceDate(entitlement.plan.expiresAt, locale);
  return <RemainingEnergy label={t("Lượt AI Tutor", "AI Tutor turns")} unit="turn" t={t} locale={locale} compact={compact}
    {...credits} total={credits.total ?? credits.granted + credits.bonus} remaining={credits.remaining ?? entitlement.remaining}
    note={reset ? t(`Làm mới ${reset}`, `Resets ${reset}`) : expires ? t(`Hết hạn ${expires}`, `Expires ${expires}`)
      : entitlement.trialGranted ? t("Lượt trải nghiệm cấp một lần", "One-time trial turns") : t("Xác minh email để nhận lượt trải nghiệm", "Verify email to receive trial turns")} />;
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
