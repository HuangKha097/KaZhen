"use client";

import "./classroom.css";
import { classCodeSchema } from "./form-validation";
import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SkeletonBlock, SkeletonStatus } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import {
  fetchStudentMemberships,
  formatClassError,
  joinClass,
  leaveClass,
  type StudentMembership,
} from "./classes-api";

import { Modal } from "./ui/modal";
import { Mascot } from "./mascot/mascot";
import { StudentOpenActivitiesSection } from "./student-open-activities";
import { AssignmentPageSkeleton, StudentAssignmentWorkspace } from "./student-assignment-workspace";
import { StudentChallengesSection } from "./student-challenges";
import { StudentOpenHistory } from "./student-open-history";
import { SectionErrorBoundary } from "./ui/section-error-boundary";
import { classroomHref } from "./classroom-navigation";

function ClassroomBack() {
  const { t } = useUi();
  return <Link className="classroom-text-link" href="/classes"><AppIcon name="back" size={17} />{t("Tất cả lớp", "All classes")}</Link>;
}

function ClassroomCover({ title, subtitle, dark, children }: { title: string; subtitle?: string; dark?: boolean; children?: ReactNode }) {
  return <div className={`classroom-cover ${dark ? "classroom-cover--dark" : ""}`}>
    <div className="classroom-cover-copy">
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      {children && <div className="classroom-cover-action">{children}</div>}
    </div>
    <div className="classroom-cover-art"><Mascot pose="hello" size={222} /></div>
  </div>;
}

function ClassroomLoading({ detail }: { detail: boolean }) {
  const { t } = useUi();
  return <SkeletonStatus label={t("Đang tải lớp học…", "Loading classes…")}>
    <div className="classroom-flow">
      {detail && <SkeletonBlock className="h-10 w-24" />}
      <div className={`classroom-cover ${detail ? "classroom-cover--dark" : ""}`}>
        <div className="space-y-4"><SkeletonBlock className="h-12 w-44" /><SkeletonBlock className="h-5 w-36" /></div>
      </div>
      <div className="classroom-list">
        <SkeletonBlock className="h-24 w-full rounded-2xl" />
        {!detail && <SkeletonBlock className="h-24 w-full rounded-2xl" />}
      </div>
    </div>
  </SkeletonStatus>;
}

export function StudentClassesSection() {
  const { userId } = useAuth();
  return <StudentClassroom key={userId ?? ""} />;
}

function StudentClassroom() {
  const { getToken, userId } = useAuth();
  const { t, locale, state: authState, retry } = useUi();
  const getTokenRef = useRef(getToken);
  useEffect(() => { getTokenRef.current = getToken; }, [getToken]);
  const params = useSearchParams();
  const router = useRouter();
  const requestedClass = params.get("classId");
  const activityId = params.get("activityId");
  const preview = params.get("preview") === "1";
  const tab = params.get("tab");
  const skill = params.get("skill");
  const initialSkill = skill === "listening" || skill === "speaking" || skill === "reading" || skill === "writing" ? skill : undefined;

  const [memberships, setMemberships] = useState<StudentMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code?: string; message?: string } | null>(null);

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

  const approved = memberships.filter(member => member.status === "approved");
  const pending = memberships.filter(member => member.status === "pending");
  const inactive = memberships.filter(member => member.status !== "approved" && member.status !== "pending");
  const selected = requestedClass ? approved.find(member => member.classId === requestedClass) : tab === "assignments" ? approved[0] : undefined;
  const view = tab === "challenge" ? "challenge" : "assignments";

  const loadMemberships = useCallback(async (showLoading = true) => {
    if (!userId) return;
    if (showLoading) setLoading(true);
    setLoadError(null);
    try {
      const token = await getTokenRef.current();
      if (!token) throw { code: "SESSION_EXPIRED" };
      const list = await fetchStudentMemberships(token);
      setMemberships(Array.isArray(list) ? list : []);
    } catch (error) {
      setLoadError(error as { code?: string; message?: string });
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId && authState === "ready") {
      void loadMemberships();
    }
  }, [userId, authState, loadMemberships]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const result = classCodeSchema(t).safeParse(code);
    if (!result.success) {
      setJoinError(result.error.issues[0].message);
      return;
    }

    setJoining(true);
    setJoinError("");
    setJoinSuccess("");
    setActionError("");

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const membership = await joinClass(token, result.data);
      setCode("");
      setJoinSuccess(
        membership.reapplication
          ? t(
              `Đã gửi lại yêu cầu tham gia lớp '${membership.className}' thành công! Trạng thái: Chờ duyệt.`,
              `Re-applied to '${membership.className}' successfully! Status: Pending approval.`
            )
          : t(
              `Đã gửi yêu cầu tham gia lớp '${membership.className}' thành công! Trạng thái: Chờ duyệt.`,
              `Join request for '${membership.className}' sent successfully! Status: Pending approval.`
            )
      );
      await loadMemberships(false);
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
      await loadMemberships(false);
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
      await loadMemberships(false);
      if (selected?.classId === classId) router.replace("/classes");
    } catch (err: any) {
      setActionError(
        formatClassError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setLeavingId(null);
    }
  }

  const loadingDetail = Boolean(requestedClass || tab === "assignments" || tab === "challenge");
  const loadingAssignment = Boolean(requestedClass && activityId && view === "assignments" && tab !== "history");
  if (authState === "loading") return loadingAssignment ? <AssignmentPageSkeleton preview={preview} /> : <ClassroomLoading detail={loadingDetail} />;
  if (authState === "error") return <div className="classroom-empty" role="alert">
    <h1>{t("Không thể mở lớp học", "Could not open your classes")}</h1>
    <button type="button" className="primary" onClick={retry}>{t("Thử lại", "Try again")}</button>
  </div>;
  if (!userId) return <div className="classroom-flow">
    <ClassroomCover title={t("Lớp học của tôi", "My classes")}
      subtitle={t("Đăng nhập để vào lớp và mở bài giáo viên giao.", "Sign in to join your class and open assignments.")}>
      <Link href="/sign-in" className="primary">{t("Đăng nhập", "Sign in")} <AppIcon name="next" size={19} /></Link>
    </ClassroomCover>
  </div>;

  if (tab === "history") return <div className="classroom-flow">
    <ClassroomBack />
    <header className="classroom-page-title">
      <h1>{t("Bài đã nộp", "My submissions")}</h1>
      <p>{t("Xem bài Nói, Viết và phản hồi của giáo viên.", "Review your speaking and writing submissions and teacher feedback.")}</p>
    </header>
    <StudentOpenHistory getToken={getToken} embedded showHeading={false} />
  </div>;

  if (loading) return loadingAssignment ? <AssignmentPageSkeleton preview={preview} /> : <ClassroomLoading detail={loadingDetail} />;
  if (loadError) return <div className="classroom-flow">
    {loadingDetail && <ClassroomBack />}
    <section className="classroom-empty" role="alert">
      <h1>{t("Không tải được lớp học của bạn", "Could not load your classes")}</h1>
      <p>{formatClassError(loadError.code || "ERROR", loadError.message || "", locale)}</p>
      <button type="button" className="primary" onClick={() => void loadMemberships()}>{t("Thử lại", "Try again")}</button>
    </section>
  </div>;

  if (selected && requestedClass && activityId && view === "assignments") {
    const assignmentKey = JSON.stringify([userId, requestedClass, activityId, preview]);
    return (
      <SectionErrorBoundary key={assignmentKey} fallbackTitle={t("Không tải được bài làm", "Could not open the assignment")}>
        <StudentAssignmentWorkspace classId={requestedClass} className={selected.className} activityId={activityId}
          preview={preview} skill={initialSkill} />
      </SectionErrorBoundary>
    );
  }

  const joinButton = (
    <button type="button" className={approved.length ? "secondary" : "primary"} onClick={() => {
      setJoinError("");
      setJoinSuccess("");
      setJoinModalOpen(true);
    }}>
      <AppIcon name="plus" size={18} />{t("Nhập mã lớp", "Enter class code")}
    </button>
  );

  return (
    <div className="classroom-flow">
      {actionError && <p className="classroom-message" role="alert">{actionError}</p>}
      {joinSuccess && !joinModalOpen && <p className="classroom-message classroom-message--success" role="status">{joinSuccess}</p>}
      {selected ? (
        <>
          <div className="classroom-toolbar">
            <ClassroomBack />
            <details className="classroom-options">
              <summary className="classroom-text-link"><AppIcon name="settings" size={17} />{t("Tùy chọn lớp", "Class options")}</summary>
              <div>
                <p>{t("Mã lớp", "Class code")} <strong>{selected.classCode}</strong></p>
                <button type="button" onClick={() => setConfirmLeaveMembership(selected)}>{t("Rời lớp", "Leave class")}</button>
              </div>
            </details>
          </div>
          <ClassroomCover title={selected.className} dark />
          <div className="classroom-tabs-row">
            <nav className="classroom-tabs" aria-label={t("Nội dung trong lớp", "Class activities")}>
              <Link href={classroomHref(selected.classId)} aria-current={view === "assignments" ? "page" : undefined} scroll={false}>
                <AppIcon name="book" size={18} />{t("Bài ôn tập", "Assignments")}
              </Link>
              <Link href={classroomHref(selected.classId, "challenge")} aria-current={view === "challenge" ? "page" : undefined} scroll={false}>
                <AppIcon name="trophy" size={18} />{t("Thử thách tuần", "Weekly challenge")}
              </Link>
            </nav>
            <Link href="/classes?tab=history" className="classroom-text-link"><AppIcon name="clipboard" size={18} />{t("Bài đã nộp", "My submissions")}</Link>
          </div>
          {view === "challenge" ? (
            <SectionErrorBoundary key={selected.classId + ":challenge"} fallbackTitle={t("Không tải được thử thách tuần", "Could not load the weekly challenge")}>
              <StudentChallengesSection classId={selected.classId} />
            </SectionErrorBoundary>
          ) : (
            <SectionErrorBoundary key={selected.classId + ":" + (initialSkill ?? "")} fallbackTitle={t("Không tải được bài ôn tập", "Could not load assignments")}>
              <StudentOpenActivitiesSection classId={selected.classId} initialSkill={initialSkill} />
            </SectionErrorBoundary>
          )}
        </>
      ) : requestedClass ? (
        <>
          <ClassroomBack />
          <section className="classroom-empty">
            <h1>{t("Bạn chưa vào được lớp này", "You don’t have access to this class")}</h1>
            <p>{t("Kiểm tra trạng thái tham gia hoặc chọn một lớp bạn đang học.", "Check your membership status or open one of your active classes.")}</p>
          </section>
        </>
      ) : (
        <>
          <ClassroomCover title={t("Lớp học của tôi", "My classes")}
            subtitle={approved.length
              ? t("Chọn lớp để mở bài giáo viên giao.", "Choose a class to open your assignments.")
              : t("Dùng mã giáo viên gửi để tham gia lớp.", "Use the code from your teacher to join a class.")}>
            {joinButton}
          </ClassroomCover>
          <div className="classroom-toolbar classroom-directory-heading">
            <h2>{approved.length ? t("Lớp đang học", "Active classes") : t("Danh sách lớp", "Your classes")}</h2>
            <Link href="/classes?tab=history" className="classroom-text-link"><AppIcon name="clipboard" size={18} />{t("Bài đã nộp", "My submissions")}</Link>
          </div>
          {approved.length > 0 && (
            <ul className="classroom-list">
              {approved.map(member => <li key={member.id}>
                <Link href={classroomHref(member.classId)} className="classroom-entry">
                  <span aria-hidden="true" className="classroom-entry-icon"><AppIcon name="book" size={26} /></span>
                  <h3>{member.className}</h3>
                  <span className="classroom-entry-action">{t("Vào lớp", "Open class")}<AppIcon name="next" size={19} /></span>
                </Link>
              </li>)}
            </ul>
          )}
          {approved.length === 0 && pending.length === 0 && (
            <p className="classroom-empty">{t("Bạn chưa có lớp nào đang học.", "You’re not in a class yet.")}</p>
          )}
          {pending.length > 0 && (
            <section className="classroom-list" aria-labelledby="pending-class-title">
              <h3 id="pending-class-title">{t("Đang chờ giáo viên duyệt", "Waiting for approval")}</h3>
              {pending.map(member => <div key={member.id} className="classroom-member-row">
                <AppIcon name="clock" size={19} /><strong>{member.className}</strong>
                <button type="button" className="classroom-text-link" onClick={() => setConfirmLeaveMembership(member)}>{t("Hủy yêu cầu", "Cancel request")}</button>
              </div>)}
            </section>
          )}
          {inactive.length > 0 && (
            <details className="classroom-previous">
              <summary className="classroom-text-link"><AppIcon name="down" size={16} />{t("Lớp trước đây", "Previous classes")}</summary>
              {inactive.map(member => <div key={member.id} className="classroom-member-row">
                <div>
                  <strong>{member.className}</strong>
                  <p>{member.status === "left" ? t("Đã rời lớp", "Left class") : member.status === "revoked" ? t("Quyền đã bị thu hồi", "Access revoked") : t("Yêu cầu bị từ chối", "Request declined")}</p>
                </div>
                <button type="button" disabled={joining} className="classroom-text-link" onClick={() => void handleReapply(member.classCode)}>{t("Tham gia lại", "Rejoin")}</button>
              </div>)}
            </details>
          )}
        </>
      )}

      {/* Join Class Popup Modal */}
      <Modal
        open={joinModalOpen}
        onOpenChange={setJoinModalOpen}
        title={t("Tham gia lớp", "Join a class")}
        subtitle={t("Nhập mã giáo viên đã gửi cho bạn.", "Enter the code from your teacher.")}
        closeLabel={t("Đóng", "Close")}
      >
        <form noValidate onSubmit={handleJoin} className="space-y-4">
          <div>
            <label htmlFor="class-code-input" className="block text-sm font-bold text-ink">
              {t("Mã lớp", "Class code")}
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
              disabled={joining}
              className="primary text-xs px-5"
            >
              {joining ? t("Đang gửi yêu cầu…", "Submitting…") : t("Gửi yêu cầu", "Send request")}
            </button>
          </div>
        </form>
      </Modal>

      {/* Leave Class Confirmation Modal */}
      <Modal
        open={Boolean(confirmLeaveMembership)}
        onOpenChange={(open) => { if (!open) setConfirmLeaveMembership(null); }}
        title={confirmLeaveMembership?.status === "pending" ? t("Hủy yêu cầu tham gia?", "Cancel your join request?") : t("Rời lớp này?", "Leave this class?")}
        subtitle={confirmLeaveMembership ? `${confirmLeaveMembership.className} (${confirmLeaveMembership.classCode})` : undefined}
        closeLabel={t("Đóng", "Close")}
      >
        {confirmLeaveMembership && (
          <div className="space-y-4 text-xs sm:text-sm text-ink leading-relaxed">
            {confirmLeaveMembership.status === "approved" && <p>
              {t("Sau khi rời lớp, bạn mất quyền mở bài học của lớp. Bạn vẫn xem được lịch sử cá nhân và các bài đã nộp.", "Leaving ends access to this class’s lessons. You can still see your history and submitted work.")}
            </p>}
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
                {leavingId === confirmLeaveMembership.classId ? t("Đang xử lý…", "Working…")
                  : confirmLeaveMembership.status === "pending" ? t("Hủy yêu cầu", "Cancel request")
                    : t("Rời lớp", "Leave class")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
