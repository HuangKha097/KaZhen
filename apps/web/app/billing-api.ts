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
  pdfLimits?: { maxFiles: number; maxPages: number; maxBytesPerFile: number };
}

export interface BillingPlanCatalog {
  currency: "VND";
  promotionId: string;
  paymentGatewayReady: boolean;
  paymentEnvironment?: "sandbox" | "live";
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
  adminPromotion?: true;
  billingInterval: BillingInterval | null;
  status: "active" | "expired" | "free";
  startedAt: string | null;
  expiresAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  hasEverHadPaidPlan: boolean;
  classroomLimits: ClassroomEntitlementLimits;
}

export interface BillingSummary {
  role: "student" | "teacher";
  eligiblePlanId: PaidPlanId;
  paymentGatewayReady: boolean;
  paymentEnvironment?: "sandbox" | "live";
  subscription: EffectiveSubscriptionSummary;
  quotes: Record<PaidPlanId, Record<BillingInterval, PlanQuote>>;
  classroomEntitlement: ClassroomEntitlementLimits;
}

export type PaymentOrderStatus = "PENDING" | "PAID" | "EXPIRED" | "CANCELLED" | "NEEDS_REVIEW";

export interface PaymentOrderBankTransfer {
  bankName: string;
  accountNumber: string;
  accountName: string;
  paymentContent: string;
  amountVnd: number;
  qrImageUrl: string | null;
}

export interface PaymentOrder {
  id: string;
  paymentCode: string;
  planId: PaidPlanId;
  planName: string;
  billingInterval: BillingInterval;
  durationMonths: number;
  currency: "VND";
  referencePriceVnd: number;
  standardPriceVnd: number;
  originalAmountVnd: number;
  discountAmountVnd: number;
  finalAmountVnd: number;
  welcomeOfferApplied: boolean;
  provider: string;
  environment: string;
  status: PaymentOrderStatus;
  serverNow?: string;
  reviewReason: string | null;
  expiresAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  subscriptionId: string | null;
  bankTransfer: PaymentOrderBankTransfer | null;
}

export interface PaymentOrdersPage {
  data: PaymentOrder[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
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

export function createBillingOrder(
  token: string,
  input: { planId: PaidPlanId; billingInterval: BillingInterval; idempotencyKey?: string },
): Promise<{ order: PaymentOrder; reused: boolean }> {
  return billingRequest("/billing/orders", token, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function fetchBillingOrder(
  token: string,
  orderId: string,
  signal?: AbortSignal,
): Promise<{ order: PaymentOrder }> {
  return billingRequest(`/billing/orders/${encodeURIComponent(orderId)}`, token, { signal });
}

export async function fetchBillingOrders(
  token: string,
  params: { page?: number; limit?: number; status?: PaymentOrderStatus } = {},
  signal?: AbortSignal,
): Promise<PaymentOrdersPage> {
  const sp = new URLSearchParams();
  if (params.page) sp.set("page", String(params.page));
  if (params.limit) sp.set("limit", String(params.limit));
  if (params.status) sp.set("status", params.status);
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await requestApiResponse(`/billing/orders${query}`, token, { signal });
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
  return { data: json.data ?? [], meta: json.meta ?? { page: 1, limit: 20, total: 0, totalPages: 0 } };
}

export function cancelBillingOrder(
  token: string,
  orderId: string,
): Promise<{ order: PaymentOrder }> {
  return billingRequest(`/billing/orders/${encodeURIComponent(orderId)}/cancel`, token, {
    method: "POST",
    body: "{}",
  });
}
