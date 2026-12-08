import { requestApiResponse } from "./api-response";

export type BillingInterval = "MONTHLY" | "YEARLY";
export type PaidPlanId = "student_plus" | "teacher_pro";

export interface ClassroomEntitlementLimits {
  maxClasses: number | null;
  maxStudentsPerClass: number | null;
}

export interface PlanCatalogEntry {
  id: "free" | PaidPlanId;
  name: string;
  monthlyPriceVnd: number;
  monthlyDiscountPercentage: number;
  monthlyWelcomePriceVnd: number;
  annualReferencePriceVnd: number;
  annualPriceVnd: number;
  annualWelcomePriceVnd: number;
  annualSavingsPercentage: number;
  annualWelcomeSavingsPercentage: number;
  classroomLimits: ClassroomEntitlementLimits;
  aiTutorMonthlyLimit: number;
  aiTutorTrialCredits?: number;
}

export interface BillingPlanCatalog {
  currency: "VND";
  promotionId: string;
  paymentGatewayReady: boolean;
  supportContactEmail: string;
  trial: number;
  plans: {
    free: PlanCatalogEntry;
    student_plus: PlanCatalogEntry;
    teacher_pro: PlanCatalogEntry;
  };
}

export interface PlanQuote {
  planId: PaidPlanId;
  planName: string;
  billingInterval: BillingInterval;
  currency: "VND";
  durationMonths: 1 | 12;
  referencePriceVnd: number;
  standardPriceVnd: number;
  originalPriceVnd: number;
  discountAmountVnd: number;
  finalPriceVnd: number;
  renewalPriceVnd: number;
  monthlyEquivalentVnd: number;
  welcomeOfferApplied: boolean;
  welcomeOfferDiscountVnd: number;
  savingsPercentage: number;
  promotionId: string | null;
}

export interface EffectiveSubscriptionSummary {
  planId: "free" | PaidPlanId | "paid";
  planName: string;
  paid: boolean;
  billingInterval: BillingInterval | null;
  status: "active" | "expired" | "free";
  startedAt: string | null;
  expiresAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  hasEverHadPaidPlan: boolean;
  classroomLimits: ClassroomEntitlementLimits;
}

export interface AccountVerificationSummary {
  fullName: string;
  fullNameValid: boolean;
  emailMasked: string | null;
  emailVerified: boolean;
  phoneBound: boolean;
  phoneMasked: string | null;
  phoneVerifiedAt: string | null;
  phoneLocked: boolean;
  phoneMismatch: boolean;
  clerkVerifiedPhoneCount: number;
  activeAccount: boolean;
  supportContactEmail: string;
}

export interface WelcomeOfferSummary {
  eligible: boolean;
  alreadyUsed: boolean;
  usedByAccount: boolean;
  usedByPhone: boolean;
  eligiblePlanId: PaidPlanId | null;
  reasons: string[];
  message: string;
}

export interface BillingSummary {
  role: "student" | "teacher";
  eligiblePlanId: PaidPlanId;
  paymentGatewayReady: boolean;
  subscription: EffectiveSubscriptionSummary;
  verification: AccountVerificationSummary;
  welcomeOffer: WelcomeOfferSummary;
  quotes: Record<PaidPlanId, Record<BillingInterval, PlanQuote>>;
  classroomEntitlement: ClassroomEntitlementLimits;
}

export interface BillingApiError {
  statusCode: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
}

async function billingRequest<T>(
  path: string,
  token: string | null,
  options: RequestInit = {},
  allowAnonymous = false,
): Promise<T> {
  const response = await requestApiResponse(path, token, options, allowAnonymous);
  const json = await response.json();
  if (!response.ok) {
    const errObj = json?.error ?? json ?? {};
    throw {
      statusCode: response.status,
      code: errObj.code || "UNKNOWN_ERROR",
      message: errObj.message || "Có lỗi xảy ra. Vui lòng thử lại.",
      retryAfterSeconds: errObj.retryAfterSeconds,
    } as BillingApiError;
  }
  return json.data as T;
}

export function fetchBillingPlans(signal?: AbortSignal): Promise<BillingPlanCatalog> {
  return billingRequest<BillingPlanCatalog>("/billing/plans", null, { signal }, true);
}

export function fetchBillingSummary(token: string, signal?: AbortSignal): Promise<BillingSummary> {
  return billingRequest<BillingSummary>("/billing/summary", token, { signal });
}

export function updateValidatedFullName(
  token: string,
  fullName: string,
): Promise<{ fullName: string; fullNameValid: boolean }> {
  return billingRequest("/billing/profile/name", token, {
    method: "PATCH",
    body: JSON.stringify({ fullName }),
  });
}

export function checkPhoneOtpRateLimit(
  token: string,
  phoneNumber: string,
): Promise<{ allowed: true; normalizedPhoneE164: string; cooldownSeconds: number }> {
  return billingRequest("/billing/phone/otp-check", token, {
    method: "POST",
    body: JSON.stringify({ phoneNumber }),
  });
}

export function reportPhoneOtpFailure(
  token: string,
  phoneNumber: string,
): Promise<{ locked: boolean; attemptsRemaining: number; message: string }> {
  return billingRequest("/billing/phone/otp-failure", token, {
    method: "POST",
    body: JSON.stringify({ phoneNumber }),
  });
}

export function bindVerifiedPhone(
  token: string,
  phoneNumber: string,
): Promise<{ bound: boolean; alreadyBound?: boolean; phoneMasked: string; phoneVerifiedAt: string; message: string }> {
  return billingRequest("/billing/phone/bind", token, {
    method: "POST",
    body: JSON.stringify({ phoneNumber }),
  });
}
