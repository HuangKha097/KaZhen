import { requestApiData } from "./api-response";
export type RefundStatus = "PENDING" | "APPROVED" | "REJECTED" | "REFUNDED";
export const refundStatus = (status: RefundStatus, locale: "vi" | "en") => ({
  PENDING: ["Chờ xét duyệt", "Pending review"], APPROVED: ["Đã duyệt — Chờ hoàn tiền", "Approved — Awaiting transfer"],
  REJECTED: ["Yêu cầu bị từ chối", "Rejected"], REFUNDED: ["Đã hoàn tiền", "Refunded"],
}[status][locale === "vi" ? 0 : 1]);
export const refundReasons = [
  ["WRONG_PLAN", "Mua nhầm gói thành viên", "Purchased the wrong plan"],
  ["WRONG_PAYMENT", "Thanh toán nhầm giao dịch", "Paid by mistake"],
  ["TECHNICAL", "Gặp sự cố kỹ thuật", "Technical issue"],
  ["UNSATISFIED", "Không hài lòng với dịch vụ", "Unsatisfied with the service"],
  ["NO_LONGER_NEEDED", "Không còn nhu cầu sử dụng", "No longer needed"],
  ["OTHER", "Lý do khác", "Other"],
] as const;
export interface RefundPayment {
  orderId: string; paymentCode: string; transactionId: string; planName: string; planId: string;
  billingInterval: string; paidAt: string; amountVnd: number; originalAmountVnd: number; discountAmountVnd: number;
  type: "PURCHASE" | "RENEWAL"; start: string; end: string; originalStart: string; originalEnd: string;
}
export interface RefundRow {
  id: string; orderId: string; status: RefundStatus; amountVnd: number; reason: string; description?: string;
  createdAt: string; reviewedAt?: string; adminNote?: string; refundedAt?: string; userId?: string; planId?: string;
  revision: number; reviewedBy?: string;
  userName?: string | null; paymentCode?: string; paymentType?: string; billingInterval?: string;
}
export interface RefundEligibility {
  eligible: boolean; reason: string | null; payment: RefundPayment | null; refunds: RefundRow[]; paidCreditFrozen: boolean;
}
export interface RefundSnapshot {
  timestamp: string; reviewToken: string; payment: RefundPayment;
  subscription: { id: string; revision: number; expiresAt: string; projectedEnd: string | null;
    periods: { orderId: string | null; start: string; end: string; holdId?: string; refundedAt?: string }[] };
  credit: { cycle: string; limit: number | null; paidUsed: number | null; paidRemaining: number | null; available: number;
    bonus: number | null; trialGranted: number | null; trialUsed: number | null; pending: number; pendingPdf?: number; paidCreditFrozen: boolean;
    frozen: number; transactionPaidUsed: number | null; historicalPaidUsed: number | null };
  ai: { scope: string; retained: { _id: string; count: number; generated: number }[]; tokens: null; cost: null; pdfDocuments: null; pdfPages: null };
  premium: { scope: string; activeClasses: number | null; studentCount: number | null; lessons: number | null; notApplicable: string[];
    classesAboveFree: number | null; classesOverStudentLimit: number | null; freeLimits: { maxClasses: number | null; maxStudentsPerClass: number | null } | null };
  completeness: { message: string }; sources: string[];
}
export interface RefundDetail extends RefundRow {
  user: { displayName?: string; role?: string } | null; initialSnapshot: RefundSnapshot; live: RefundSnapshot;
  changedSinceRequest: boolean; timeline: { at: string; actorId: string; status: RefundStatus; note?: string }[];
}
export const getRefundEligibility = (getToken: () => Promise<string | null>, orderId: string, signal?: AbortSignal) =>
  requestApiData<RefundEligibility>(getToken, `/billing/orders/${encodeURIComponent(orderId)}/refunds`, { signal });
