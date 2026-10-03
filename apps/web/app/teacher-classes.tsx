"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import {
  createClass,
  decideMembership,
  fetchClassMembers,
  fetchTeacherClasses,
  formatClassError,
  type ClassMember,
  type MembershipStatus,
  type TeacherClass,
} from "./classes-api";

function MemberStatusBadge({ status }: { status: MembershipStatus }) {
  const { t } = useUi();
  switch (status) {
    case "approved":
      return (
        <span className="badge bg-mint text-forest font-medium">
          <span aria-hidden="true"><AppIcon name="check" size={20} /></span>
          {t("Đã duyệt", "Approved")}
        </span>
      );
    case "pending":
      return (
        <span className="badge bg-[#fef3c7] text-[#92400e] font-medium">
          <span aria-hidden="true"><AppIcon name="clock" size={20} /></span>
          {t("Chờ duyệt", "Pending")}
        </span>
      );
    case "rejected":
      return (
        <span className="badge bg-[#fee2e2] text-[#991b1b] font-medium">
          <span aria-hidden="true"><AppIcon name="close" size={20} /></span>
          {t("Đã từ chối", "Rejected")}
        </span>
      );
    case "revoked":
      return (
        <span className="badge bg-[#ffedd5] text-[#9a3412] font-medium">
          <span aria-hidden="true">⊘</span>
          {t("Đã thu hồi", "Revoked")}
        </span>
      );
    case "left":
      return (
        <span className="badge bg-[#f3f4f6] text-[#4b5563] font-medium">
          <span aria-hidden="true">↩</span>
          {t("Đã rời lớp", "Left")}
        </span>
      );
  }
}

export function TeacherClassesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Create class form state
  const [className, setClassName] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  // Selected class for member management
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState("");
  const [memberFilter, setMemberFilter] = useState<"all" | "pending" | "approved">("all");
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setLoadError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const list = await fetchTeacherClasses(token);
      setClasses(list);
    } catch (err: any) {
      setLoadError(
        formatClassError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setLoading(false);
    }
  }, [userId, getToken, locale]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const loadMembers = useCallback(
    async (classId: string) => {
      setMembersLoading(true);
      setMembersError("");
      setActionError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("AUTH_REQUIRED");
        const list = await fetchClassMembers(token, classId);
        setMembers(list);
      } catch (err: any) {
        setMembersError(
          formatClassError(err?.code || "ERROR", err?.message || "", locale)
        );
      } finally {
        setMembersLoading(false);
      }
    },
    [getToken, locale]
  );

  function handleSelectClass(classId: string) {
    if (selectedClassId === classId) {
      setSelectedClassId(null);
      setMembers([]);
    } else {
      setSelectedClassId(classId);
      void loadMembers(classId);
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    if (!className.trim()) return;

    setCreating(true);
    setCreateError("");
    setCreateSuccess("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const created = await createClass(token, className, customCode);
      setClassName("");
      setCustomCode("");
      setCreateSuccess(
        t(
          `Đã tạo lớp '${created.name}' thành công! Mã lớp: ${created.code}`,
          `Class '${created.name}' created successfully! Code: ${created.code}`
        )
      );
      await loadClasses();
      // Auto select the new class
      setSelectedClassId(created.id);
      void loadMembers(created.id);
    } catch (err: any) {
      setCreateError(
        formatClassError(
          err?.code === "CONFLICT" ? "CLASS_CODE_EXISTS" : err?.code || "ERROR",
          err?.message || "",
          locale
        )
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleDecide(
    memberId: string,
    decision: "approved" | "rejected" | "revoked"
  ) {
    if (!selectedClassId) return;
    setUpdatingMemberId(memberId);
    setActionError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      await decideMembership(token, selectedClassId, memberId, decision);

      // Refresh members list
      await loadMembers(selectedClassId);
      // Refresh teacher classes to update counts
      await loadClasses();
    } catch (err: any) {
      setActionError(
        formatClassError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setUpdatingMemberId(null);
    }
  }

  function handleCopy(code: string) {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  }

  const selectedClass = classes.find((c) => c.id === selectedClassId);

  const filteredMembers = members.filter((m) => {
    if (memberFilter === "pending") return m.status === "pending";
    if (memberFilter === "approved") return m.status === "approved";
    return true;
  });

  return (
    <div className="space-y-8">
      {/* Create class form */}
      <section
        aria-labelledby="create-class-title"
        className="surface p-4 sm:p-6"
      >
        <span className="badge bg-mint text-forest mb-2">
          {t("Tạo lớp mới", "New Class")}
        </span>
        <h2 id="create-class-title" className="text-xl font-bold tracking-tight">
          {t("Tạo lớp học cho học sinh", "Create a class for students")}
        </h2>
        <p className="mt-1 text-sm text-ink-muted leading-6">
          {t(
            "Tạo lớp học để cấp mã tham gia cho học sinh. Học sinh cần mã mời này để gửi yêu cầu tham gia lớp của bạn.",
            "Create a class to issue invite codes. Students use this code to request enrollment in your class."
          )}
        </p>

        <form onSubmit={handleCreateClass} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="teacher-class-name"
                className="block text-xs font-bold uppercase tracking-wider text-forest"
              >
                {t("Tên lớp học *", "Class name *")}
              </label>
              <input
                id="teacher-class-name"
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder={t("VD: HSK 1 Cơ Bản - Khóa K12", "e.g. HSK 1 Beginner - Class K12")}
                maxLength={100}
                required
                disabled={creating}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold placeholder:font-normal placeholder:text-gray-400 focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest"
              />
            </div>
            <div>
              <label
                htmlFor="teacher-custom-code"
                className="block text-xs font-bold uppercase tracking-wider text-forest"
              >
                {t("Mã lớp tùy chọn (4-16 ký tự)", "Optional custom code (4-16 chars)")}
              </label>
              <input
                id="teacher-custom-code"
                type="text"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                placeholder={t("Để trống để tự tạo mã ngẫu nhiên", "Leave blank for auto 6-char code")}
                maxLength={16}
                disabled={creating}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold tracking-wider placeholder:font-normal placeholder:tracking-normal placeholder:text-gray-400 focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="submit"
              disabled={creating || !className.trim()}
              className="primary"
            >
              {creating ? t("Đang tạo lớp…", "Creating…") : t("Tạo lớp học", "Create class")}
            </button>
            <p className="text-xs text-ink-muted">
              {t(
                "Mã lớp không phân biệt chữ hoa/thường khi học sinh nhập.",
                "Class codes are case-insensitive when students enter them."
              )}
            </p>
          </div>

          {createError && (
            <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              <p className="font-semibold">{t("Không thể tạo lớp", "Could not create class")}</p>
              <p className="mt-0.5">{createError}</p>
            </div>
          )}

          {createSuccess && (
            <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
              <p className="font-semibold">{t("Thành công!", "Success!")}</p>
              <p className="mt-0.5">{createSuccess}</p>
            </div>
          )}
        </form>
      </section>

      {/* Classes list */}
      <section
        aria-labelledby="teacher-classes-list-title"
        className="surface p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 id="teacher-classes-list-title" className="text-xl font-bold tracking-tight">
              {t("Danh sách lớp học của bạn", "Your Classes")}
            </h2>
            <p className="text-sm text-ink-muted mt-1">
              {t(
                "Chọn lớp để xem danh sách học sinh và duyệt yêu cầu tham gia.",
                "Select a class to view enrolled students and manage join requests."
              )}
            </p>
          </div>
          <span className="badge bg-lavender font-semibold text-forest">
            {classes.length} {t("lớp học", "classes")}
          </span>
        </div>

        {loading ? (
          <LoadingState label={t("Đang tải lớp học…", "Loading classes…")} />
        ) : loadError ? (
          <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
            <p className="font-semibold">{t("Không thể tải danh sách lớp", "Could not load classes")}</p>
            <p className="mt-1">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadClasses()}
              className="mt-3 secondary text-xs"
            >
              {t("Thử lại", "Try again")}
            </button>
          </div>
        ) : classes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl bg-canvas p-8 text-center border border-dashed border-gray-200">
            <span aria-hidden="true" className="text-3xl mb-2"><AppIcon name="academy" size={40} /></span>
            <p className="font-semibold text-sm">{t("Chưa có lớp học nào", "No classes created yet")}</p>
            <p className="mt-1 text-xs text-ink-muted max-w-sm">
              {t(
                "Hãy tạo lớp học đầu tiên ở biểu mẫu phía trên để cấp mã mời cho học sinh của bạn.",
                "Create your first class using the form above to get an invite code for students."
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-4" role="list">
            {classes.map((cls) => {
              const isSelected = selectedClassId === cls.id;
              return (
                <div
                  key={cls.id}
                  role="listitem"
                  className={`rounded-xl border p-5 transition-all ${
                    isSelected
                      ? "border-forest bg-mint/10 shadow-sm"
                      : "border-gray-200 bg-canvas hover:border-gray-300"
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-lg text-ink">{cls.name}</h3>
                        <span className="badge bg-mint text-forest font-mono text-xs font-bold">
                          {cls.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(cls.code)}
                          className="min-h-7 px-2.5 rounded-md bg-white border border-gray-200 text-[11px] font-semibold text-forest hover:bg-gray-50 transition-colors"
                          aria-label={t(`Sao chép mã ${cls.code}`, `Copy code ${cls.code}`)}
                        >
                          <AppIcon name={copiedCode === cls.code ? "check" : "clipboard"} size={20} />{" "}
                          {copiedCode === cls.code
                            ? t("Đã sao chép!", "Copied!")
                            : t("Sao chép mã", "Copy code")}
                        </button>
                        <span className="badge bg-emerald-100 text-emerald-800 text-[10px] uppercase">
                          {cls.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                        <span className="inline-flex items-center gap-1 font-semibold text-forest">
                          <span className="size-2 rounded-full bg-forest" />
                          {cls.approvedCount} {t("học sinh đã duyệt", "approved students")}
                        </span>
                        {cls.pendingCount > 0 ? (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
                            <span className="size-2 rounded-full bg-amber-500 animate-pulse" />
                            {cls.pendingCount} {t("chờ phê duyệt", "pending approval")}
                          </span>
                        ) : (
                          <span>0 {t("chờ duyệt", "pending")}</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectClass(cls.id)}
                      className={isSelected ? "primary shrink-0" : "secondary shrink-0"}
                      aria-expanded={isSelected}
                    >
                      {isSelected
                        ? t("Đóng danh sách thành viên", "Close members list")
                        : cls.pendingCount > 0
                        ? t(`Duyệt học sinh (${cls.pendingCount} chờ)`, `Manage members (${cls.pendingCount} pending)`)
                        : t("Quản lý học sinh", "Manage members")}
                    </button>
                  </div>

                  {/* Inline member management block */}
                  {isSelected && (
                    <div
                      aria-labelledby={`class-members-title-${cls.id}`}
                      className="mt-5 border-t border-forest/20 pt-5 space-y-4"
                    >
                      <div className="flex flex-col justify-between gap-4 border-b border-forest/10 pb-4 sm:flex-row sm:items-center">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="badge bg-mint text-forest font-semibold">{t("Quản lý học sinh", "Manage Members")}</span>
                            <span className="badge bg-lavender font-mono text-forest font-bold">{cls.code}</span>
                          </div>
                          <h4 id={`class-members-title-${cls.id}`} className="mt-1.5 text-lg font-bold tracking-tight text-ink">
                            {cls.name}
                          </h4>
                          <p className="text-xs text-ink-muted mt-0.5">
                            {t(
                              "Phê duyệt học sinh để cấp quyền truy cập bài học và audio riêng của lớp. Có thể thu hồi hoặc phê duyệt lại bất kỳ lúc nào.",
                              "Approve students to grant access to class lessons and audio. You can revoke or re-approve anytime."
                            )}
                          </p>
                        </div>

                        {/* Filter buttons & Close */}
                        <div className="flex flex-wrap items-center gap-2">
                          <div
                            role="group"
                            aria-label={t("Lọc danh sách học sinh", "Filter members list")}
                            className="flex flex-wrap gap-1 rounded-xl bg-lavender/60 p-1 shrink-0"
                          >
                            {(
                              [
                                ["all", t("Tất cả", "All"), members.length],
                                [
                                  "pending",
                                  t("Chờ duyệt", "Pending"),
                                  members.filter((m) => m.status === "pending").length,
                                ],
                                [
                                  "approved",
                                  t("Đã duyệt", "Approved"),
                                  members.filter((m) => m.status === "approved").length,
                                ],
                              ] as const
                            ).map(([filterKey, label, count]) => (
                              <button
                                key={filterKey}
                                type="button"
                                onClick={() => setMemberFilter(filterKey)}
                                aria-pressed={memberFilter === filterKey}
                                className={`min-h-8 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                                  memberFilter === filterKey
                                    ? "bg-white text-forest shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                }`}
                              >
                                {label} ({count})
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClassId(null);
                              setMembers([]);
                            }}
                            className="secondary min-h-8 px-2.5 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink hover:bg-white inline-flex items-center gap-1 active:scale-[0.98]"
                            aria-label={t("Đóng danh sách học sinh", "Close student list")}
                          >
                            ✕ {t("Đóng", "Close")}
                          </button>
                        </div>
                      </div>

                      {actionError && (
                        <div role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                          <p className="font-semibold">{t("Thao tác thất bại", "Action failed")}</p>
                          <p className="mt-0.5">{actionError}</p>
                        </div>
                      )}

                      <div>
                        {membersLoading ? (
                          <LoadingState label={t("Đang tải thành viên…", "Loading members…")} />
                        ) : membersError ? (
                          <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
                            <p className="font-semibold">{t("Không thể tải danh sách học sinh", "Could not load member list")}</p>
                            <p className="mt-1">{membersError}</p>
                            <button
                              type="button"
                              onClick={() => void loadMembers(cls.id)}
                              className="mt-3 secondary text-xs"
                            >
                              {t("Thử lại", "Try again")}
                            </button>
                          </div>
                        ) : filteredMembers.length === 0 ? (
                          <div className="flex flex-col items-center justify-center rounded-xl bg-canvas p-6 text-center border border-dashed border-gray-200">
                            <span aria-hidden="true" className="text-3xl mb-2"><AppIcon name="users" size={36} /></span>
                            <p className="font-semibold text-sm">
                              {memberFilter === "pending"
                                ? t("Không có học sinh nào chờ duyệt", "No pending requests")
                                : memberFilter === "approved"
                                ? t("Chưa có học sinh nào được duyệt", "No approved members yet")
                                : t("Lớp này chưa có yêu cầu tham gia nào", "No student requests for this class yet")}
                            </p>
                            <p className="mt-1 text-xs text-ink-muted max-w-sm">
                              {t(
                                `Hãy chia sẻ mã lớp ${cls.code} cho học sinh để các em nhập mã và tham gia lớp học.`,
                                `Share invite code ${cls.code} with your students so they can join.`
                              )}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3" role="list">
                            {filteredMembers.map((member) => (
                              <div
                                key={member.id}
                                role="listitem"
                                className="flex flex-col justify-between gap-3 rounded-xl border border-gray-100 bg-white p-3.5 transition-all hover:shadow-xs sm:flex-row sm:items-center"
                              >
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-sm text-ink">
                                      {member.displayName || member.userId}
                                    </span>
                                    <span className="badge bg-lavender text-xs uppercase font-mono text-ink-muted">
                                      {member.locale}
                                    </span>
                                    <MemberStatusBadge status={member.status} />
                                  </div>
                                  <p className="text-xs text-ink-muted">
                                    ID: <code className="font-mono text-[11px]">{member.userId}</code>
                                    {member.statusHistory?.length > 0 && (
                                      <span className="ml-2">
                                        · {t("Cập nhật lần cuối:", "Last updated:")}{" "}
                                        {new Date(
                                          member.statusHistory[member.statusHistory.length - 1]!.changedAt
                                        ).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US")}
                                      </span>
                                    )}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {member.status === "pending" && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={updatingMemberId === member.id}
                                        onClick={() => void handleDecide(member.id, "approved")}
                                        className="primary min-h-9 text-xs px-3"
                                      >
                                        {updatingMemberId !== member.id && <AppIcon name="check" size={20} />}
                                        {updatingMemberId === member.id
                                          ? t("Đang xử lý…", "Processing…")
                                          : t("Phê duyệt", "Approve")}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={updatingMemberId === member.id}
                                        onClick={() => void handleDecide(member.id, "rejected")}
                                        className="secondary min-h-9 text-xs px-3 text-red-700 hover:bg-red-50"
                                      >
                                        {updatingMemberId !== member.id && <AppIcon name="close" size={20} />}
                                        {updatingMemberId === member.id
                                          ? t("Đang xử lý…", "Processing…")
                                          : t("Từ chối", "Reject")}
                                      </button>
                                    </>
                                  )}

                                  {member.status === "approved" && (
                                    <button
                                      type="button"
                                      disabled={updatingMemberId === member.id}
                                      onClick={() => void handleDecide(member.id, "revoked")}
                                      className="secondary min-h-9 text-xs px-3 text-red-700 hover:bg-red-50"
                                    >
                                      {updatingMemberId === member.id
                                        ? t("Đang xử lý…", "Processing…")
                                        : t("Thu hồi quyền", "Revoke access")}
                                    </button>
                                  )}

                                  {(member.status === "rejected" || member.status === "revoked") && (
                                    <button
                                      type="button"
                                      disabled={updatingMemberId === member.id}
                                      onClick={() => void handleDecide(member.id, "approved")}
                                      className="primary min-h-9 text-xs px-3"
                                    >
                                      {updatingMemberId === member.id
                                        ? t("Đang xử lý…", "Processing…")
                                        : t("Phê duyệt lại", "Re-approve")}
                                    </button>
                                  )}

                                  {member.status === "left" && (
                                    <span className="text-xs text-ink-muted italic">
                                      {t("Học sinh đã rời lớp", "Student left the class")}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
