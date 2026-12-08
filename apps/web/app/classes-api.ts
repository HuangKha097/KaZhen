export type MembershipStatus = "pending" | "approved" | "rejected" | "revoked" | "left";

export interface StatusHistoryEntry {
  status: MembershipStatus;
  changedAt: string;
  changedBy: string;
}

export interface StudentMembership {
  id: string;
  classId: string;
  className: string;
  classCode: string;
  teacherId: string;
  status: MembershipStatus;
  statusHistory: StatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface TeacherClass {
  id: string;
  teacherId: string;
  name: string;
  code: string;
  status: "active" | "archived";
  approvedCount: number;
  pendingCount: number;
  maxStudents?: number | null;
  isFull?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherClassQuota {
  planId: string;
  paid: boolean;
  usedClasses: number;
  maxClasses: number | null;
  canCreateClass: boolean;
  maxStudentsPerClass: number | null;
}

export interface ClassMember {
  id: string;
  userId: string;
  classId: string;
  status: MembershipStatus;
  statusHistory: StatusHistoryEntry[];
  displayName: string;
  email?: string | null;
  locale: "vi" | "en";
  createdAt: string;
  updatedAt: string;
}

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
}

export function formatClassError(code: string, message: string, locale: "vi" | "en"): string {
  switch (message === "AUTH_REQUIRED" ? "AUTH_REQUIRED" : code) {
    case "AUTH_REQUIRED":
    case "UNAUTHORIZED":
    case "UNAUTHENTICATED":
    case "SESSION_EXPIRED":
      return locale === "vi" ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : "Your session has expired. Please sign in again.";
    case "CLASS_NOT_FOUND":
    case "NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy lớp học với mã này. Vui lòng kiểm tra lại mã từ giáo viên."
        : "Class not found with this code. Please verify the code with your teacher.";
    case "ALREADY_MEMBER":
      return locale === "vi"
        ? "Bạn đã là thành viên chính thức của lớp học này."
        : "You are already an approved member of this class.";
    case "JOIN_REQUEST_PENDING":
      return locale === "vi"
        ? "Bạn đã có yêu cầu tham gia đang chờ giáo viên xét duyệt."
        : "Your join request is already pending teacher approval.";
    case "CANNOT_JOIN_OWN_CLASS":
      return locale === "vi"
        ? "Giáo viên không thể tham gia lớp học của chính mình."
        : "Teachers cannot join their own class as a student.";
    case "CLASS_NOT_ACTIVE":
      return locale === "vi"
        ? "Lớp học này hiện không hoạt động hoặc đã bị đóng."
        : "This class is currently not active.";
    case "CLASS_CODE_EXISTS":
      return locale === "vi"
        ? "Mã lớp này đã tồn tại trên hệ thống. Vui lòng chọn mã khác."
        : "This class code already exists. Please choose a different code.";
    case "CLASS_LIMIT_REACHED":
      return locale === "vi"
        ? "Bạn đã đạt giới hạn số lớp học của gói Free."
        : "You have reached the Free plan class limit.";
    case "CLASS_CAPACITY_REACHED":
      return locale === "vi"
        ? "Lớp học đã đạt số lượng học viên tối đa."
        : "This class has reached the maximum number of students.";
    case "CANNOT_LEAVE":
      return locale === "vi"
        ? "Không thể rời lớp ở trạng thái hiện tại."
        : "Cannot leave class in current status.";
    case "MEMBERSHIP_NOT_FOUND":
      return locale === "vi"
        ? "Không tìm thấy thông tin thành viên trong lớp."
        : "Membership record not found in class.";
    case "FORBIDDEN":
      return locale === "vi"
        ? "Bạn không có quyền thực hiện thao tác này."
        : "You do not have permission to perform this action.";
    case "VALIDATION_ERROR":
      return locale === "vi" ? "Vui lòng kiểm tra thông tin đã nhập rồi thử lại." : "Check the information you entered and try again.";
    default:
      return locale === "vi" ? "Có lỗi xảy ra. Vui lòng thử lại." : "An error occurred. Please try again.";
  }
}

async function apiRequest<T>(
  endpoint: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw {
      statusCode: 500,
      code: "API_UNAVAILABLE",
      message: "API service is unavailable",
    } as ApiError;
  }

  if (!token) {
    throw {
      statusCode: 401,
      code: "SESSION_EXPIRED",
      message: "Session expired. Please sign in again.",
    } as ApiError;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.headers as Record<string, string>),
  };

  if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${base}${endpoint}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  const json = await response.json();
  if (!response.ok) {
    const error: ApiError = {
      statusCode: response.status,
      code: json.code || json.error?.code || "UNKNOWN_ERROR",
      message: json.message || json.error?.message || "An unexpected error occurred",
      requestId: json.requestId,
    };
    throw error;
  }

  return json.data as T;
}

export async function fetchStudentMemberships(token: string): Promise<StudentMembership[]> {
  return apiRequest<StudentMembership[]>("/classes/memberships/me", token);
}

export async function joinClass(
  token: string,
  code: string
): Promise<{ classId: string; className: string; code: string; status: MembershipStatus; reapplication: boolean }> {
  return apiRequest<{ classId: string; className: string; code: string; status: MembershipStatus; reapplication: boolean }>(
    "/classes/join",
    token,
    {
      method: "POST",
      body: JSON.stringify({ code: code.trim().toUpperCase() }),
    }
  );
}

export async function leaveClass(token: string, classId: string): Promise<any> {
  return apiRequest<any>(`/classes/${classId}/leave`, token, {
    method: "POST",
  });
}

export async function fetchTeacherClasses(token: string): Promise<TeacherClass[]> {
  return apiRequest<TeacherClass[]>("/classes", token);
}

export async function fetchTeacherQuota(token: string): Promise<TeacherClassQuota> {
  return apiRequest<TeacherClassQuota>("/classes/quota", token);
}

export async function createClass(
  token: string,
  name: string,
  code?: string
): Promise<TeacherClass> {
  const payload: { name: string; code?: string } = { name: name.trim() };
  if (code && code.trim().length > 0) {
    payload.code = code.trim().toUpperCase();
  }
  return apiRequest<TeacherClass>("/classes", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchClassMembers(token: string, classId: string): Promise<ClassMember[]> {
  return apiRequest<ClassMember[]>(`/classes/${classId}/members`, token);
}

export async function decideMembership(
  token: string,
  classId: string,
  memberId: string,
  status: "approved" | "rejected" | "revoked"
): Promise<ClassMember> {
  return apiRequest<ClassMember>(`/classes/${classId}/members/${memberId}`, token, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
