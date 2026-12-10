export type PlanId = "free" | "student_plus" | "teacher_pro";
export type PaidPlanId = "student_plus" | "teacher_pro";
export type BillingInterval = "MONTHLY" | "YEARLY";
export type AccountRole = "student" | "teacher";

export function pdfLimitsForPlan(plan: string) {
  return plan === "teacher_pro" ? { maxFiles: 4, maxPages: 150, maxBytesPerFile: 25 * 1024 * 1024 }
    : { maxFiles: 2, maxPages: 50, maxBytesPerFile: 25 * 1024 * 1024 };
}

export function numberSetting(name: string, fallback: number, max: number) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed > max) throw new Error(`Invalid ${name}`);
  return parsed;
}

export function pdfCreditAllowance(plan: string) {
  const name = plan === "teacher_pro" ? "PDF_CREDITS_PRO_MILLI" : "PDF_CREDITS_FREE_MILLI";
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 && value <= 100_000_000 ? value : null;
}

export function creditRenewalDate(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export const WELCOME_OFFER_PROMOTION_ID = "welcome_offer_v1" as const;
export const BILLING_CURRENCY = "VND" as const;

export interface ClassroomEntitlementLimits {
  readonly maxClasses: number | null;
  readonly maxStudentsPerClass: number | null;
}

export interface PaidPlanDefinition {
  readonly id: PaidPlanId;
  readonly name: string;
  readonly allowedRoles: readonly AccountRole[];
  readonly monthlyPriceVnd: number;
  readonly monthlyDiscountPercentage: number;
  readonly monthlyWelcomePriceVnd: number;
  readonly annualReferencePriceVnd: number;
  readonly annualPriceVnd: number;
  readonly annualWelcomePriceVnd: number;
  readonly annualSavingsPercentage: number;
  readonly annualWelcomeSavingsPercentage: number;
  readonly classroomLimits: ClassroomEntitlementLimits;
}

export interface FreePlanDefinition {
  readonly id: "free";
  readonly name: string;
  readonly monthlyPriceVnd: 0;
  readonly monthlyDiscountPercentage: 0;
  readonly monthlyWelcomePriceVnd: 0;
  readonly annualReferencePriceVnd: 0;
  readonly annualPriceVnd: 0;
  readonly annualWelcomePriceVnd: 0;
  readonly annualSavingsPercentage: 0;
  readonly annualWelcomeSavingsPercentage: 0;
  readonly classroomLimits: ClassroomEntitlementLimits;
}

export function computeMonthlyWelcomePrice(monthlyPriceVnd: number, monthlyDiscountPercentage: number): number {
  return Math.round((monthlyPriceVnd * (100 - monthlyDiscountPercentage)) / 100);
}

export function computeAnnualPrice(monthlyPriceVnd: number): number {
  return monthlyPriceVnd * 10;
}

export function computeAnnualWelcomePrice(monthlyPriceVnd: number): number {
  return monthlyPriceVnd * 9;
}

export function computeAnnualReferencePrice(monthlyPriceVnd: number): number {
  return monthlyPriceVnd * 12;
}

function buildPaidPlan(config: {
  id: PaidPlanId;
  name: string;
  allowedRoles: readonly AccountRole[];
  monthlyPriceVnd: number;
  monthlyDiscountPercentage: number;
  classroomLimits: ClassroomEntitlementLimits;
}): PaidPlanDefinition {
  const monthlyWelcomePriceVnd = computeMonthlyWelcomePrice(
    config.monthlyPriceVnd,
    config.monthlyDiscountPercentage,
  );
  const annualReferencePriceVnd = computeAnnualReferencePrice(config.monthlyPriceVnd);
  const annualPriceVnd = computeAnnualPrice(config.monthlyPriceVnd);
  const annualWelcomePriceVnd = computeAnnualWelcomePrice(config.monthlyPriceVnd);
  return Object.freeze({
    ...config,
    monthlyWelcomePriceVnd,
    annualReferencePriceVnd,
    annualPriceVnd,
    annualWelcomePriceVnd,
    annualSavingsPercentage: 16.67,
    annualWelcomeSavingsPercentage: 25,
    classroomLimits: Object.freeze(config.classroomLimits),
  });
}

export const TEACHER_FREE_CLASSROOM_LIMITS: ClassroomEntitlementLimits = Object.freeze({
  maxClasses: 5,
  maxStudentsPerClass: 10,
});

export const TEACHER_PRO_CLASSROOM_LIMITS: ClassroomEntitlementLimits = Object.freeze({
  maxClasses: null,
  maxStudentsPerClass: null,
});

export const PLAN_CATALOG = Object.freeze({
  free: Object.freeze<FreePlanDefinition>({
    id: "free",
    name: "Free",
    monthlyPriceVnd: 0,
    monthlyDiscountPercentage: 0,
    monthlyWelcomePriceVnd: 0,
    annualReferencePriceVnd: 0,
    annualPriceVnd: 0,
    annualWelcomePriceVnd: 0,
    annualSavingsPercentage: 0,
    annualWelcomeSavingsPercentage: 0,
    classroomLimits: TEACHER_FREE_CLASSROOM_LIMITS,
  }),
  student_plus: buildPaidPlan({
    id: "student_plus",
    name: "Student Plus",
    allowedRoles: ["student"],
    monthlyPriceVnd: 89_000,
    monthlyDiscountPercentage: 85,
    classroomLimits: TEACHER_FREE_CLASSROOM_LIMITS,
  }),
  teacher_pro: buildPaidPlan({
    id: "teacher_pro",
    name: "Teacher Pro",
    allowedRoles: ["teacher"],
    monthlyPriceVnd: 199_000,
    monthlyDiscountPercentage: 35,
    classroomLimits: TEACHER_PRO_CLASSROOM_LIMITS,
  }),
});

export function chatPlanCatalog() {
  return {
    trial: numberSetting("AI_FREE_TRIAL_CREDITS", 5, 100),
    student_plus: { id: "student_plus", name: PLAN_CATALOG.student_plus.name, limit: numberSetting("CHAT_STUDENT_PLUS_MONTHLY_LIMIT", 100, 100_000), referencePriceVnd: PLAN_CATALOG.student_plus.monthlyPriceVnd },
    teacher_pro: { id: "teacher_pro", name: PLAN_CATALOG.teacher_pro.name, limit: numberSetting("CHAT_TEACHER_PRO_MONTHLY_LIMIT", 100, 100_000), referencePriceVnd: PLAN_CATALOG.teacher_pro.monthlyPriceVnd },
  } as const;
}

export function classroomLimitsForPlan(planId: string | null | undefined): ClassroomEntitlementLimits {
  return planId === "teacher_pro" ? TEACHER_PRO_CLASSROOM_LIMITS : TEACHER_FREE_CLASSROOM_LIMITS;
}

export interface PlanQuote {
  readonly planId: PaidPlanId;
  readonly planName: string;
  readonly billingInterval: BillingInterval;
  readonly currency: typeof BILLING_CURRENCY;
  readonly durationMonths: 1 | 12;
  readonly referencePriceVnd: number;
  readonly standardPriceVnd: number;
  readonly originalPriceVnd: number;
  readonly discountAmountVnd: number;
  readonly finalPriceVnd: number;
  readonly renewalPriceVnd: number;
  readonly monthlyEquivalentVnd: number;
  readonly welcomeOfferApplied: boolean;
  readonly welcomeOfferDiscountVnd: number;
  readonly savingsPercentage: number;
  readonly promotionId: typeof WELCOME_OFFER_PROMOTION_ID | null;
}

/**
 * Single Source of Truth for VND integer pricing calculation.
 * Never stacks monthly & yearly welcome offers and never applies monthly % discount to yearly plans.
 */
export function calculatePlanQuote(params: {
  planId: PaidPlanId;
  billingInterval: BillingInterval;
  welcomeOfferEligible: boolean;
}): PlanQuote {
  const plan = PLAN_CATALOG[params.planId];
  const isYearly = params.billingInterval === "YEARLY";
  const applyWelcome = Boolean(params.welcomeOfferEligible);

  if (isYearly) {
    const standardPriceVnd = plan.annualPriceVnd;
    const finalPriceVnd = applyWelcome ? plan.annualWelcomePriceVnd : standardPriceVnd;
    const welcomeOfferDiscountVnd = standardPriceVnd - finalPriceVnd;
    return {
      planId: plan.id,
      planName: plan.name,
      billingInterval: "YEARLY",
      currency: BILLING_CURRENCY,
      durationMonths: 12,
      referencePriceVnd: plan.annualReferencePriceVnd,
      standardPriceVnd,
      originalPriceVnd: standardPriceVnd,
      discountAmountVnd: welcomeOfferDiscountVnd,
      finalPriceVnd,
      renewalPriceVnd: standardPriceVnd,
      monthlyEquivalentVnd: Math.round(finalPriceVnd / 12),
      welcomeOfferApplied: applyWelcome,
      welcomeOfferDiscountVnd,
      savingsPercentage: applyWelcome ? plan.annualWelcomeSavingsPercentage : plan.annualSavingsPercentage,
      promotionId: applyWelcome ? WELCOME_OFFER_PROMOTION_ID : null,
    };
  }

  const standardPriceVnd = plan.monthlyPriceVnd;
  const finalPriceVnd = applyWelcome ? plan.monthlyWelcomePriceVnd : standardPriceVnd;
  const welcomeOfferDiscountVnd = standardPriceVnd - finalPriceVnd;
  return {
    planId: plan.id,
    planName: plan.name,
    billingInterval: "MONTHLY",
    currency: BILLING_CURRENCY,
    durationMonths: 1,
    referencePriceVnd: standardPriceVnd,
    standardPriceVnd,
    originalPriceVnd: standardPriceVnd,
    discountAmountVnd: welcomeOfferDiscountVnd,
    finalPriceVnd,
    renewalPriceVnd: standardPriceVnd,
    monthlyEquivalentVnd: finalPriceVnd,
    welcomeOfferApplied: applyWelcome,
    welcomeOfferDiscountVnd,
    savingsPercentage: applyWelcome ? plan.monthlyDiscountPercentage : 0,
    promotionId: applyWelcome ? WELCOME_OFFER_PROMOTION_ID : null,
  };
}

/**
 * Adds calendar months in UTC, clamping end-of-month dates safely (e.g., Jan 31 + 1m -> Feb 28/29;
 * Feb 29 leap year + 12m -> Feb 28 next year). Preserves exact UTC time of day.
 */
export function addMonthsClampedUtc(start: Date, months: number): Date {
  if (!Number.isSafeInteger(months) || months < 0) {
    throw new RangeError("months must be a non-negative integer");
  }
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  const day = start.getUTCDate();
  const totalMonths = year * 12 + month + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    ),
  );
}

export interface SubscriptionWindow {
  readonly startedAt: Date;
  readonly expiresAt: Date;
  readonly currentPeriodStart: Date;
  readonly currentPeriodEnd: Date;
}

/**
 * Computes subscription lifecycle boundaries.
 * Yearly plans last 12 calendar months, while currentPeriodStart..currentPeriodEnd tracks
 * a single monthly entitlement cycle so AI credits are never granted 12 months at once.
 */
export function calculateSubscriptionWindow(
  startedAt: Date,
  billingInterval: BillingInterval,
  now: Date = startedAt,
): SubscriptionWindow {
  const durationMonths = billingInterval === "YEARLY" ? 12 : 1;
  const expiresAt = addMonthsClampedUtc(startedAt, durationMonths);

  if (billingInterval === "MONTHLY") {
    return {
      startedAt,
      expiresAt,
      currentPeriodStart: startedAt,
      currentPeriodEnd: expiresAt,
    };
  }

  let periodIndex = 0;
  let periodStart = startedAt;
  let periodEnd = addMonthsClampedUtc(startedAt, 1);
  while (periodIndex < 11 && now >= periodEnd) {
    periodIndex += 1;
    periodStart = periodEnd;
    periodEnd = addMonthsClampedUtc(startedAt, periodIndex + 1);
  }
  if (periodEnd > expiresAt) periodEnd = expiresAt;
  return {
    startedAt,
    expiresAt,
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
  };
}
