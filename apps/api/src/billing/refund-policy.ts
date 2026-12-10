import { addMonthsClampedUtc } from "./plan-catalog.js";

/** Financial lineage is immutable; only effective dates, hold and revocation change. */
export interface EntitlementPeriod {
  orderId: string | null;
  start: Date;
  end: Date;
  originalStart: Date;
  originalEnd: Date;
  months: number;
  purchasedAt: Date;
  holdId?: string;
  heldAt?: Date;
  refundedAt?: Date;
}

export function periodForOrder(orderId: string | null, start: Date, end: Date, months: number, purchasedAt: Date): EntitlementPeriod {
  return { orderId, start, end, originalStart: start, originalEnd: end, months, purchasedAt };
}

export function currentPeriod(periods: EntitlementPeriod[], now: Date, credit = false) {
  return periods.find(p => !p.refundedAt && p.start <= now && p.end > now &&
    (!p.holdId || (!credit && p.heldAt! >= p.start)));
}

/** Remove the disputed remaining period; never move consumed time or purchases before their purchase date. */
export function revokePeriod(periods: EntitlementPeriod[], orderId: string, now: Date): EntitlementPeriod[] {
  const result = periods.map(p => ({ ...p }));
  const index = result.findIndex(p => p.orderId === orderId);
  if (index < 0) throw new Error("REFUND_LINEAGE_UNAVAILABLE");
  const target = result[index];
  if (target.refundedAt) return result;
  target.refundedAt = now;
  delete target.holdId;
  delete target.heldAt;
  let end = index ? result.slice(0, index).filter(p => !p.refundedAt).at(-1)?.end : undefined;
  for (const p of result.slice(index + 1)) {
    if (p.refundedAt) continue;
    if (p.start <= now) { end = p.end; continue; }
    const start = new Date(Math.max(+(end ?? now), +now, +p.purchasedAt));
    if (start < p.start) {
      p.start = start;
      p.end = p.months ? addMonthsClampedUtc(start, p.months) : new Date(+start + +p.originalEnd - +p.originalStart);
    }
    end = p.end;
  }
  return result;
}
