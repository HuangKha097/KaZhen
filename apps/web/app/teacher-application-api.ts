import { requestApiResponse } from "./api-response";

export const applicationStates = {
  DRAFT: ["Bản nháp", "Draft"], PENDING: ["Chờ xét duyệt", "Pending review"],
  NEEDS_REVISION: ["Cần bổ sung", "Needs revision"], APPROVED: ["Đã duyệt", "Approved"],
  REJECTED: ["Từ chối", "Rejected"], SUSPENDED: ["Đã đình chỉ", "Suspended"],
} as const;
export const applicationFields = {
  organization: ["Đơn vị công tác", "Organization", 180, false],
  level: ["Trình độ tiếng Trung", "Chinese proficiency", 180, true],
  experience: ["Kinh nghiệm giảng dạy", "Teaching experience", 2000, true],
  introduction: ["Giới thiệu bản thân", "About you", 2000, true],
  reason: ["Lý do đăng ký", "Reason for applying", 2000, true],
  qualifications: ["Chứng chỉ hoặc bằng cấp", "Qualifications", 1000, true],
  portfolio: ["Website hoặc portfolio", "Website or portfolio", 500, false],
} as const;

export type ApplicationStatus = keyof typeof applicationStates;
export type ApplicationProof = { id: string; name: string; mime: string };
export type ApplicationProfile = { fullName: string; email: string; emailVerified: boolean; phone: string; phoneVerified: boolean };
export type ApplicationRecord = {
  id: string; status: ApplicationStatus; revision: number; submittedAt?: string;
  profile?: ApplicationProfile; professional: Record<keyof typeof applicationFields, string>; proofs: ApplicationProof[];
  history: { status: ApplicationStatus; revision: number; at: string; note?: string; actor?: string }[];
};

export async function downloadProof(getToken: () => Promise<string | null>, userId: string, file: ApplicationProof) {
  const response = await requestApiResponse(`/teacher-applications/${encodeURIComponent(userId)}/proofs/${encodeURIComponent(file.id)}`,
    await getToken(), { signal: AbortSignal.timeout(20_000) });
  const href = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.download = file.name;
  link.href = href;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
}
