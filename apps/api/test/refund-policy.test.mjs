import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { periodForOrder, revokePeriod, currentPeriod } from "../dist/billing/refund-policy.js";
import { CreateRefundDto } from "../dist/billing/refund.dto.js";
import { chatEntitlement } from "../dist/chat/chat-store.js";
const date = s => new Date(s);
const p = (id, start, end, months = 1) => periodForOrder(id, date(start), date(end), months, date("2026-01-01Z"));

test("future renewal refund preserves the prior 8 days, then 6 days after two days", () => {
  const periods = [p("old", "2026-12-01Z", "2026-12-17Z"), p("new", "2026-12-17Z", "2027-01-17Z")];
  for (const now of [date("2026-12-09Z"), date("2026-12-11Z")]) {
    const result = revokePeriod(periods, "new", now);
    assert.equal(+result[0].end, +date("2026-12-17Z"));
    assert.equal(currentPeriod(result, now).orderId, "old");
  }
});
test("middle/first refunds reflow future calendar periods; consumed later periods stay fixed", () => {
  const periods = [p("a", "2028-01-31Z", "2028-02-29Z"), p("b", "2028-02-29Z", "2028-03-29Z"), p("c", "2028-03-29Z", "2029-03-29Z", 12)];
  const middle = revokePeriod(periods, "b", date("2028-02-01Z"));
  assert.equal(middle[2].start.toISOString().slice(0,10), "2028-02-29");
  assert.equal(middle[2].end.toISOString().slice(0,10), "2029-02-28");
  const first = revokePeriod(periods, "a", date("2028-02-10Z"));
  assert.equal(first[1].start.toISOString().slice(0,10), "2028-02-10");
  const elapsed = revokePeriod(periods, "a", date("2028-03-10Z"));
  assert.equal(+elapsed[1].end, +periods[1].end);
  assert.deepEqual(revokePeriod(first, "a", date("2028-02-11Z")), first);
  assert.equal(periods[0].refundedAt, undefined);
});
test("hold blocks only disputed paid access, survives month rollover, preserves independent trial and bonus", () => {
  const a = p("a", "2026-12-01Z", "2026-12-17Z");
  const b = { ...p("b", "2026-12-17Z", "2027-02-17Z"), holdId: "refund", heldAt: date("2026-12-09Z") };
  const account = { _id: "u", plan: "student_plus", planUntil: b.end, paidPeriod: "2026-12", paidUsed: 37,
    bonusCredits: 4, trial: 5, trialUsed: 2, paidWindows: [a,b] };
  assert.equal(chatEntitlement(account, date("2026-12-10Z")).paid, true);
  for (const now of [date("2026-12-20Z"), date("2027-01-02Z")]) {
    assert.equal(chatEntitlement(account, now).paid, false);
    assert.equal(chatEntitlement(account, now).remaining, 7);
    assert.equal(currentPeriod([a,b], now), undefined);
  }
  const activeHeld = { ...a, holdId: "another", heldAt: date("2026-12-09Z") };
  assert.equal(currentPeriod([activeHeld,b], date("2026-12-10Z")).orderId, "a");
  assert.equal(currentPeriod([activeHeld,b], date("2026-12-10Z"), true), undefined);
  assert.equal(account.paidUsed, 37);
});
test("strict request DTO rejects forged amounts, missing consent and unknown reason", async () => {
  const valid = { operationKey: "refund_1", consent: true, reason: "TECHNICAL" };
  assert.deepEqual(await validate(plainToInstance(CreateRefundDto, valid), { whitelist: true, forbidNonWhitelisted: true }), []);
  for (const bad of [{ ...valid, amountVnd: 1 }, { ...valid, consent: false }, { ...valid, reason: "invalid" }]) {
    assert.ok((await validate(plainToInstance(CreateRefundDto, bad), { whitelist: true, forbidNonWhitelisted: true })).length);
  }
});
