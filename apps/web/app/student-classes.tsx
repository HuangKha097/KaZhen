"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import {
  fetchStudentMemberships,
  formatClassError,
  joinClass,
  leaveClass,
  type ApiError,
  type MembershipStatus,
  type StudentMembership,
} from "./classes-api";

function StatusBadge({ status }: { status: MembershipStatus }) {
  const { t } = useUi();
  switch (status) {
    case "approved":
      return (
        <span className="badge bg-mint text-forest font-medium">
          <span aria-hidden="true"><AppIcon name="check" size={20} /></span>
          {t("Đã duyệt · Thành viên", "Approved · Member")}
        </span>
      );
    case "pending":
      return (
        <span className="badge bg-[#fef3c7] text-[#92400e] font-medium">
          <span aria-hidden="true"><AppIcon name="clock" size={20} /></span>
          {t("Đang chờ duyệt", "Pending approval")}
        </span>
      );
    case "rejected":
      return (
        <span className="badge bg-[#fee2e2] text-[#991b1b] font-medium">
          <span aria-hidden="true"><AppIcon name="close" size={20} /></span>
          {t("Bị từ chối", "Rejected")}
        </span>
      );
    case "revoked":
      return (
        <span className="badge bg-[#ffedd5] text-[#9a3412] font-medium">
          <span aria-hidden="true">⊘</span>
          {t("Quyền bị thu hồi", "Access revoked")}
        </span>
      );
    case "left":
      return (
        <span className="badge bg-[#f3f4f6] text-[#4b5563] font-medium">
          <span aria-hidden="true">↩</span>
          {t("Đã rời lớp", "Left class")}
        </span>
      );
  }
}

export function StudentClassesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale, profile, state: authState } = useUi();

  const [memberships, setMemberships] = useState<StudentMembership[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinSuccess, setJoinSuccess] = useState("");

  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const safeMemberships = Array.isArray(memberships) ? memberships : [];
  const expanded = showDetails || safeMemberships.length === 0 || Boolean(joinError || joinSuccess || confirmLeaveId);
  const visibleMemberships = safeMemberships;

  const loadMemberships = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setLoadError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const list = await fetchStudentMemberships(token);
      setMemberships(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setLoadError(
        formatClassError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setLoading(false);
    }
  }, [userId, getToken, locale]);

  useEffect(() => {
    if (userId && authState === "ready") {
      void loadMemberships();
    }
  }, [userId, authState, loadMemberships]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return;

    setJoining(true);
    setJoinError("");
    setJoinSuccess("");
    setActionError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const result = await joinClass(token, cleanCode);
      setCode("");
      setJoinSuccess(
        result.reapplication
          ? t(
              `Đã gửi lại yêu cầu tham gia lớp '${result.className}' thành công! Trạng thái: Chờ duyệt.`,
              `Re-applied to '${result.className}' successfully! Status: Pending approval.`
            )
          : t(
              `Đã gửi yêu cầu tham gia lớp '${result.className}' thành công! Trạng thái: Chờ duyệt.`,
              `Join request for '${result.className}' sent successfully! Status: Pending approval.`
            )
      );
      await loadMemberships();
    } catch (err: any) {
      setJoinError(
        formatClassError(
          err?.code === "NOT_FOUND"
            ? "CLASS_NOT_FOUND"
            : err?.code === "CONFLICT"
            ? "JOIN_REQUEST_PENDING"
            : err?.code || "ERROR",
          err?.message || "",
          locale
        )
      );
    } finally {
      setJoining(false);
    }
  }

  async function handleReapply(classCode: string) {
    setJoining(true);
    setJoinError("");
    setJoinSuccess("");
    setActionError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const result = await joinClass(token, classCode);
      setJoinSuccess(
        t(
          `Đã gửi lại yêu cầu tham gia lớp '${result.className}' thành công! Trạng thái: Chờ duyệt.`,
          `Re-applied to '${result.className}' successfully! Status: Pending approval.`
        )
      );
      await loadMemberships();
    } catch (err: any) {
      setActionError(
        formatClassError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setJoining(false);
    }
  }

  async function handleLeave(classId: string) {
    setLeavingId(classId);
    setActionError("");
    setJoinSuccess("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      await leaveClass(token, classId);
      setConfirmLeaveId(null);
      await loadMemberships();
    } catch (err: any) {
      setActionError(
        formatClassError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setLeavingId(null);
    }
  }

  if (!userId) {
    return (
      <section
        id="classes-guest"
        aria-labelledby="classes-guest-title"
        className="surface p-4 sm:p-6"
      >
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <span className="badge bg-mint text-forest mb-2">
              {t("Lớp học KaZhen", "KaZhen Classes")}
            </span>
            <h2 id="classes-guest-title" className="text-xl font-bold tracking-tight">
              {t("Tham gia lớp học cùng giáo viên", "Join a class with your teacher")}
            </h2>
            <p className="mt-2 text-sm text-ink-muted leading-6 max-w-xl">
              {t(
                "Đăng nhập để nhập mã mời từ giáo viên, theo dõi trạng thái duyệt và mở khóa nội dung bài học riêng của lớp.",
                "Sign in to enter your teacher's invite code, track approval status, and unlock class-exclusive lessons."
              )}
            </p>
          </div>
          <Link href="/sign-in" className="primary shrink-0">
            {t("Đăng nhập để vào lớp", "Sign in to join")}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      id="classes"
      aria-labelledby="classes-title"
      className="space-y-4 surface p-4 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="badge bg-mint text-forest">
              {t("Lớp học của bạn", "Your Classes")}
            </span>
            <span className="badge bg-lavender text-ink-muted">
              {safeMemberships.filter((m) => m.status === "approved").length}{" "}
              {t("đã duyệt", "approved")}
            </span>
          </div>
          <h2 id="classes-title" className="mt-2 text-base font-bold tracking-tight">
            {t("Lớp học & Trạng thái duyệt", "Classes & Membership Status")}
          </h2>
          {expanded && <p className="mt-1 text-sm text-ink-muted">
            {t(
              "Nhập mã mời do giáo viên cung cấp để tham gia lớp. Nội dung bài học riêng sẽ khả dụng khi giáo viên duyệt yêu cầu của bạn.",
              "Enter the invite code from your teacher. Exclusive class content unlocks once your teacher approves your request."
            )}
          </p>}
        </div>
        <button type="button" className="secondary shrink-0" aria-expanded={expanded} aria-controls="class-management" disabled={joining || Boolean(leavingId)} onClick={() => { setShowDetails(!expanded); if (expanded) { setJoinError(""); setJoinSuccess(""); setConfirmLeaveId(null); } }}>
          {expanded ? t("Thu gọn lớp học", "Collapse classes") : t("Tham gia / Quản lý lớp", "Join / Manage classes")}
        </button>
      </div>

      {/* Join class form */}
      <div id="class-management" hidden={!expanded}><form onSubmit={handleJoin} className="rounded-xl bg-canvas p-4 sm:p-5 border border-lavender">
        <label htmlFor="class-code-input" className="block text-xs font-bold uppercase tracking-wider text-forest">
          {t("Nhập mã mời lớp học", "Enter class invite code")}
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="class-code-input"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t("VD: HSK101 hoặc mã 6 ký tự", "e.g. HSK101 or 6-char code")}
            maxLength={16}
            disabled={joining}
            className="min-h-11 flex-1 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold tracking-wider placeholder:font-normal placeholder:tracking-normal placeholder:text-gray-400 focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest"
          />
          <button
            type="submit"
            disabled={joining || !code.trim()}
            className="primary shrink-0"
          >
            {joining ? t("Đang gửi yêu cầu…", "Submitting…") : t("Tham gia lớp", "Join class")}
          </button>
        </div>

        {joinError && (
          <div role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">{t("Không thể tham gia lớp", "Could not join class")}</p>
            <p className="mt-0.5">{joinError}</p>
          </div>
        )}

        {joinSuccess && (
          <div role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            <p className="font-semibold">{t("Thành công!", "Success!")}</p>
            <p className="mt-0.5">{joinSuccess}</p>
          </div>
        )}
      </form></div>

      {/* Action error display */}
      {actionError && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">{t("Thao tác thất bại", "Action failed")}</p>
          <p className="mt-0.5">{actionError}</p>
        </div>
      )}

      {/* Memberships list */}
      <div>
        {expanded && <p className="text-sm font-bold uppercase tracking-wider text-ink-muted mb-3">
          {t("Danh sách lớp đã gửi yêu cầu", "Your Enrolled Classes")}
        </p>}

        {loading ? (
          <LoadingState label={t("Đang tải lớp học…", "Loading classes…")} />
        ) : loadError ? (
          <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
            <p className="font-semibold">{t("Không thể tải danh sách lớp", "Could not load class list")}</p>
            <p className="mt-1">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadMemberships()}
              className="mt-3 secondary text-xs"
            >
              {t("Thử lại", "Try again")}
            </button>
          </div>
        ) : memberships.length === 0 && expanded ? (
          <div className="flex flex-col items-center justify-center rounded-xl bg-canvas p-8 text-center border border-dashed border-gray-200">
            <span aria-hidden="true" className="text-3xl mb-2"><AppIcon name="book" size={40} /></span>
            <p className="font-semibold text-sm">{t("Chưa tham gia lớp học nào", "No classes joined yet")}</p>
            <p className="mt-1 text-xs text-ink-muted max-w-sm">
              {t(
                "Bạn chưa có yêu cầu vào lớp nào. Hãy nhập mã mời do giáo viên cung cấp ở khung phía trên.",
                "You haven't requested to join any class yet. Enter an invite code from your teacher above."
              )}
            </p>
          </div>
        ) : (
          <div className="content-card-grid" role="list">
            {visibleMemberships.map((m) => (
              <div
                key={m.id}
                role="listitem"
                className="content-card class-card"
              >
                <div className="content-card-body">
                  <div className="content-card-header">
                    <span className="badge bg-lavender font-mono text-[11px] font-bold text-forest">
                      {t("Mã", "Code")}: {m.classCode}
                    </span>
                    <StatusBadge status={m.status} />
                  </div>
                  <h3 className="content-card-title mt-4">{m.className}</h3>
                  <p className="content-card-description">
                    {m.status === "approved" &&
                      t(
                        "Bạn đã là thành viên chính thức. Bạn có quyền xem bài học và nghe audio riêng của lớp.",
                        "You are an active member. You have access to class lessons and private audio."
                      )}
                    {m.status === "pending" &&
                      t(
                        "Đang chờ giáo viên phê duyệt. Nội dung bài học riêng sẽ mở khi được duyệt.",
                        "Waiting for teacher approval. Exclusive content will open once approved."
                      )}
                    {m.status === "rejected" &&
                      t(
                        "Giáo viên đã từ chối yêu cầu tham gia. Bạn có thể gửi lại yêu cầu nếu có nhầm lẫn.",
                        "Teacher rejected your join request. You can re-apply if this was a mistake."
                      )}
                    {m.status === "revoked" &&
                      t(
                        "Quyền thành viên đã bị thu hồi. Toàn bộ điểm và tiến độ cá nhân của bạn vẫn được giữ nguyên.",
                        "Membership access was revoked. Your personal scores and history remain intact."
                      )}
                    {m.status === "left" &&
                      t(
                        "Bạn đã rời khỏi lớp học này. Toàn bộ điểm và tiến độ cá nhân của bạn vẫn được giữ nguyên.",
                        "You left this class. Your personal scores and history remain intact."
                      )}
                  </p>
                  {m.status === "approved" && (
                    <div className="mt-2 text-xs font-medium text-forest flex items-center gap-1.5">
                      <span>↓</span>
                      <span>{t("Xem Thử thách tuần và Bài tập mở của lớp ở khu vực bên dưới", "View Weekly Challenges and Open Activities below")}</span>
                    </div>
                  )}
                </div>

                {expanded && <div className="content-card-footer content-card-actions">
                  {/* Actions for pending / approved */}
                  {(m.status === "approved" || m.status === "pending") && (
                    <>
                      {confirmLeaveId === m.classId ? (
                        <div className="flex items-center gap-2 bg-red-50 p-2 rounded-xl border border-red-200">
                          <span className="text-xs text-red-800 font-semibold">
                            {t("Rời lớp?", "Leave?")}
                          </span>
                          <button
                            type="button"
                            disabled={leavingId === m.classId}
                            onClick={() => void handleLeave(m.classId)}
                            className="min-h-9 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            {leavingId === m.classId
                              ? t("Đang rời…", "Leaving…")
                              : t("Xác nhận", "Confirm")}
                          </button>
                          <button
                            type="button"
                            disabled={leavingId === m.classId}
                            onClick={() => setConfirmLeaveId(null)}
                            className="min-h-9 px-3 rounded-lg bg-white text-ink text-xs font-semibold hover:bg-gray-100"
                          >
                            {t("Hủy", "Cancel")}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmLeaveId(m.classId)}
                          className="secondary min-h-10 text-xs text-red-700 hover:bg-red-50"
                        >
                          {t("Rời lớp", "Leave class")}
                        </button>
                      )}
                    </>
                  )}

                  {/* Actions for rejected / revoked / left */}
                  {(m.status === "rejected" ||
                    m.status === "revoked" ||
                    m.status === "left") && (
                    <button
                      type="button"
                      disabled={joining}
                      onClick={() => void handleReapply(m.classCode)}
                      className="primary min-h-10 text-xs"
                    >
                      {t("Tham gia lại", "Re-apply")}
                    </button>
                  )}
                </div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
