import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Module, UnauthorizedException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthGuard } from "../dist/auth/auth.guard.js";
import { UsersRepository } from "../dist/users/users.repository.js";
import { BillingController } from "../dist/billing/billing.controller.js";
import { BillingService } from "../dist/billing/billing.service.js";
import {
  PLAN_CATALOG,
  WELCOME_OFFER_PROMOTION_ID,
  addMonthsClampedUtc,
  calculatePlanQuote,
  calculateSubscriptionWindow,
  classroomLimitsForPlan,
} from "../dist/billing/plan-catalog.js";
import {
  computePhoneHashCandidates,
  hashPhoneE164,
  maskPhoneE164,
  normalizePhoneToE164,
  validateFullName,
} from "../dist/billing/verification.utils.js";
import { chatEntitlement } from "../dist/chat/chat-store.js";
import { configureHttpContract } from "../dist/contract/http-contract.js";

test("Pricing catalog and quote rules match exact VND integer table", () => {
  const cases = [
    ["student_plus", "MONTHLY", false, 89_000],
    ["teacher_pro", "MONTHLY", false, 199_000],
    ["student_plus", "MONTHLY", true, 13_350],
    ["teacher_pro", "MONTHLY", true, 129_350],
    ["student_plus", "YEARLY", false, 890_000],
    ["teacher_pro", "YEARLY", false, 1_990_000],
    ["student_plus", "YEARLY", true, 801_000],
    ["teacher_pro", "YEARLY", true, 1_791_000],
  ];

  for (const [planId, billingInterval, welcomeOfferEligible, expected] of cases) {
    const quote = calculatePlanQuote({ planId, billingInterval, welcomeOfferEligible });
    assert.equal(quote.finalPriceVnd, expected, `${planId} ${billingInterval} welcome=${welcomeOfferEligible}`);
    assert.equal(Number.isInteger(quote.finalPriceVnd), true);
    assert.equal(quote.currency, "VND");
    assert.equal(quote.welcomeOfferApplied, welcomeOfferEligible);
    assert.equal(quote.durationMonths, billingInterval === "YEARLY" ? 12 : 1);
  }

  // Annual reference prices and renewal prices (no 85%/35% applied to yearly, no offer stacking)
  const studentAnnualWelcome = calculatePlanQuote({
    planId: "student_plus",
    billingInterval: "YEARLY",
    welcomeOfferEligible: true,
  });
  assert.equal(studentAnnualWelcome.referencePriceVnd, 1_068_000);
  assert.equal(studentAnnualWelcome.standardPriceVnd, 890_000);
  assert.equal(studentAnnualWelcome.discountAmountVnd, 89_000);
  assert.equal(studentAnnualWelcome.renewalPriceVnd, 890_000);
  assert.equal(studentAnnualWelcome.savingsPercentage, 25);
  assert.equal(studentAnnualWelcome.promotionId, WELCOME_OFFER_PROMOTION_ID);

  const teacherAnnualWelcome = calculatePlanQuote({
    planId: "teacher_pro",
    billingInterval: "YEARLY",
    welcomeOfferEligible: true,
  });
  assert.equal(teacherAnnualWelcome.referencePriceVnd, 2_388_000);
  assert.equal(teacherAnnualWelcome.standardPriceVnd, 1_990_000);
  assert.equal(teacherAnnualWelcome.discountAmountVnd, 199_000);
  assert.equal(teacherAnnualWelcome.renewalPriceVnd, 1_990_000);
  assert.equal(teacherAnnualWelcome.savingsPercentage, 25);

  // Classroom entitlements from single source of truth
  assert.deepEqual(classroomLimitsForPlan("free"), { maxClasses: 5, maxStudentsPerClass: 10 });
  assert.deepEqual(classroomLimitsForPlan("student_plus"), { maxClasses: 5, maxStudentsPerClass: 10 });
  assert.deepEqual(classroomLimitsForPlan("teacher_pro"), { maxClasses: null, maxStudentsPerClass: null });
  assert.equal(PLAN_CATALOG.free.monthlyPriceVnd, 0);
});

test("Subscription window handles end-of-month clamping, leap years, and monthly AI credit pacing", () => {
  // Non-leap year Jan 31 + 1 month -> Feb 28
  assert.equal(
    addMonthsClampedUtc(new Date("2026-01-31T10:00:00.000Z"), 1).toISOString(),
    "2026-02-28T10:00:00.000Z",
  );
  // Leap year Jan 31 + 1 month -> Feb 29
  assert.equal(
    addMonthsClampedUtc(new Date("2028-01-31T10:00:00.000Z"), 1).toISOString(),
    "2028-02-29T10:00:00.000Z",
  );
  // Leap day + 12 months -> Feb 28 next year
  assert.equal(
    addMonthsClampedUtc(new Date("2028-02-29T00:00:00.000Z"), 12).toISOString(),
    "2029-02-28T00:00:00.000Z",
  );

  const started = new Date("2026-03-15T00:00:00.000Z");
  const yearly = calculateSubscriptionWindow(started, "YEARLY", started);
  assert.equal(yearly.expiresAt.toISOString(), "2027-03-15T00:00:00.000Z");
  assert.equal(yearly.currentPeriodStart.toISOString(), "2026-03-15T00:00:00.000Z");
  assert.equal(yearly.currentPeriodEnd.toISOString(), "2026-04-15T00:00:00.000Z");

  // Yearly account still receives only single monthly AI quota (never 12x at once)
  const ent = chatEntitlement(
    {
      _id: "student_1",
      plan: "student_plus",
      planUntil: yearly.expiresAt,
      paidPeriod: "2026-03",
      paidUsed: 0,
    },
    started,
  );
  assert.equal(ent.paid, true);
  assert.equal(ent.remaining, 100);
});

test("Full name validation, phone E.164 normalization, HMAC hashing, rotation, and masking", () => {
  // Valid Vietnamese & international Unicode names
  for (const name of ["Nguyễn Văn An", "  Trần   Thị  Minh Anh ", "Đặng", "张伟", "O'Brien-Smith"]) {
    const res = validateFullName(name);
    assert.equal(res.valid, true, name);
  }
  assert.equal(validateFullName("  Nguyễn   Văn   An ").normalized, "Nguyễn Văn An");

  // Rejected invalid/spam/URL/emoji/control names
  for (const bad of ["", "   ", "A", "https://spam.vn", "www.example.com", "user@test.com", "An 😀", "aaaaa", "test", "admin", "An\u0007"]) {
    assert.equal(validateFullName(bad).valid, false, JSON.stringify(bad));
  }

  // Vietnamese phone formats normalize identically to +84912345678
  for (const variant of ["0912345678", "+84912345678", "84912345678", "0084912345678", "0912-345-678", "(+84) 912 345 678"]) {
    assert.equal(normalizePhoneToE164(variant), "+84912345678", variant);
  }
  for (const invalid of ["", "123", "+840912345678", "abc0912345678", "091234"]) {
    assert.equal(normalizePhoneToE164(invalid), null, invalid);
  }

  // HMAC-SHA256 hashing & secret rotation
  const envV1 = { NODE_ENV: "test", PHONE_HASH_SECRET: "secret-v1-at-least-32-characters-long" };
  const envV2 = {
    NODE_ENV: "test",
    PHONE_HASH_SECRET: "secret-v2-at-least-32-characters-long",
    PHONE_HASH_PREVIOUS_SECRETS: "secret-v1-at-least-32-characters-long",
  };
  const h1 = hashPhoneE164("0912345678", envV1);
  const h1Alt = hashPhoneE164("+84912345678", envV1);
  assert.equal(h1, h1Alt);
  assert.match(h1, /^[a-f0-9]{64}$/);
  const candidates = computePhoneHashCandidates("84912345678", envV2);
  assert.equal(candidates.length, 2);
  assert.ok(candidates.includes(h1));

  // Production fails closed when PHONE_HASH_SECRET is missing
  assert.throws(() => hashPhoneE164("+84912345678", { NODE_ENV: "production" }), /PHONE_HASH_SECRET/);

  // Masking hides middle digits
  assert.equal(maskPhoneE164("+84912345678"), "+84 ••••• 678");
});

test("Billing HTTP contract rejects price/role tampering and exposes no public activation route", async t => {
  const originalGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const id = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!id) throw new UnauthorizedException();
    req.user = { clerkUserId: id, claims: {} };
    return true;
  };
  t.after(() => {
    AuthGuard.prototype.canActivate = originalGuard;
  });

  const mockBilling = {
    getPublicPlanCatalog: () => ({
      currency: "VND",
      paymentGatewayReady: false,
      plans: {
        free: PLAN_CATALOG.free,
        student_plus: PLAN_CATALOG.student_plus,
        teacher_pro: PLAN_CATALOG.teacher_pro,
      },
    }),
    getBillingSummary: async () => ({
      paymentGatewayReady: false,
      welcomeOffer: { eligible: false, alreadyUsed: false, reasons: ["PHONE_NOT_VERIFIED"] },
    }),
    quotePlan: async (userId, planId, billingInterval) => ({
      quote: calculatePlanQuote({ planId, billingInterval, welcomeOfferEligible: userId === "verified_student" }),
      paymentGatewayReady: false,
    }),
    updateValidatedFullName: async (_userId, fullName) => ({ fullName, fullNameValid: true }),
    requestPhoneOtpCheck: async () => ({ allowed: true, normalizedPhoneE164: "+84912345678", cooldownSeconds: 60 }),
    recordPhoneOtpFailure: async () => ({ locked: false, attemptsRemaining: 4 }),
    bindVerifiedPhone: async () => ({ bound: true, phoneMasked: "+84 ••••• 678" }),
  };

  class BillingContractTestModule {}
  Module({
    controllers: [BillingController],
    providers: [
      { provide: BillingService, useValue: mockBilling },
      { provide: UsersRepository, useValue: { findByClerkId: async () => null } },
    ],
  })(BillingContractTestModule);

  const app = await NestFactory.create(BillingContractTestModule, { logger: false, abortOnError: false });
  configureHttpContract(app);
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const base = await app.getUrl();

  const call = async (path, { method = "GET", user = "verified_student", body } = {}) => {
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, json: await res.json() };
  };

  // Public catalog accessible without auth
  const plans = await call("/billing/plans", { user: "" });
  assert.equal(plans.status, 200);
  assert.equal(plans.json.data.plans.student_plus.monthlyPriceVnd, 89_000);
  assert.equal(plans.json.data.plans.teacher_pro.monthlyPriceVnd, 199_000);
  assert.equal(plans.json.data.plans.student_plus.annualPriceVnd, 890_000);
  assert.equal(plans.json.data.plans.teacher_pro.annualPriceVnd, 1_990_000);
  assert.equal(plans.json.data.paymentGatewayReady, false);

  // Client tampering with amount, discount, role, or fake phoneVerified rejected with 400 VALIDATION_ERROR
  for (const payload of [
    { planId: "student_plus", billingInterval: "MONTHLY", amount: 1 },
    { planId: "student_plus", billingInterval: "MONTHLY", discount: 99 },
    { planId: "student_plus", billingInterval: "MONTHLY", role: "teacher" },
    { planId: "enterprise", billingInterval: "MONTHLY" },
    { planId: "student_plus", billingInterval: "WEEKLY" },
  ]) {
    const res = await call("/billing/quote", { method: "POST", body: payload });
    assert.equal(res.status, 400, JSON.stringify(payload));
    assert.equal(res.json.error.code, "VALIDATION_ERROR");
  }

  // Client cannot send phoneVerified=true to /billing/phone/bind
  const fakeBind = await call("/billing/phone/bind", {
    method: "POST",
    body: { phoneNumber: "0912345678", phoneVerified: true },
  });
  assert.equal(fakeBind.status, 400);
  assert.equal(fakeBind.json.error.code, "VALIDATION_ERROR");

  // Valid quote returns exact server price
  const quoteRes = await call("/billing/quote", {
    method: "POST",
    body: { planId: "student_plus", billingInterval: "YEARLY" },
  });
  assert.equal(quoteRes.status, 201);
  assert.equal(quoteRes.json.data.quote.finalPriceVnd, 801_000);
  assert.equal(quoteRes.json.data.paymentGatewayReady, false);

  // No public endpoint exists for self-activating Premium or simulating payment
  for (const forbiddenRoute of [
    "/billing/activate",
    "/billing/subscribe",
    "/billing/checkout",
    "/billing/payment-success",
    "/billing/redeem",
  ]) {
    const res = await call(forbiddenRoute, { method: "POST", body: {} });
    assert.equal(res.status, 404, forbiddenRoute);
  }
});
