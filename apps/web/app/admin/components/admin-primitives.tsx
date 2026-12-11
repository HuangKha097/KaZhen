"use client";

import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { compactTrunc, intFmt, niceTicks, sharePct } from "../admin-metrics";

/** Single dark tooltip for the entire Admin Console via [data-tip] (hover + keyboard focus). */
export function AdminTooltipHost() {
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = tipRef.current;
    if (!el) return;

    const show = (target: HTMLElement) => {
      const text = target.dataset.tip;
      if (!text) return;
      el.textContent = text;
      el.dataset.visible = "true";
      const rect = target.getBoundingClientRect();
      const tipW = el.offsetWidth;
      const tipH = el.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - tipW - 8, rect.left + rect.width / 2 - tipW / 2));
      const top = rect.top - tipH - 8 < 8 ? rect.bottom + 8 : rect.top - tipH - 8;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    const hide = () => {
      el.dataset.visible = "false";
    };

    const onOver = (e: Event) => {
      const host = (e.target as Element | null)?.closest?.<HTMLElement>("[data-tip]");
      if (host) show(host);
      else hide();
    };
    const onOut = (e: Event) => {
      const related = (e as MouseEvent).relatedTarget as Element | null;
      if (!related?.closest?.("[data-tip]")) hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onOver);
    document.addEventListener("focusout", hide);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onOver);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return <div ref={tipRef} role="tooltip" className="adm-tooltip" data-visible="false" />;
}

export type StatusTone = "ok" | "warn" | "down" | "muted" | "accent";

export function AdminLoadError({ locale, onRetry }: { locale: "vi" | "en"; onRetry: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4" style={{ color: "var(--adm-down)" }}>
    <span>{locale === "vi" ? "Không tải được dữ liệu. Thử lại để tiếp tục." : "Could not load data. Retry to continue."}</span>
    <button type="button" className="adm-btn-ghost" onClick={onRetry}>{locale === "vi" ? "Thử lại" : "Retry"}</button>
  </div>;
}

export function AdminIdentityCell({ name, id, locale, onOpen }: {
  name?: string | null; id: string; locale: "vi" | "en"; onOpen?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const label = name?.trim() || (locale === "vi" ? "Chưa cập nhật tên" : "Name unavailable");
  return <div className="min-w-0 max-w-sm">
    {onOpen ? <button type="button" className="max-w-full text-left font-medium hover:underline" onClick={event => { event.stopPropagation(); onOpen(); }}>{label}</button>
      : <div className="break-words font-medium">{label}</div>}
    <div className="flex min-w-0 items-center gap-2 text-[12px]" style={{ color: "var(--adm-muted)" }}>
      <span className="truncate font-mono" title={id}>{id || (locale === "vi" ? "Chưa có mã tài khoản" : "Account ID unavailable")}</span>
      {id && <button type="button" className="shrink-0 text-[11px] hover:underline" aria-label={locale === "vi" ? `Sao chép mã ${id}` : `Copy ID ${id}`}
        onClick={async event => { event.stopPropagation(); try { await navigator.clipboard.writeText(id); setCopied(true); setCopyFailed(false); } catch { setCopied(false); setCopyFailed(true); } }}>
        {copied ? (locale === "vi" ? "Đã chép" : "Copied") : copyFailed ? (locale === "vi" ? "Thử lại" : "Retry") : (locale === "vi" ? "Sao chép" : "Copy")}
      </button>}
    </div>
  </div>;
}

/** Status chip with distinct geometric icon + tone so colour never carries meaning alone. */
export function StatusChip({ tone, label, tip }: { tone: StatusTone; label: string; tip?: string }) {
  const icon =
    tone === "ok" ? (
      <CheckCircle2 size={13} strokeWidth={1.6} aria-hidden="true" />
    ) : tone === "warn" ? (
      <AlertTriangle size={13} strokeWidth={1.6} aria-hidden="true" />
    ) : tone === "down" ? (
      <XCircle size={13} strokeWidth={1.6} aria-hidden="true" />
    ) : tone === "accent" ? (
      <Clock size={13} strokeWidth={1.6} aria-hidden="true" />
    ) : (
      <Circle size={12} strokeWidth={1.5} aria-hidden="true" />
    );

  const colorVar =
    tone === "ok"
      ? "var(--adm-up)"
      : tone === "warn"
        ? "var(--adm-warn)"
        : tone === "down"
          ? "var(--adm-down)"
          : tone === "accent"
            ? "var(--adm-accent)"
            : "var(--adm-muted)";

  return (
    <span
      data-tip={tip}
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap"
      style={{
        color: tone === "muted" ? "var(--adm-ink-2)" : colorVar,
        background: `color-mix(in srgb, ${colorVar} 12%, transparent)`,
      }}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}

export interface KpiTileItem {
  id: string;
  label: string;
  value: number | string | null;
  exactTip: string;
  baseline?: string;
  baselineDot?: "ok" | "warn" | "down";
  tone?: "default" | "warn" | "down" | "ok";
  icon: ReactNode;
  trailing?: ReactNode;
}

/** KPI tiles: separate cards with gap when reporting; hairline-divided card when selectable (components.md). */
export function KpiStrip({
  items,
  selectedId,
  onSelect,
  loading,
}: {
  items: KpiTileItem[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  loading?: boolean;
}) {
  const gridCols =
    items.length >= 5
      ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
      : items.length === 4
        ? "grid-cols-2 lg:grid-cols-4"
        : "grid-cols-1 sm:grid-cols-3";

  const renderTileBody = (item: KpiTileItem) => {
    const formatted =
      typeof item.value === "number" ? compactTrunc(item.value) : (item.value ?? "—");
    const valColor =
      item.tone === "down"
        ? "var(--adm-down)"
        : item.tone === "warn"
          ? "var(--adm-warn)"
          : item.tone === "ok"
            ? "var(--adm-up)"
            : "var(--adm-ink)";
    const iconColor =
      item.tone === "down"
        ? "var(--adm-down)"
        : item.tone === "warn"
          ? "var(--adm-warn)"
          : item.tone === "ok"
            ? "var(--adm-up)"
            : "var(--adm-accent)";
    const dotColor =
      item.baselineDot === "ok"
        ? "var(--adm-live)"
        : item.baselineDot === "warn"
          ? "var(--adm-warn)"
          : item.baselineDot === "down"
            ? "var(--adm-down)"
            : undefined;

    return (
      <>
        <div className="flex items-center gap-2 text-[13px]" style={{ color: "var(--adm-ink-2)" }}>
          <span
            className="grid size-7 shrink-0 place-items-center rounded-lg"
            style={{
              background: `color-mix(in srgb, ${iconColor} 11%, var(--adm-card))`,
              color: iconColor,
            }}
            aria-hidden="true"
          >
            {item.icon}
          </span>
          <span className="truncate font-medium">{item.label}</span>
        </div>

        <div className="mt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            {loading ? (
              <div className="adm-skeleton h-8 w-16" />
            ) : (
              <div
                className="adm-tnum text-[28px] font-bold leading-[1.1] tracking-[-0.03em]"
                style={{ color: valColor }}
              >
                {formatted}
              </div>
            )}
            {item.baseline && (
              <div
                className="adm-tnum mt-1.5 flex items-center gap-1.5 truncate text-[12px]"
                style={{ color: "var(--adm-muted)" }}
              >
                {dotColor && (
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: dotColor }}
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{item.baseline}</span>
              </div>
            )}
          </div>
          {!loading && item.trailing && <div className="shrink-0">{item.trailing}</div>}
        </div>
      </>
    );
  };

  if (onSelect) {
    return (
      <div className={`adm-card grid overflow-hidden ${gridCols}`}>
        {items.map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={selectedId === item.id}
            data-tip={item.exactTip}
            onClick={() => onSelect(item.id)}
            className="adm-kpi-tile"
          >
            <div className="adm-kpi-inner">{renderTileBody(item)}</div>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={`grid gap-3.5 ${gridCols}`}>
      {items.map(item => (
        <div key={item.id} data-tip={item.exactTip} tabIndex={0} className="adm-kpi-card">
          {renderTileBody(item)}
        </div>
      ))}
    </div>
  );
}

export interface SharePart {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** Segmented share bar with legend & tooltips (components.md). */
export function SegmentedShareBar({ parts, total, unit }: { parts: SharePart[]; total: number; unit?: string }) {
  const nonZero = parts.filter(p => p.value > 0);
  return (
    <div className="space-y-4">
      <div
        className="flex h-3 gap-1.5 overflow-hidden rounded-full"
        style={{ background: nonZero.length === 0 ? "var(--adm-soft)" : "transparent" }}
        role="img"
        aria-label={parts.map(p => `${p.label} ${intFmt(p.value)}`).join(", ")}
      >
        {nonZero.map(p => (
          <span
            key={p.key}
            tabIndex={0}
            data-tip={`${p.label}: ${intFmt(p.value)}${unit ? ` ${unit}` : ""} · ${sharePct(p.value, total)}`}
            className="h-full min-w-[8px] rounded-full transition-opacity duration-150 hover:opacity-85"
            style={{ flex: p.value, background: p.color }}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-[12.5px]">
        {parts.map(p => (
          <div key={p.key} className="inline-flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            <span style={{ color: "var(--adm-ink-2)" }}>{p.label}</span>
            <span className="adm-tnum font-semibold" style={{ color: "var(--adm-ink)" }}>
              {intFmt(p.value)}
            </span>
            <span className="adm-tnum" style={{ color: "var(--adm-muted)" }}>
              {sharePct(p.value, total)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Compact SVG donut ring + aligned legend for secondary category breakdowns. */
export function DonutBreakdown({
  parts,
  total,
  centerLabel,
}: {
  parts: SharePart[];
  total: number;
  centerLabel: string;
}) {
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const nonZero = parts.filter(p => p.value > 0);
  const sum = nonZero.reduce((acc, p) => acc + p.value, 0);
  const gap = nonZero.length > 1 ? 1.5 : 0;
  let offset = 0;

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="relative mx-auto size-[116px] shrink-0 sm:mx-0">
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={`${centerLabel}: ${intFmt(total)}`}>
          <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--adm-soft)" strokeWidth="15" />
          {sum > 0 &&
            nonZero.map(p => {
              const len = (p.value / sum) * circ;
              const dashOffset = -offset;
              offset += len;
              return (
                <circle
                  key={p.key}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="15"
                  strokeDasharray={`${Math.max(nonZero.length === 1 ? circ : 2, len - gap)} ${circ}`}
                  strokeDashoffset={dashOffset}
                  tabIndex={0}
                  data-tip={`${p.label}: ${intFmt(p.value)} · ${sharePct(p.value, total)}`}
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
          <span className="adm-tnum text-[22px] font-bold tracking-[-0.02em]">{compactTrunc(total)}</span>
          <span className="text-[11px]" style={{ color: "var(--adm-muted)" }}>
            {centerLabel}
          </span>
        </div>
      </div>

      <ul className="min-w-0 flex-1 space-y-2.5 text-[13px]">
        {parts.map(p => (
          <li key={p.key} className="flex items-center justify-between gap-3">
            <span className="inline-flex min-w-0 items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
              <span className="truncate" style={{ color: "var(--adm-ink-2)" }}>
                {p.label}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-3 adm-tnum">
              <span className="font-semibold" style={{ color: "var(--adm-ink)" }}>
                {intFmt(p.value)}
              </span>
              <span className="w-10 text-right text-[12px]" style={{ color: "var(--adm-muted)" }}>
                {sharePct(p.value, total)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ranked list row with a slim 3 px share bar along its bottom edge (components.md). */
export function RankedBarRow({
  label,
  value,
  max,
  total,
  tone = "accent",
  onClick,
  tip,
}: {
  label: string;
  value: number;
  max: number;
  total: number;
  tone?: "accent" | "warn" | "down";
  onClick?: () => void;
  tip?: string;
}) {
  const pct = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  const barColor =
    tone === "down" ? "var(--adm-down)" : tone === "warn" ? "var(--adm-warn)" : "var(--adm-accent)";

  const content = (
    <>
      <span
        aria-hidden="true"
        className="absolute inset-x-3 bottom-1 h-[3px] overflow-hidden rounded-full"
        style={{ background: "var(--adm-line)" }}
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
          style={{ width: `${pct}%`, background: barColor }}
        />
      </span>
      <span className="relative min-w-0 flex-1 truncate font-medium" style={{ color: "var(--adm-ink)" }}>
        {label}
      </span>
      <span className="adm-tnum relative font-medium" style={{ color: "var(--adm-ink)" }}>
        {intFmt(value)}
      </span>
      <span className="adm-tnum relative w-11 text-right text-[12px]" style={{ color: "var(--adm-muted)" }}>
        {sharePct(value, total)}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        data-tip={tip}
        onClick={onClick}
        className="group relative flex h-11 w-full items-center gap-3 rounded-[10px] px-3 pb-1.5 text-left text-[13px] transition-colors hover:bg-[var(--adm-soft)]"
      >
        {content}
      </button>
    );
  }
  return (
    <div
      data-tip={tip}
      className="group relative flex h-11 w-full items-center gap-3 rounded-[10px] px-3 pb-1.5 text-[13px]"
    >
      {content}
    </div>
  );
}

export interface ScrubBarDatum {
  key: string;
  label: string;
  value: number;
  subValue?: string;
  warn?: boolean;
}

/** Interactive bar chart with Scrub-the-Headline interaction (motion.md §1) + round niceTicks. */
export function ScrubBarChart({
  title,
  totalLabel,
  totalFormatted,
  data,
  formatVal = intFmt,
  emptyHint,
}: {
  title: string;
  totalLabel: string;
  totalFormatted: string;
  data: ScrubBarDatum[];
  formatVal?: (v: number) => string;
  emptyHint: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const maxVal = Math.max(0, ...data.map(d => d.value));
  const ticks = niceTicks(maxVal, 3);
  const ceiling = ticks[ticks.length - 1] || 1;
  const active = hovered !== null ? data[hovered] : null;

  return (
    <div className="adm-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div aria-live="polite">
          <p className="text-[12px] font-medium" style={{ color: "var(--adm-muted)" }}>
            {active ? active.label : `${title} · ${totalLabel}`}
          </p>
          <p className="adm-tnum mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.03em]">
            {active ? formatVal(active.value) : totalFormatted}
          </p>
          {active?.subValue && (
            <p className="adm-tnum text-[12px]" style={{ color: "var(--adm-muted)" }}>
              {active.subValue}
            </p>
          )}
        </div>
        <span className="adm-tnum text-[11px]" style={{ color: "var(--adm-muted)" }}>
          {data.length > 0 ? `${data[0].label} – ${data[data.length - 1].label}` : "—"}
        </span>
      </div>

      {data.length === 0 ? (
        <div
          className="mt-4 grid h-36 place-items-center rounded-xl border border-dashed text-[13px]"
          style={{ borderColor: "var(--adm-line-strong)", color: "var(--adm-muted)" }}
        >
          {emptyHint}
        </div>
      ) : (
        <div className="mt-4 flex gap-3 touch-pan-y">
          <div className="flex h-36 flex-col justify-between text-right text-[11px] adm-tnum" style={{ color: "var(--adm-muted)" }}>
            {[...ticks].reverse().map(tick => (
              <span key={tick}>{compactTrunc(tick)}</span>
            ))}
          </div>
          <div className="flex flex-1 flex-col">
            <div
              className="relative flex h-36 items-end gap-1 border-b pb-0.5"
              style={{ borderColor: "var(--adm-line)" }}
              onPointerLeave={() => setHovered(null)}
            >
              {data.map((d, idx) => {
                const hPct = ceiling > 0 ? Math.max(d.value > 0 ? 4 : 0, (d.value / ceiling) * 100) : 0;
                const isSelected = hovered === idx;
                const barHue = d.warn ? "var(--adm-warn)" : "var(--adm-accent)";
                return (
                  <button
                    key={d.key}
                    type="button"
                    aria-label={`${d.label}: ${formatVal(d.value)}${d.subValue ? `, ${d.subValue}` : ""}`}
                    onPointerEnter={() => setHovered(idx)}
                    onFocus={() => setHovered(idx)}
                    onBlur={() => setHovered(null)}
                    onKeyDown={e => {
                      if (e.key === "ArrowRight") setHovered(Math.min(data.length - 1, idx + 1));
                      if (e.key === "ArrowLeft") setHovered(Math.max(0, idx - 1));
                    }}
                    className="group flex h-full flex-1 items-end rounded-t-md px-0.5 focus-visible:outline-none"
                    style={{
                      minHeight: 0,
                      boxShadow: isSelected ? `inset 0 0 0 1px color-mix(in srgb, ${barHue} 40%, transparent)` : undefined,
                    }}
                  >
                    <span
                      className="w-full rounded-t-[4px] transition-all duration-150"
                      style={{
                        height: `${hPct}%`,
                        background: isSelected
                          ? barHue
                          : hovered === null
                            ? `color-mix(in srgb, ${barHue} 42%, transparent)`
                            : `color-mix(in srgb, ${barHue} 18%, transparent)`,
                        borderTop: d.value > 0 ? `3px solid ${barHue}` : undefined,
                      }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] adm-tnum" style={{ color: "var(--adm-muted)" }}>
              <span>{data[0]?.label}</span>
              {data.length > 2 && <span>{data[Math.floor(data.length / 2)]?.label}</span>}
              {data.length > 1 && <span>{data[data.length - 1]?.label}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const DAY_MS = 86_400_000;
const ymdUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const shiftMonth = (first: string, delta: number) => {
  const dt = new Date(`${first}T00:00:00Z`);
  dt.setUTCMonth(dt.getUTCMonth() + delta);
  return ymdUtc(dt.getTime());
};

/** Custom Monday-first 6-row range calendar popover (replaces native date inputs per components.md). */
export function RangeCalendarPopover({
  from,
  to,
  onApply,
  locale,
}: {
  from: string;
  to: string;
  onApply: (from: string, to: string) => void;
  locale: "vi" | "en";
}) {
  const today = ymdUtc(Date.now());
  const minDate = ymdUtc(Date.now() - 365 * DAY_MS);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"presets" | "calendar">("presets");
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [month, setMonth] = useState(() => monthStart(to || from || today));
  const [hover, setHover] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const startMs = Date.parse(`${month}T00:00:00Z`);
  const lead = (new Date(startMs).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => ymdUtc(startMs + (i - lead) * DAY_MS));
  const end = draftTo || (draftFrom && hover > draftFrom ? hover : "");
  const pick = (d: string) => {
    if (!draftFrom || draftTo || d < draftFrom) {
      setDraftFrom(d);
      setDraftTo("");
    } else {
      setDraftTo(d);
    }
  };

  const monthTitle = new Date(startMs).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const weekdays = locale === "vi" ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

  const presets = [
    { days: 7, vi: "7 ngày qua", en: "Last 7 days" },
    { days: 30, vi: "30 ngày qua", en: "Last 30 days" },
    { days: 90, vi: "90 ngày qua", en: "Last 90 days" },
    { days: 365, vi: "365 ngày (tối đa)", en: "Last 365 days" },
  ];

  const triggerLabel = from && to ? `${from} → ${to}` : locale === "vi" ? "Khoảng thời gian" : "Date range";
  const spanDays =
    draftFrom && draftTo ? Math.max(1, Math.round((Date.parse(draftTo) - Date.parse(draftFrom)) / DAY_MS) + 1) : 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        className="adm-pill"
        aria-expanded={open}
        onClick={() => {
          setDraftFrom(from);
          setDraftTo(to);
          setMode("presets");
          setOpen(v => !v);
        }}
      >
        <Calendar size={14} strokeWidth={1.4} aria-hidden="true" />
        <span className="adm-tnum">{triggerLabel}</span>
      </button>

      {open && (
        <div
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-[292px] rounded-2xl border p-3"
          style={{
            background: "var(--adm-card)",
            borderColor: "var(--adm-line)",
            boxShadow: "var(--adm-shadow-pop)",
          }}
        >
          {mode === "presets" ? (
            <div className="space-y-1">
              {presets.map(p => {
                const pFrom = ymdUtc(Date.now() - (p.days - 1) * DAY_MS);
                const active = from === pFrom && to === today;
                return (
                  <button
                    key={p.days}
                    type="button"
                    onClick={() => {
                      onApply(pFrom, today);
                      setOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-[var(--adm-soft)]"
                    style={{
                      color: active ? "var(--adm-accent)" : "var(--adm-ink)",
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    <span>{locale === "vi" ? p.vi : p.en}</span>
                    {active && <span aria-hidden="true">✓</span>}
                  </button>
                );
              })}
              <div className="my-1 border-t" style={{ borderColor: "var(--adm-line)" }} />
              <button
                type="button"
                onClick={() => setMode("calendar")}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium hover:bg-[var(--adm-soft)]"
                style={{ color: "var(--adm-accent)" }}
              >
                <span>{locale === "vi" ? "Tùy chọn trên lịch…" : "Custom range…"}</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
              {(from || to) && (
                <button
                  type="button"
                  onClick={() => {
                    onApply("", "");
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--adm-soft)]"
                  style={{ color: "var(--adm-muted)" }}
                >
                  <span>{locale === "vi" ? "Xóa lọc thời gian" : "Clear range"}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="select-none" onPointerLeave={() => setHover("")}>
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  className="text-[12px] font-medium hover:underline"
                  style={{ color: "var(--adm-accent)", minHeight: 28 }}
                  onClick={() => setMode("presets")}
                >
                  ‹ {locale === "vi" ? "Mốc sẵn" : "Ranges"}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous month"
                    disabled={month <= monthStart(minDate)}
                    onClick={() => setMonth(m => shiftMonth(m, -1))}
                    className="grid size-7 place-items-center rounded-full hover:bg-[var(--adm-soft)] disabled:opacity-30"
                    style={{ minHeight: 28 }}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    disabled={month >= monthStart(today)}
                    onClick={() => setMonth(m => shiftMonth(m, 1))}
                    className="grid size-7 place-items-center rounded-full hover:bg-[var(--adm-soft)] disabled:opacity-30"
                    style={{ minHeight: 28 }}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
              <div className="mb-2 text-center text-[13px] font-medium capitalize" aria-live="polite">
                {monthTitle}
              </div>
              <div className="grid grid-cols-7 text-center text-[11px] font-medium" style={{ color: "var(--adm-muted)" }}>
                {weekdays.map(w => (
                  <div key={w} className="pb-1">
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5" role="grid" aria-label={monthTitle}>
                {days.map((d, i) => {
                  const out = d.slice(0, 7) !== month.slice(0, 7);
                  const off = d > today || d < minDate;
                  const isStart = d === draftFrom;
                  const isEnd = !!end && d === end;
                  const inside = !!draftFrom && !!end && d > draftFrom && d < end;
                  return (
                    <div key={d} className="relative flex h-8 items-center justify-center">
                      {(inside || (isEnd && !isStart)) && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-0 left-0 right-1/2 ${i % 7 === 0 ? "rounded-l-full" : ""}`}
                          style={{ background: "color-mix(in srgb, var(--adm-accent) 12%, transparent)" }}
                        />
                      )}
                      {(inside || (isStart && !!end && end !== draftFrom)) && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-0 left-1/2 right-0 ${i % 7 === 6 ? "rounded-r-full" : ""}`}
                          style={{ background: "color-mix(in srgb, var(--adm-accent) 12%, transparent)" }}
                        />
                      )}
                      <button
                        type="button"
                        disabled={off}
                        aria-pressed={isStart || isEnd}
                        onClick={() => pick(d)}
                        onPointerEnter={() => setHover(d)}
                        className="adm-tnum relative grid size-8 place-items-center rounded-full text-[12px] disabled:opacity-25"
                        style={{
                          minHeight: 32,
                          background: isStart || isEnd ? "var(--adm-accent)" : undefined,
                          color:
                            isStart || isEnd
                              ? "var(--adm-on-accent)"
                              : out
                                ? "var(--adm-muted)"
                                : "var(--adm-ink)",
                          fontWeight: isStart || isEnd ? 600 : 400,
                        }}
                      >
                        {Number(d.slice(8))}
                        {d === today && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-1 size-1 rounded-full"
                            style={{ background: isStart || isEnd ? "var(--adm-on-accent)" : "var(--adm-accent)" }}
                          />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div
                className="mt-3 flex items-center justify-between border-t pt-2.5 text-[12px]"
                style={{ borderColor: "var(--adm-line)" }}
              >
                <span className="adm-tnum" style={{ color: "var(--adm-muted)" }}>
                  {draftFrom && draftTo
                    ? `${draftFrom} – ${draftTo} · ${spanDays}d`
                    : draftFrom
                      ? `${draftFrom} → …`
                      : locale === "vi"
                        ? "Chọn 2 ngày"
                        : "Pick start & end"}
                </span>
                <button
                  type="button"
                  className="adm-btn-primary"
                  style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                  disabled={!draftFrom || !draftTo}
                  onClick={() => {
                    onApply(draftFrom, draftTo);
                    setOpen(false);
                  }}
                >
                  {locale === "vi" ? "Áp dụng" : "Apply"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Slide-over side panel for List & Detail views (motion.md §6). */
export function SlideOverDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const descriptionId = useId();
  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <Dialog.Overlay className="adm-drawer-backdrop" />
      <Dialog.Content className="adm-drawer-panel" aria-describedby={subtitle ? descriptionId : undefined}>
        <header
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--adm-line)" }}
        >
          <div className="min-w-0">
            <Dialog.Title className="break-words text-[16px] font-semibold">{title || "Chi tiết"}</Dialog.Title>
            {subtitle && (
              <Dialog.Description id={descriptionId} className="adm-tnum break-all text-[12px]" style={{ color: "var(--adm-muted)" }}>
                {subtitle}
              </Dialog.Description>
            )}
          </div>
          <Dialog.Close asChild><button type="button" className="adm-btn-ghost" aria-label="Close">
            <X size={16} strokeWidth={1.5} />
          </button></Dialog.Close>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

export function PaginationBar({
  busy = false,
  page,
  totalPages,
  total,
  onPage,
  locale,
}: {
  busy?: boolean;
  page: number;
  totalPages: number;
  total: number;
  onPage: (next: number) => void;
  locale: "vi" | "en";
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[12px]"
      style={{ borderColor: "var(--adm-line)", color: "var(--adm-muted)" }}
    >
      <span className="adm-tnum">
        {intFmt(total)} {locale === "vi" ? "bản ghi" : "items"} ·{" "}
        {locale === "vi" ? `Trang ${page}/${Math.max(1, totalPages)}` : `Page ${page}/${Math.max(1, totalPages)}`}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="adm-btn-ghost"
          style={{ height: 30, padding: "0 10px", fontSize: 12 }}
            disabled={busy || page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft size={14} /> {locale === "vi" ? "Trước" : "Prev"}
        </button>
        <button
          type="button"
          className="adm-btn-ghost"
          style={{ height: 30, padding: "0 10px", fontSize: 12 }}
            disabled={busy || page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          {locale === "vi" ? "Tiếp" : "Next"} <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export function SkeletonRows({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y" style={{ borderColor: "var(--adm-line)" }}>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3">
          {Array.from({ length: cols }).map((__, c) => (
            <div key={c} className="adm-skeleton h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}
