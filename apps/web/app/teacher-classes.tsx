"use client";

import { classFormSchema } from "./form-validation";
import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadingState } from "./ui/loading-state";
import { TeacherBreadcrumb, TeacherScreen, useTeacherRoute, useTeacherLeaveGuard } from "./teacher/workspace-route";
import { useUi } from "./ui-provider";
import {
  createClass,
  decideMembership,
  fetchClassMembers,
  fetchTeacherClasses,
  fetchTeacherQuota,
  formatClassError,
  type ClassMember,
  type MembershipStatus,
  type TeacherClass,
  type TeacherClassQuota,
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
          <span aria-hidden="true"><AppIcon name="back" size={16} /></span>
          {t("Đã rời lớp", "Left")}
        </span>
      );
  }
}

export function TeacherClassesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [quota, setQuota] = useState<TeacherClassQuota | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Create class modal & form state
  const route = useTeacherRoute();
  const navigateClassForm = (open: boolean) => route.go(open ? "new" : "");
  const [className, setClassName] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  // Selected class for member management modal
  const selectedClassId = route.screen === "members" ? route.record : null;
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
      const [list, nextQuota] = await Promise.all([
        fetchTeacherClasses(token),
        fetchTeacherQuota(token).catch(() => null),
      ]);
      setClasses(list);
      if (nextQuota) setQuota(nextQuota);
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

  const memberRequest = useRef(0);
  const loadMembers = useCallback(
    async (classId: string) => {
      const request = ++memberRequest.current;
      setMembersLoading(true);
      setMembersError("");
      setActionError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("AUTH_REQUIRED");
        const list = await fetchClassMembers(token, classId);
        if (request === memberRequest.current) setMembers(list);
      } catch (err: any) {
        if (request !== memberRequest.current) return;
        setMembersError(
          formatClassError(err?.code || "ERROR", err?.message || "", locale)
        );
      } finally {
        if (request === memberRequest.current) setMembersLoading(false);
      }
    },
    [getToken, locale]
  );

  const ownsClass = classes.some(c => c.id === selectedClassId);
  useEffect(() => {
    setMembers([]);
    if (selectedClassId && ownsClass) void loadMembers(selectedClassId);
    return () => { memberRequest.current++; };
  }, [selectedClassId, loadMembers, ownsClass]);

  function handleSelectClass(classId: string) {
    setMemberFilter("all");
    route.go(classId + "/members");
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    const result = classFormSchema(t).safeParse({ name: className, code: customCode });
    if (!result.success) {
      setCreateError(result.error.issues[0].message);
      return;
    }

    setCreating(true);
    setCreateError("");
    setCreateSuccess("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const created = await createClass(token, result.data.name, result.data.code);
      setClassName("");
      setCustomCode("");
      route.go("", {}, true);
      setCreateSuccess(
        t(
          `Đã tạo lớp '${created.name}' thành công! Mã lớp: ${created.code}`,
          `Class '${created.name}' created successfully! Code: ${created.code}`
        )
      );
      await loadClasses();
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
  const totalPendingAcrossClasses = classes.reduce((sum, c) => sum + (c.pendingCount || 0), 0);
  const classLimitReached = Boolean(quota && quota.maxClasses !== null && !quota.canCreateClass);
  const selectedClassFull = Boolean(selectedClass?.isFull);

  useTeacherLeaveGuard(route.record === "new" && !!(className || customCode), creating || !!updatingMemberId);
  const filteredMembers = members.filter((m) => {
    if (memberFilter === "pending") return m.status === "pending";
    if (memberFilter === "approved") return m.status === "approved";
    return true;
  });

  return (
    <div className="space-y-6">
      <TeacherBreadcrumb name={selectedClass?.name}/>
      {route.record && !loading && ((selectedClassId && !selectedClass) || (route.record === "new" && classLimitReached)) && <p role="alert">{loadError || t("Không thể mở trang lớp học này.", "This class page is unavailable.")}</p>}
      {createSuccess && (
        <div
          role="status"
          className="rounded-2xl border border-forest/25 bg-mint/40 p-4 text-sm text-forest flex flex-wrap items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-2.5">
            <AppIcon name="check" size={20} />
            <span className="font-semibold">{createSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setCreateSuccess("")}
            className="text-xs font-bold underline"
          >
            {t("Đóng", "Dismiss")}
          </button>
        </div>
      )}

      {/* Classes list & Header */}
      <section
        aria-labelledby="teacher-classes-list-title"
        className="surface p-5 sm:p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="badge bg-mint text-forest">
                {t("Quản lý lớp học", "Class Management")}
              </span>
              <span className="badge bg-lavender font-semibold text-forest">
                {quota && quota.maxClasses !== null
                  ? t(`${quota.usedClasses}/${quota.maxClasses} lớp học`, `${quota.usedClasses}/${quota.maxClasses} classes`)
                  : `${classes.length} ${t("lớp học", "classes")}`}
              </span>
              {totalPendingAcrossClasses > 0 && (
                <span className="badge bg-amber-100 text-amber-900 font-bold">
                  {totalPendingAcrossClasses} {t("yêu cầu chờ duyệt", "pending requests")}
                </span>
              )}
            </div>
            <h2 id="teacher-classes-list-title" className="text-xl font-bold tracking-tight">
              {t("Danh sách lớp học của bạn", "Your Classes")}
            </h2>
            <p className="text-sm text-ink-muted mt-1">
              {t(
                "Cấp mã mời cho học sinh, quản lý danh sách thành viên và phê duyệt yêu cầu tham gia lớp.",
                "Share invite codes with students, manage members, and approve enrollment requests."
              )}
            </p>
          </div>

          <button
            type="button"
            disabled={classLimitReached}
            onClick={() => {
              setCreateError("");
              navigateClassForm(true);
            }}
            className="primary min-h-11 disabled:opacity-60"
          >
            <span aria-hidden="true" className="text-base font-bold"><AppIcon name="plus" size={16} /></span>
            {t("Tạo lớp học mới", "Create New Class")}
          </button>
        </div>

        {quota && quota.maxClasses !== null && (
          <div
            role="status"
            className={
              "flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs " +
              (classLimitReached
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-line bg-canvas text-ink-muted")
            }
          >
            <div className="space-y-0.5">
              <p className="font-bold text-ink">
                {t(
                  `Bạn đã sử dụng ${quota.usedClasses}/${quota.maxClasses} lớp học.`,
                  `You have used ${quota.usedClasses}/${quota.maxClasses} classes.`,
                )}
              </p>
              <p>
                {classLimitReached
                  ? t(
                      "Bạn đã đạt giới hạn số lớp học của gói Free. Nâng cấp Teacher Pro để mở rộng quy mô giảng dạy.",
                      "You have reached the Free plan class limit. Upgrade to Teacher Pro to expand your teaching scale.",
                    )
                  : t(
                      `Gói Free hỗ trợ tối đa ${quota.maxClasses} lớp học và ${quota.maxStudentsPerClass ?? 10} học viên/lớp.`,
                      `Free plan supports up to ${quota.maxClasses} classes and ${quota.maxStudentsPerClass ?? 10} students per class.`,
                    )}
              </p>
            </div>
            <Link href="/upgrade-plans" className="secondary min-h-9 px-3 text-xs font-bold shrink-0">
              {t("Nâng cấp Teacher Pro", "Upgrade to Teacher Pro")}
            </Link>
          </div>
        )}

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
                "Hãy tạo lớp học đầu tiên để cấp mã mời cho học sinh của bạn.",
                "Create your first class to get an invite code for students."
              )}
            </p>
            <button
              type="button"
              onClick={() => navigateClassForm(true)}
              className="mt-4 primary text-xs"
            >
              <AppIcon name="plus" size={16} /> {t("Tạo lớp học đầu tiên", "Create First Class")}
            </button>
          </div>
        ) : (
          <div className="content-card-grid" role="list">
            {classes.map((cls) => {
              const isSelected = selectedClassId === cls.id;
              return (
                <div
                  key={cls.id}
                  role="listitem"
                  className={`content-card class-card${isSelected ? " content-card--selected" : ""}`}
                >
                  <div className="content-card-layout">
                    <div className="content-card-body space-y-3">
                      <div className="content-card-header">
                        <span className="badge bg-mint text-forest font-mono text-xs font-bold">
                          {cls.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(cls.code)}
                          className="min-h-7 px-2.5 rounded-md bg-white border border-gray-200 text-[11px] font-semibold text-forest hover:bg-gray-50 transition-colors"
                          aria-label={t(`Sao chép mã ${cls.code}`, `Copy code ${cls.code}`)}
                        >
                          <AppIcon name={copiedCode === cls.code ? "check" : "clipboard"} size={18} />{" "}
                          {copiedCode === cls.code
                            ? t("Đã sao chép!", "Copied!")
                            : t("Sao chép mã", "Copy code")}
                        </button>
                        <span className="badge bg-emerald-100 text-emerald-800 text-[10px] uppercase">
                          {cls.status}
                        </span>
                      </div>

                      <h3 className="content-card-title">{cls.name}</h3>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                        <span className="inline-flex items-center gap-1 font-semibold text-forest">
                          <span className="size-2 rounded-full bg-forest" />
                          {cls.maxStudents !== null && cls.maxStudents !== undefined
                            ? `${cls.approvedCount}/${cls.maxStudents} ${t("học viên", "students")}`
                            : `${cls.approvedCount} ${t("học sinh đã duyệt", "approved students")}`}
                        </span>
                        {cls.isFull && (
                          <span className="badge bg-rose-100 text-rose-800 font-bold">
                            {t("Lớp đã đầy", "Class full")}
                          </span>
                        )}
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

                    <div className="content-card-footer content-card-actions">
                      <button
                        type="button"
                        onClick={() => handleSelectClass(cls.id)}
                        className="primary shrink-0"
                        aria-expanded={isSelected}
                      >
                        <AppIcon name="users" size={18} />
                        {cls.pendingCount > 0
                          ? t(`Duyệt học sinh (${cls.pendingCount} chờ)`, `Manage members (${cls.pendingCount} pending)`)
                          : t("Quản lý học sinh", "Manage members")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create class */}
      <TeacherScreen
        open={route.record === "new" && !loading && !classLimitReached}
        onOpenChange={navigateClassForm}
        title={t("Tạo lớp học", "Create a class")}
        subtitle={t(
          "Học sinh dùng mã mời để gửi yêu cầu vào lớp.",
          "Students use the invite code to request access."
        )}
        closeLabel={t("Đóng", "Close")}
      >
        <form noValidate onSubmit={handleCreateClass} className="space-y-4">
          <div>
            <label
              htmlFor="teacher-class-name"
              className="block text-sm font-semibold"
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
              className="input authoring-field mt-1.5"
            />
          </div>
          <details className="rounded-xl border border-line p-3" open={customCode.trim() || createError ? true : undefined}>
            <summary className="cursor-pointer text-sm font-semibold">{t("Dùng mã mời riêng", "Use a custom invite code")}</summary>
            <label htmlFor="teacher-custom-code" className="mt-3 block text-sm">{t("Mã lớp (4–16 ký tự)", "Class code (4–16 characters)")}</label>
            <input id="teacher-custom-code" type="text" value={customCode} onChange={event => setCustomCode(event.target.value.toUpperCase())}
              placeholder={t("Để trống để tự tạo", "Leave blank to generate one")} maxLength={16} disabled={creating} autoCapitalize="characters"
              className="input authoring-field mt-1.5" />
          </details>

          {createError && (
            <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              <p className="font-semibold">{t("Không thể tạo lớp", "Could not create class")}</p>
              <p className="mt-0.5">{createError}</p>
            </div>
          )}

          <div className="authoring-footer">
            <button
              type="button"
              onClick={() => navigateClassForm(false)}
              className="secondary min-h-11"
            >
              {t("Hủy", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={creating}
              className="primary min-h-11"
            >
              {creating ? t("Đang tạo lớp…", "Creating…") : t("Tạo lớp học", "Create class")}
            </button>
          </div>
        </form>
      </TeacherScreen>

      {/* Class members */}
      <TeacherScreen
        open={!!selectedClass}
        onOpenChange={(open) => {
          if (!open) {
            route.go();
            setMembers([]);
          }
        }}
        title={
          selectedClass
            ? `${t("Quản lý học sinh:", "Manage Members:")} ${selectedClass.name}`
            : t("Quản lý học sinh", "Manage Members")
        }
        subtitle={
          selectedClass
            ? `${t("Mã mời lớp học:", "Class invite code:")} ${selectedClass.code}`
            : undefined
        }
        closeLabel={t("Đóng", "Close")}
        wide
      >
        {selectedClass && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas border border-line p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-ink-muted">
                  {t("Mã mời học sinh:", "Student invite code:")}
                </span>
                <span className="badge bg-mint text-forest font-mono text-xs font-bold">
                  {selectedClass.code}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(selectedClass.code)}
                  className="secondary min-h-8 px-2.5 py-1 text-xs"
                >
                  <AppIcon name={copiedCode === selectedClass.code ? "check" : "clipboard"} size={16} />
                  {copiedCode === selectedClass.code
                    ? t("Đã sao chép!", "Copied!")
                    : t("Sao chép mã", "Copy code")}
                </button>
              </div>

              <div
                role="group"
                aria-label={t("Lọc danh sách học sinh", "Filter members list")}
                className="ux-filter-pills"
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
                    className="ux-pill"
                  >
                    {label} ({count})
                  </button>
                ))}
              </div>
            </div>

            {selectedClassFull && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <div>
                  <p className="font-bold">
                    {t(
                      `Lớp học đã đủ ${selectedClass.approvedCount}/${selectedClass.maxStudents ?? 10} học viên.`,
                      `This class is full (${selectedClass.approvedCount}/${selectedClass.maxStudents ?? 10} students).`,
                    )}
                  </p>
                  <p className="mt-0.5">
                    {t(
                      "Nâng cấp Teacher Pro để mở rộng quy mô giảng dạy.",
                      "Upgrade to Teacher Pro to expand your class capacity.",
                    )}
                  </p>
                </div>
                <Link href="/upgrade-plans" className="secondary min-h-8 px-3 text-xs font-bold shrink-0">
                  {t("Xem gói Teacher Pro", "View Teacher Pro")}
                </Link>
              </div>
            )}

            {actionError && (
              <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                <p className="font-semibold">{t("Thao tác thất bại", "Action failed")}</p>
                <p className="mt-0.5">{actionError}</p>
              </div>
            )}

            {membersLoading ? (
              <LoadingState label={t("Đang tải thành viên…", "Loading members…")} />
            ) : membersError ? (
              <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
                <p className="font-semibold">{t("Không thể tải danh sách học sinh", "Could not load member list")}</p>
                <p className="mt-1">{membersError}</p>
                <button
                  type="button"
                  onClick={() => void loadMembers(selectedClass.id)}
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
                    `Hãy chia sẻ mã lớp ${selectedClass.code} cho học sinh để các em nhập mã và tham gia lớp học.`,
                    `Share invite code ${selectedClass.code} with your students so they can join.`
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3" role="list">
                {filteredMembers.map((member) => (
                  <div
                    key={member.id}
                    role="listitem"
                    className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-white p-3.5 transition-all hover:shadow-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink [overflow-wrap:anywhere]">
                          {member.displayName || t("Chưa có tên", "Name unavailable")}
                        </span>
                        <MemberStatusBadge status={member.status} />
                      </div>
                      {member.email ? (
                        <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">{member.email}</p>
                      ) : (member.status === "pending" || member.status === "approved") && (
                        <p className="text-sm text-ink-muted">{t("Chưa lấy được email", "Email unavailable")}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {member.status === "pending" && (
                        <>
                          <button
                            type="button"
                            disabled={updatingMemberId === member.id || selectedClassFull}
                            onClick={() => void handleDecide(member.id, "approved")}
                            className="primary min-h-9 text-xs px-3 disabled:opacity-50"
                          >
                            {updatingMemberId !== member.id && <AppIcon name="check" size={18} />}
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
                            {updatingMemberId !== member.id && <AppIcon name="close" size={18} />}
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
                          disabled={updatingMemberId === member.id || selectedClassFull}
                          onClick={() => void handleDecide(member.id, "approved")}
                          className="primary min-h-9 text-xs px-3 disabled:opacity-50"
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
        )}
      </TeacherScreen>
    </div>
  );
}
