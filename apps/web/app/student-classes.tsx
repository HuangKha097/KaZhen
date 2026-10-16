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

import { Modal } from "./ui/modal";

function StatusBadge({ status }: { status: MembershipStatus }) {
  const { t } = useUi();
  switch (status) {
    case "approved":
      return (
        <span className="badge bg-mint text-forest font-medium">
          <span aria-hidden="true"><AppIcon name="check" size={18} /></span>
          {t("Đã duyệt · Thành viên", "Approved · Member")}
        </span>
      );
    case "pending":
      return (
        <span className="badge bg-[#fef3c7] text-[#92400e] font-medium">
          <span aria-hidden="true"><AppIcon name="clock" size={18} /></span>
          {t("Đang chờ duyệt", "Pending approval")}
        </span>
      );
    case "rejected":
      return (
        <span className="badge bg-[#fee2e2] text-[#991b1b] font-medium">
          <span aria-hidden="true"><AppIcon name="close" size={18} /></span>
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
  const { t, locale, state: authState } = useUi();

  const [memberships, setMemberships] = useState<StudentMembership[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "approved" | "pending">("all");

  // Join Class Popup Modal state
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [joinSuccess, setJoinSuccess] = useState("");

  // Leave Class Confirmation Modal state
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [confirmLeaveMembership, setConfirmLeaveMembership] = useState<StudentMembership | null>(null);
  const [actionError, setActionError] = useState("");

  const safeMemberships = Array.isArray(memberships) ? memberships : [];
  const approvedCount = safeMemberships.filter((m) => m.status === "approved").length;
  const pendingCount = safeMemberships.filter((m) => m.status === "pending").length;

  const visibleMemberships = safeMemberships.filter((m) => {
    if (statusFilter === "approved") return m.status === "approved";
    if (statusFilter === "pending") return m.status === "pending";
    return true;
  });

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
      setConfirmLeaveMembership(null);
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
        className="surface p-5 sm:p-6"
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
      className="space-y-5 surface p-5 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge bg-mint text-forest font-bold">
              <AppIcon name="academy" size={16} />
              {t("Lớp học của bạn", "Your Classes")}
            </span>
            <span className="badge bg-lavender text-ink-muted">
              {approvedCount} {t("đã duyệt", "approved")}
            </span>
            {pendingCount > 0 && (
              <span className="badge bg-[#fef3c7] text-[#92400e]">
                {pendingCount} {t("chờ duyệt", "pending")}
              </span>
            )}
          </div>
          <h2 id="classes-title" className="mt-2 text-lg sm:text-xl font-bold tracking-tight text-ink">
            {t("Lớp học & Trạng thái thành viên", "Classes & Membership Status")}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            {t(
              "Quản lý các lớp học bạn đã tham gia hoặc nhập mã mời 6 ký tự từ giáo viên để vào lớp mới.",
              "Manage your enrolled classes or enter a 6-character invite code from your teacher to join a new class."
            )}
          </p>
        </div>
        <button
          type="button"
          className="primary shrink-0 text-xs sm:text-sm"
          onClick={() => {
            setJoinError("");
            setJoinSuccess("");
            setJoinModalOpen(true);
          }}
        >
          <span aria-hidden="true">+</span>
          <span>{t("Tham gia lớp bằng mã mời", "Join Class by Code")}</span>
        </button>
      </div>

      {/* Filter pills if user has memberships */}
      {safeMemberships.length > 0 && (
        <div className="ux-filter-pills" role="group" aria-label={t("Lọc trạng thái lớp học", "Filter class status")}>
          <button
            type="button"
            aria-pressed={statusFilter === "all"}
            onClick={() => setStatusFilter("all")}
            className="ux-pill"
          >
            {t("Tất cả", "All")} ({safeMemberships.length})
          </button>
          <button
            type="button"
            aria-pressed={statusFilter === "approved"}
            onClick={() => setStatusFilter("approved")}
            className="ux-pill"
          >
            {t("Đã duyệt", "Approved")} ({approvedCount})
          </button>
          {pendingCount > 0 && (
            <button
              type="button"
              aria-pressed={statusFilter === "pending"}
              onClick={() => setStatusFilter("pending")}
              className="ux-pill"
            >
              {t("Chờ duyệt", "Pending")} ({pendingCount})
            </button>
          )}
        </div>
      )}

      {/* Global status notices */}
      {joinSuccess && !joinModalOpen && (
        <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs sm:text-sm text-emerald-900 flex items-center justify-between gap-3">
          <div>
            <p className="font-bold">{t("Gửi yêu cầu thành công!", "Request submitted!")}</p>
            <p className="mt-0.5">{joinSuccess}</p>
          </div>
          <button type="button" onClick={() => setJoinSuccess("")} className="secondary min-h-8 px-2.5 text-xs">
            {t("Đóng", "Dismiss")}
          </button>
        </div>
      )}

      {actionError && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs sm:text-sm text-red-800">
          <p className="font-semibold">{t("Thao tác thất bại", "Action failed")}</p>
          <p className="mt-0.5">{actionError}</p>
        </div>
      )}

      {/* Memberships list */}
      <div>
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
        ) : safeMemberships.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl bg-canvas p-8 text-center border border-dashed border-line">
            <span aria-hidden="true" className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-peach/70 text-forest">
              <AppIcon name="academy" size={32} />
            </span>
            <p className="font-bold text-base text-ink">{t("Chưa tham gia lớp học nào", "No classes joined yet")}</p>
            <p className="mt-1 text-xs sm:text-sm text-ink-muted max-w-md leading-relaxed">
              {t(
                "Hãy nhập mã lớp 6 ký tự do giáo viên cung cấp để mở khóa bài học riêng, thử thách tuần và bài tập Nói/Viết.",
                "Enter the 6-character class code provided by your teacher to unlock private lessons, weekly challenges, and Speaking/Writing assignments."
              )}
            </p>
            <button
              type="button"
              onClick={() => setJoinModalOpen(true)}
              className="primary mt-4 text-xs"
            >
              <span aria-hidden="true">+</span>
              <span>{t("Nhập mã tham gia lớp ngay", "Enter Class Invite Code")}</span>
            </button>
          </div>
        ) : visibleMemberships.length === 0 ? (
          <div className="rounded-2xl bg-canvas p-6 text-center text-xs sm:text-sm text-ink-muted">
            {t("Không có lớp học nào ở trạng thái đã chọn.", "No classes match the selected status filter.")}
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
                  <h3 className="content-card-title mt-3">{m.className}</h3>
                  <p className="content-card-description">
                    {m.status === "approved" &&
                      t(
                        "Bạn đã là thành viên chính thức. Bạn có quyền xem bài học, làm thử thách tuần và nộp bài tập mở của lớp.",
                        "You are an active member with access to class lessons, weekly challenges, and open assignments."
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
                </div>

                <div className="content-card-footer content-card-actions">
                  {m.status === "approved" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <a href="#weekly-challenges" className="secondary min-h-10 px-3 text-xs font-bold inline-flex items-center gap-1.5">
                        <AppIcon name="trophy" size={15} />
                        <span>{t("Thử thách tuần", "Challenge")}</span>
                      </a>
                      <a href="#open-activities" className="secondary min-h-10 px-3 text-xs font-bold inline-flex items-center gap-1.5">
                        <AppIcon name="edit" size={15} />
                        <span>{t("Bài Nói/Viết", "Assignments")}</span>
                      </a>
                    </div>
                  )}

                  {(m.status === "approved" || m.status === "pending") && (
                    <button
                      type="button"
                      onClick={() => setConfirmLeaveMembership(m)}
                      className="secondary min-h-10 px-3 text-xs text-red-700 hover:bg-red-50 ml-auto"
                    >
                      {t("Rời lớp", "Leave class")}
                    </button>
                  )}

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
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Join Class Popup Modal */}
      <Modal
        open={joinModalOpen}
        onOpenChange={setJoinModalOpen}
        title={t("Tham gia lớp học mới", "Join a Class")}
        subtitle={t("Nhập mã mời 6 ký tự từ giáo viên của bạn (BR-03)", "Enter the 6-character invite code from your teacher (BR-03)")}
        closeLabel={t("Đóng", "Close")}
      >
        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label htmlFor="class-code-input" className="block text-xs font-bold uppercase tracking-wider text-forest">
              {t("Mã mời lớp học", "Class Invite Code")} *
            </label>
            <input
              id="class-code-input"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder={t("VD: HSK101", "e.g. HSK101")}
              maxLength={16}
              disabled={joining}
              autoFocus
              className="mt-2 min-h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base font-extrabold tracking-widest uppercase text-ink placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-muted/60 focus:border-forest focus:bg-white focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-ink-muted">
              {t(
                "Sau khi gửi mã, giáo viên phụ trách lớp sẽ phê duyệt yêu cầu để mở khóa học liệu riêng của lớp.",
                "Once submitted, the class teacher will approve your request to unlock private class materials."
              )}
            </p>
          </div>

          {joinError && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-800">
              <p className="font-bold">{t("Không thể tham gia lớp", "Could not join class")}</p>
              <p className="mt-0.5">{joinError}</p>
            </div>
          )}

          {joinSuccess && (
            <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900">
              <p className="font-bold">{t("Thành công!", "Success!")}</p>
              <p className="mt-0.5">{joinSuccess}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-line">
            <button
              type="button"
              onClick={() => setJoinModalOpen(false)}
              className="secondary text-xs px-4"
            >
              {t("Đóng", "Close")}
            </button>
            <button
              type="submit"
              disabled={joining || !code.trim()}
              className="primary text-xs px-5"
            >
              {joining ? t("Đang gửi yêu cầu…", "Submitting…") : t("Gửi yêu cầu tham gia", "Send Join Request")}
            </button>
          </div>
        </form>
      </Modal>

      {/* Leave Class Confirmation Modal */}
      <Modal
        open={Boolean(confirmLeaveMembership)}
        onOpenChange={(open) => { if (!open) setConfirmLeaveMembership(null); }}
        title={t("Xác nhận rời lớp học", "Confirm Leaving Class")}
        subtitle={confirmLeaveMembership ? `${confirmLeaveMembership.className} (${confirmLeaveMembership.classCode})` : undefined}
        closeLabel={t("Đóng", "Close")}
      >
        {confirmLeaveMembership && (
          <div className="space-y-4 text-xs sm:text-sm text-ink leading-relaxed">
            <p>
              {t(
                `Bạn có chắc chắn muốn rời khỏi lớp "${confirmLeaveMembership.className}" không?`,
                `Are you sure you want to leave "${confirmLeaveMembership.className}"?`
              )}
            </p>
            <div className="rounded-xl border border-line bg-canvas p-3.5 text-xs text-ink-muted">
              <strong className="text-forest block mb-1">
                {t("Bảo lưu thành tích cá nhân (BR-04):", "Personal History Preservation (BR-04):")}
              </strong>
              {t(
                "Toàn bộ EXP, chuỗi ngày học (Streak) và lịch sử điểm số của bạn vẫn được giữ nguyên. Tuy nhiên, bạn sẽ không còn quyền truy cập vào bài học riêng hoặc thử thách tuần của lớp này.",
                "All your EXP, learning streak, and personal score history remain safely preserved. However, you will lose access to this class's private lessons and weekly challenges."
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-line">
              <button
                type="button"
                disabled={Boolean(leavingId)}
                onClick={() => setConfirmLeaveMembership(null)}
                className="secondary text-xs px-4"
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                type="button"
                disabled={Boolean(leavingId)}
                onClick={() => void handleLeave(confirmLeaveMembership.classId)}
                className="min-h-10 rounded-xl bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-700 transition-colors"
              >
                {leavingId === confirmLeaveMembership.classId
                  ? t("Đang rời lớp…", "Leaving…")
                  : t("Xác nhận rời lớp", "Confirm Leave")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
