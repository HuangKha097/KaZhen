type Translate = (vi: string, en: string) => string;

export function formatCredit(amount: number, locale: string, milli = false) {
  return Number.isFinite(amount) ? (milli ? amount / 1000 : amount).toLocaleString(locale, { maximumFractionDigits: 3 }) : "—";
}

export function RemainingEnergy({ label, total, remaining, available, reserved, frozen, unit, note, locale, t }: {
  label: string; total: number; remaining: number; available: number; reserved: number; frozen: number;
  unit: "credit" | "turn"; note?: string; locale: string; t: Translate;
}) {
  const limit = Number.isFinite(total) ? Math.max(0, total) : 0;
  const balance = Number.isFinite(remaining) ? Math.max(0, Math.min(remaining, limit)) : 0;
  const percentage = limit === 0 ? 0 : balance / limit * 100;
  const amount = (value: number) => formatCredit(Math.max(0, value), locale, unit === "credit");
  const unitLabel = unit === "credit" ? t("credit", "credits") : t("lượt", "turns");
  const summary = `${amount(balance)}/${amount(limit)} ${unitLabel}`;
  const color = percentage > 25 ? "bg-apricot" : percentage > 10 ? "bg-amber-500" : "bg-red-600";
  const details = [
    percentage === 0 && limit > 0 && t("Đã hết hạn mức", "Allowance exhausted"),
    percentage > 0 && percentage <= 25 && t("Sắp hết hạn mức", "Allowance running low"),
    reserved > 0 && t(`${amount(reserved)} tạm giữ`, `${amount(reserved)} reserved`),
    frozen > 0 && t(`${amount(frozen)} tạm khóa`, `${amount(frozen)} frozen`),
    (reserved > 0 || frozen > 0) && t(`${amount(available)} khả dụng`, `${amount(available)} available`),
    note,
  ].filter(Boolean).join(" · ");
  return <div className="min-w-0 space-y-1.5 text-xs">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <span className="font-semibold text-ink">{label}</span>
      <span className="ml-auto whitespace-nowrap font-bold tabular-nums text-ink">{summary}</span>
    </div>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(percentage * 10) / 10} aria-valuetext={summary}
      className="h-2 w-full overflow-hidden rounded-full bg-line">
      <div className={`h-full rounded-full transition-[width] duration-250 ease-out motion-reduce:transition-none ${color}`}
        style={{ width: `${percentage}%` }} />
    </div>
    {details && <p className="leading-relaxed text-ink-muted">{details}</p>}
  </div>;
}
