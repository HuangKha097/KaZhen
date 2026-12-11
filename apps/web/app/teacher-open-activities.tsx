"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchTeacherClasses, type TeacherClass } from "./classes-api";
import {
  archiveOpenActivity,
  createOpenActivity,
  fetchOpenActivityDetail,
  fetchTeacherOpenActivities,
  formatOpenActivityError,
  publishOpenActivity,
  updateOpenActivity,
  type OpenActivityDetail,
  type OpenActivityKind,
  type OpenActivityStatus,
  type OpenActivitySummary,
  type OpenCriterion,
  type OpenMethodPolicy,
} from "./open-activities-api";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import { Mascot } from "./mascot/mascot";
import { TeacherBreadcrumb, TeacherScreen, useTeacherLeaveGuard, useTeacherRoute } from "./teacher/workspace-route";
import { TeacherOpenGrading } from "./teacher-open-grading";
import { useUi } from "./ui-provider";
import { AuthoringSchedule, type ScheduleInput } from "./ui/authoring-schedule";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "./open-schedule";
import { openActivityEditSchema } from "./form-validation";

function StatusBadge({ status }: { status: OpenActivityStatus }) {
  const { t } = useUi();
  switch (status) {
    case "draft":
      return (
        <span className="badge bg-[#fef3c7] text-[#92400e] font-medium">
          <span aria-hidden="true"><AppIcon name="edit" size={16} /></span>
          {t("Bản nháp", "Draft")}
        </span>
      );
    case "published":
      return (
        <span className="badge bg-mint text-forest font-medium">
          <span aria-hidden="true"><AppIcon name="check" size={16} /></span>
          {t("Đã xuất bản", "Published")}
        </span>
      );
    case "archived":
      return (
        <span className="badge bg-lavender text-ink-muted font-medium">
          <span aria-hidden="true"><AppIcon name="archive" size={16} /></span>
          {t("Đã lưu trữ", "Archived")}
        </span>
      );
  }
}

function KindBadge({ kind }: { kind: OpenActivityKind }) {
  const { t } = useUi();
  if (kind === "speaking") {
    return (
      <span className="badge bg-sky-100 text-sky-800 font-medium inline-flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-flex shrink-0"><AppIcon name="micro" size={15} /></span>
        {t("Nói (Audio)", "Speaking")}
      </span>
    );
  }
  return (
    <span className="badge bg-amber-100 text-amber-800 font-medium inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="inline-flex shrink-0"><AppIcon name="writing" size={15} /></span>
      {t("Viết (Hanzi/Ảnh)", "Writing")}
    </span>
  );
}

function RubricFields({ value, onChange }: { value: OpenCriterion[]; onChange: (value: OpenCriterion[]) => void }) {
  const { t } = useUi();
  const update = (id: string, patch: Partial<OpenCriterion>) => onChange(value.map(item => item.id === id ? { ...item, ...patch } : item));
  return <fieldset className="authoring-group">
    <legend>{t("Tiêu chí chấm", "Grading criteria")}</legend>
    {value.length === 0 && <p className="text-sm text-ink-muted">{t("Thêm ít nhất một tiêu chí trước khi xuất bản.", "Add at least one criterion before publishing.")}</p>}
    {value.map((criterion, index) => <fieldset key={criterion.id} className="grid min-w-0 gap-3 rounded-xl border border-line bg-white p-3">
      <legend className="px-1 text-sm font-semibold">{t("Tiêu chí", "Criterion")} {index + 1}</legend>
      <div className="flex items-end gap-2">
        <label className="flex-1">{t("Tên tiêu chí", "Criterion name")}<input className="input" maxLength={100} value={criterion.name} onChange={event => update(criterion.id, { name: event.target.value })} /></label>
        <button type="button" className="secondary min-h-11 px-3" aria-label={t("Gỡ tiêu chí", "Remove criterion") + " " + (index + 1)} onClick={() => onChange(value.filter(item => item.id !== criterion.id))}><AppIcon name="close" size={16} /></button>
      </div>
      <label>{t("Hướng dẫn chấm (tùy chọn)", "Scoring guide (optional)")}<textarea className="input" rows={2} maxLength={500} value={criterion.description ?? ""} onChange={event => update(criterion.id, { description: event.target.value })} /></label>
      <div className="authoring-grid">
        <label>{t("Điểm tối đa", "Maximum score")}<input className="input" type="number" min={0.1} max={100} step="any" value={Number.isFinite(criterion.maxScore) ? criterion.maxScore : ""} onChange={event => update(criterion.id, { maxScore: event.target.valueAsNumber })} /></label>
        <label>{t("Trọng số", "Weight")}<input className="input" type="number" min={0.1} max={100} step="any" value={Number.isFinite(criterion.weight) ? criterion.weight : ""} onChange={event => update(criterion.id, { weight: event.target.valueAsNumber })} /></label>
      </div>
    </fieldset>)}
    <button type="button" className="secondary min-h-11 justify-self-start" onClick={() => onChange([...value, { id: "criterion_" + crypto.randomUUID(), name: "", description: "", maxScore: 10, weight: 1 }])}><AppIcon name="plus" size={16} /> {t("Thêm tiêu chí", "Add criterion")}</button>
  </fieldset>;
}

function WritingMethod({ value, onChange }: { value: OpenMethodPolicy; onChange: (value: OpenMethodPolicy) => void }) {
  const { t } = useUi();
  return <label className="grid gap-1.5 text-sm font-semibold">
    {t("Cách nộp bài viết", "Writing submission method")}
    <select className="input authoring-field" value={value} onChange={event => onChange(event.target.value as OpenMethodPolicy)}>
      <option value="text_image">{t("Gõ chữ Hán hoặc tải ảnh", "Hanzi text or photo")}</option>
      <option value="text">{t("Gõ chữ Hán", "Hanzi text")}</option>
      <option value="image">{t("Tải ảnh viết tay", "Handwritten photo")}</option>
    </select>
  </label>;
}

export function TeacherOpenActivitiesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const route = useTeacherRoute();
  const classParam = route.query.get("class");
  const selectedClassId = classes.find(c => c.id === classParam)?.id || (!classParam ? classes[0]?.id : "") || "";
  const move = (tail: string, replace = false) => route.go(tail, { class: selectedClassId }, replace);
  const [classesLoading, setClassesLoading] = useState(true);

  const [activities, setActivities] = useState<OpenActivitySummary[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Create form modal state
  const isCreating = route.record === "new" && !!selectedClassId;
  const [createSchedule, setCreateSchedule] = useState<ScheduleInput>({ opensAt: "", closesAt: "" });
  const [createRubric, setCreateRubric] = useState<OpenCriterion[]>([]);
  const [createMethod, setCreateMethod] = useState<OpenMethodPolicy>("text_image");
  const [createKind, setCreateKind] = useState<OpenActivityKind>("speaking");
  const [createTitle, setCreateTitle] = useState("");
  const [createInstructions, setCreateInstructions] = useState("");
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Detail / Edit modal state
  const selectedActivityId = ["edit","manage"].includes(route.screen) ? route.record : null;
  const [activityDetail, setActivityDetail] = useState<OpenActivityDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const isEditing = route.screen === "edit" && activityDetail?.status !== "archived";

  // Edit form state
  const [editTitle, setEditTitle] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editMethodPolicy, setEditMethodPolicy] = useState<OpenMethodPolicy>("audio");
  const [editRubric, setEditRubric] = useState<OpenCriterion[]>([]);
  const [editOpensAt, setEditOpensAt] = useState("");
  const [editDeadline, setEditDeadline] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [kindFilter, setKindFilter] = useState<"all" | "speaking" | "writing">("all");
  const [workspaceTab, setWorkspaceTab] = useState<"all" | "activities" | "grading">("all");

  // Load teacher classes
  const loadClasses = useCallback(async () => {
    if (!userId) return;
    setClassesLoading(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const list = await fetchTeacherClasses(token);
      setClasses(list);

    } catch (err: any) {
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      setClassesLoading(false);
    }
  }, [getToken, userId, locale]);

  // Load activities for selected class
  const loadActivities = useCallback(async (classId: string) => {
    if (!classId) return;
    setActivitiesLoading(true);
    setErrorMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const result = await fetchTeacherOpenActivities(token, classId);
      const list = Array.isArray(result) ? result : (result as any)?.data || [];
      setActivities(list);
    } catch (err: any) {
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      setActivitiesLoading(false);
    }
  }, [getToken, locale]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedClassId) {
      void loadActivities(selectedClassId);
    }
  }, [selectedClassId, loadActivities]);

  // Load single activity detail
  const detailRequest = useRef(0);
  const openDetail = useCallback(async (activityId: string) => {
    const request = ++detailRequest.current;
    setDetailLoading(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const detail = await fetchOpenActivityDetail(token, activityId);
      if (request !== detailRequest.current) return;
      if (detail.classId !== selectedClassId) throw { code: "OPEN_RESOURCE_NOT_FOUND" };
      setActivityDetail(detail);

    } catch (err: any) {
      if (request !== detailRequest.current) return;
      setActivityDetail(null);
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  }, [getToken, locale, selectedClassId]);

  useEffect(() => {
    setActivityDetail(null);
    setShowArchiveConfirm(false);
    if (selectedActivityId && selectedClassId) void openDetail(selectedActivityId);
    return () => { detailRequest.current++; };
  }, [openDetail, selectedActivityId, selectedClassId]);

  useEffect(() => {
    if (!activityDetail) return;
      setEditTitle(activityDetail.title || "");
      setEditInstructions(activityDetail.instructions || "");
      setEditMethodPolicy(activityDetail.methodPolicy || (activityDetail.kind === "speaking" ? "audio" : "text"));
      setEditRubric(activityDetail.rubric || []);
      setEditOpensAt(toLocalDateTimeInput(activityDetail.opensAt));
      setEditDeadline(toLocalDateTimeInput(activityDetail.deadline));
  }, [activityDetail, isEditing]);

  // Handle create activity
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    if ([createSchedule.opensAt, createSchedule.closesAt].some(value => value && !Number.isFinite(new Date(value).getTime()))) {
      setErrorMessage(t("Kiểm tra lại giờ mở bài và hạn nộp.", "Check the opening time and deadline."));
      return;
    }
    const result = openActivityEditSchema(t).safeParse({ title: createTitle, instructions: createInstructions, rubric: createRubric, opensAt: fromLocalDateTimeInput(createSchedule.opensAt), deadline: fromLocalDateTimeInput(createSchedule.closesAt) });
    if (!result.success) {
      setErrorMessage(result.error.issues[0].message);
      return;
    }
    setSubmittingCreate(true);
    setErrorMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const opKey = `create_act_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const created = await createOpenActivity(token, selectedClassId, {
        operationKey: opKey,
        ...result.data,
        kind: createKind,
        methodPolicy: createKind === "speaking" ? "audio" : createMethod,
      });

      setCreateTitle("");
      setCreateInstructions("");
      setCreateRubric([]);
      setCreateSchedule({ opensAt: "", closesAt: "" });
      setCreateMethod("text_image");
      await loadActivities(selectedClassId);
      if (created?.activityId) {
        move(created.activityId + "/manage", true);
        setSuccessMessage(t("Đã lưu bản nháp.", "Draft saved."));
      }
    } catch (err: any) {
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      setSubmittingCreate(false);
    }
  };

  // Handle update activity draft
  const handleSaveEdit = async () => {
    if (!activityDetail) return;
    if ([editOpensAt, editDeadline].some(value => value && !Number.isFinite(new Date(value).getTime()))) {
      setErrorMessage(t("Kiểm tra lại giờ mở bài và hạn nộp.", "Check the opening time and deadline."));
      return;
    }
    const result = openActivityEditSchema(t).safeParse({
      title: editTitle, instructions: editInstructions, rubric: editRubric,
      opensAt: fromLocalDateTimeInput(editOpensAt), deadline: fromLocalDateTimeInput(editDeadline),
    });
    if (!result.success) {
      setErrorMessage(result.error.issues[0].message);
      return;
    }
    setSavingEdit(true);
    setErrorMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      await updateOpenActivity(token, activityDetail.activityId, {
        expectedRevision: activityDetail.editingRevision,
        ...result.data,
        methodPolicy: editMethodPolicy,
      });
      setSuccessMessage(t("Đã lưu thay đổi bản nháp thành công!", "Draft updated successfully!"));
      move(activityDetail.activityId + "/manage", true);
      await openDetail(activityDetail.activityId);
      await loadActivities(selectedClassId);
    } catch (err: any) {
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      setSavingEdit(false);
    }
  };

  // Handle publish activity
  const handlePublish = async () => {
    if (!activityDetail) return;
    setPublishing(true);
    setErrorMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const opKey = `pub_act_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      await publishOpenActivity(token, activityDetail.activityId, {
        expectedRevision: activityDetail.editingRevision,
        operationKey: opKey,
      });
      setSuccessMessage(t("Xuất bản bài tập thành công! Học sinh đã có thể bắt đầu làm bài.", "Activity published successfully!"));
      await openDetail(activityDetail.activityId);
      await loadActivities(selectedClassId);
    } catch (err: any) {
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      setPublishing(false);
    }
  };

  // Handle archive activity
  const executeArchive = async () => {
    if (!activityDetail) return;
    setShowArchiveConfirm(false);
    setArchiving(true);
    setErrorMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const opKey = `arch_act_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      await archiveOpenActivity(token, activityDetail.activityId, {
        expectedRevision: activityDetail.editingRevision,
        operationKey: opKey,
      });
      setSuccessMessage(t("Đã lưu trữ bài tập thành công.", "Activity archived successfully."));
      await openDetail(activityDetail.activityId);
      await loadActivities(selectedClassId);
    } catch (err: any) {
      setErrorMessage(formatOpenActivityError(err?.code || "ERROR", err?.message, locale));
    } finally {
      setArchiving(false);
    }
  };

  useTeacherLeaveGuard(Boolean(isCreating && (createTitle || createInstructions || createRubric.length || createSchedule.opensAt || createSchedule.closesAt) ||
    isEditing && activityDetail && (editTitle !== activityDetail.title || editInstructions !== (activityDetail.instructions || "") ||
    JSON.stringify(editRubric) !== JSON.stringify(activityDetail.rubric || []) || editMethodPolicy !== (activityDetail.methodPolicy || (activityDetail.kind === "speaking" ? "audio" : "text")) ||
    editOpensAt !== toLocalDateTimeInput(activityDetail.opensAt) || editDeadline !== toLocalDateTimeInput(activityDetail.deadline))),
    submittingCreate || savingEdit || publishing || archiving);
  // Rubric helper
  return (
    <div className="space-y-6">
      <TeacherBreadcrumb name={route.screen === "grade" || isCreating ? classes.find(c => c.id === selectedClassId)?.name : activityDetail?.title}/>
      {!classesLoading && classParam && !selectedClassId && <p role="alert">{t("Không tìm thấy lớp học.", "Class not found.")}</p>}
      {/* Header & Class Selector */}
      <section className="rounded-2xl bg-white p-6 shadow-card space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="mt-2 text-xl font-bold tracking-tight">
              {t("Bài nói và bài viết", "Speaking & Writing Activities")}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t(
                "Giao bài cho lớp và đặt tiêu chí chấm.",
                "Author open-ended speaking and writing assignments with rubrics and versioning."
              )}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            {classes.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="class-select" className="text-xs font-semibold text-ink-muted shrink-0">
                  {t("Lớp học:", "Class:")}
                </label>
                <select
                  id="class-select"
                  value={selectedClassId}
                  onChange={(e) => {
                    setActivitiesLoading(Boolean(e.target.value));
                    route.go("", { class: e.target.value });
                  }}
                  disabled={classesLoading}
                  className="min-h-11 rounded-xl border border-lavender bg-white px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none w-full sm:w-auto max-w-full min-w-0 truncate"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              className="primary min-h-11 rounded-xl px-4 text-sm font-semibold flex items-center justify-center gap-2 shrink-0 shadow-sm"
              onClick={() => {
                move("new");
                setErrorMessage("");
                setSuccessMessage("");
              }}
              disabled={!selectedClassId}
            >
              <span aria-hidden="true"><AppIcon name="writing" size={18} /></span>
              {t("Tạo bài tập mới", "New Activity")}
            </button>
          </div>
        </div>

        {/* Workspace sub-view switcher */}
        <div className="ux-segmented-tabs" role="tablist" aria-label={t("Chế độ quản lý Nói/Viết", "Speaking/Writing View Mode")}>
          {(
            [
              { id: "all", label: t("Tất cả khu vực", "All Sections") },
              { id: "activities", label: t(`Danh sách đề bài (${activities.length})`, `Assignments (${activities.length})`) },
              { id: "grading", label: t("Bài nộp & Chấm Rubric", "Submissions & Rubric Grading") },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={workspaceTab === tab.id}
              aria-pressed={workspaceTab === tab.id}
              onClick={() => setWorkspaceTab(tab.id)}
              className="ux-segmented-tab"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Alerts */}
      {errorMessage && !isCreating && !selectedActivityId && (
        <div className="surface p-4 border border-red-300 bg-red-50 text-red-800 rounded-lg text-sm flex items-center justify-between" role="alert">
          <span>{errorMessage}</span>
          <button type="button" aria-label={t("Đóng thông báo", "Dismiss notice")} onClick={() => setErrorMessage("")} className="text-red-600 font-bold ml-4"><AppIcon name="close" size={16} /></button>
        </div>
      )}
      {successMessage && (
        <div className="surface p-4 border border-mint bg-emerald-50 text-emerald-800 rounded-lg text-sm flex items-center justify-between" role="status">
          <span>{successMessage}</span>
          <button type="button" aria-label={t("Đóng thông báo", "Dismiss notice")} onClick={() => setSuccessMessage("")} className="text-emerald-600 font-bold ml-4"><AppIcon name="close" size={16} /></button>
        </div>
      )}

      {/* Activities List */}
      {(workspaceTab === "all" || workspaceTab === "activities") && (
      <section className="surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold">
            {t("Danh sách bài tập", "Activities List")}
            {activities.length > 0 && ` (${activities.length})`}
          </h3>

          {activities.length > 0 && (
            <div className="ux-filter-pills" role="group" aria-label={t("Lọc theo kỹ năng", "Filter by skill")}>
              {(
                [
                  { id: "all", label: t("Tất cả", "All"), count: activities.length },
                  { id: "speaking", label: t("Nói", "Speaking"), count: activities.filter((a) => a.kind === "speaking").length },
                  { id: "writing", label: t("Viết", "Writing"), count: activities.filter((a) => a.kind === "writing").length },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setKindFilter(pill.id)}
                  className="ux-pill"
                  aria-pressed={kindFilter === pill.id}
                >
                  <span>{pill.label}</span>
                  <span className="ml-1 opacity-75">({pill.count})</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {classesLoading || activitiesLoading ? (
          <LoadingState label={t("Đang tải danh sách bài tập…", "Loading activities…")} />
        ) : activities.length === 0 ? (
          <div className="text-center py-10 text-ink-muted">
            <p className="text-base">{t("Chưa có bài tập nói hoặc viết nào trong lớp này.", "No speaking or writing activities found in this class.")}</p>
            <p className="text-sm mt-1">{t("Hãy bấm 'Tạo bài tập mới' để bắt đầu soạn đề.", "Click 'New Activity' to create your first open assignment.")}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {activities
              .filter((act) => kindFilter === "all" || act.kind === kindFilter)
              .map((act) => (
              <div key={act.activityId} className="py-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-base text-ink">{act.title}</span>
                    <KindBadge kind={act.kind} />
                    <StatusBadge status={act.status} />
                    {act.publishedVersionId && (
                      <span className="text-xs font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
                        v{act.editingRevision - 1 || 1}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted">
                    {t("Cập nhật:", "Updated:")} {act.updatedAt && !Number.isNaN(new Date(act.updatedAt).getTime()) ? new Date(act.updatedAt).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit" }) : "—"}
                    {" · "}
                    {t("Phiên bản sửa đổi:", "Editing revision:")} #{act.editingRevision}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {act.status === "draft" && (
                    <button
                      type="button"
                      onClick={() => move(act.activityId + "/manage")}
                      className="primary min-h-9 text-xs px-3 bg-mint text-forest hover:bg-mint/80 border-mint font-semibold"
                    >
                      <span aria-hidden="true"><AppIcon name="rocket" size={16} /></span> {t("Xuất bản ngay", "Publish Now")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => move(act.activityId + "/manage")}
                    className="secondary min-h-9 text-xs px-3"
                  >
                    {t("Xem & Quản lý", "View & Manage")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {(workspaceTab === "all" || workspaceTab === "grading" || route.screen === "grade") && selectedClassId && (
        <TeacherOpenGrading key={selectedClassId + (route.screen === "grade" ? route.record : "")} classId={selectedClassId} getToken={getToken} />
      )}

      {/* Modal Create Activity */}
      <TeacherScreen
        open={isCreating}
        onOpenChange={open => { if (!submittingCreate) { move(open ? "new" : ""); setErrorMessage(""); } }}
        title={t("Soạn bài nói / viết", "Create a speaking or writing assignment")}
        wide
        closeLabel={t("Đóng", "Close")}
      >
        <form noValidate onSubmit={handleCreate} className="grid gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t("Loại hoạt động", "Activity Kind")}</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="createKind"
                  checked={createKind === "speaking"}
                  onChange={() => setCreateKind("speaking")}
                />
                <span className="inline-flex items-center gap-1.5 font-medium"><AppIcon name="micro" size={18} /> {t("Nói (Ghi âm)", "Speaking (Audio)")}</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="createKind"
                  checked={createKind === "writing"}
                  onChange={() => setCreateKind("writing")}
                />
                <span className="inline-flex items-center gap-1.5 font-medium"><AppIcon name="writing" size={18} /> {t("Viết (Chữ Hán/Ảnh)", "Writing (Hanzi/Image)")}</span>
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="create-open-title" className="block text-sm font-medium mb-1">{t("Tiêu đề bài tập *", "Title *")}</label>
            <input
              id="create-open-title"
              type="text"
              required
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              placeholder={t("Ví dụ: Luyện nói bài 1 - Giới thiệu bản thân", "e.g. Speaking Practice - Self Introduction")}
              className="input w-full min-h-10 text-sm"
            />
          </div>

          <div>
            <label htmlFor="create-open-instructions" className="block text-sm font-medium mb-1">{t("Hướng dẫn dành cho học sinh *", "Instructions *")}</label>
            <textarea
              id="create-open-instructions"
              required
              rows={4}
              value={createInstructions}
              onChange={(e) => setCreateInstructions(e.target.value)}
              placeholder={t("Nhập yêu cầu bài tập, gợi ý từ vựng, thời lượng ghi âm…", "Enter assignment prompts, guidelines, requirements…")}
              className="input w-full p-2 text-sm"
            />
          </div>

          {createKind === "writing" && <WritingMethod value={createMethod} onChange={setCreateMethod} />}
          <AuthoringSchedule value={createSchedule} onChange={setCreateSchedule} closeLabel={t("Hạn nộp", "Deadline")} />
          <RubricFields value={createRubric} onChange={setCreateRubric} />
          {errorMessage && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{errorMessage}</p>}
          <div className="authoring-footer">
            {submittingCreate && <div className="mr-auto flex items-center gap-2 text-sm text-ink-muted" role="status"><Mascot activity="lesson-writing" size={48} />{t("Đang tạo bài tập…", "Creating the assignment…")}</div>}
            <button
              type="button"
              onClick={() => { move(""); setErrorMessage(""); }}
              className="secondary min-h-10 text-sm px-4"
              disabled={submittingCreate}
            >
              {t("Hủy", "Cancel")}
            </button>
            <button
              type="submit"
              className="primary min-h-10 text-sm px-5"
              disabled={submittingCreate}
            >
              {submittingCreate ? t("Đang lưu…", "Saving…") : t("Tạo bản nháp", "Create Draft")}
            </button>
          </div>
        </form>
      </TeacherScreen>

      {/* Modal Detail & Authoring Workspace */}
      <TeacherScreen
        open={Boolean(selectedActivityId && selectedClassId && !showArchiveConfirm)}
        onOpenChange={(open) => {
          if (!open) {
            move("");

          }
        }}
        title={activityDetail?.title || t("Chi tiết bài tập", "Activity Details")}
        closeLabel={t("Đóng", "Close")}
        wide
      >
        {errorMessage && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{errorMessage}</p>}
        {detailLoading || (!errorMessage && activityDetail?.activityId !== selectedActivityId) ? (
          <LoadingState label={t("Đang tải dữ liệu bài tập…", "Loading assignment details…")} />
        ) : activityDetail && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 -mt-2 mb-2">
              <KindBadge kind={activityDetail.kind} />
              <StatusBadge status={activityDetail.status} />
              <span className="text-xs text-ink-muted">
                {t("Bản sửa đổi:", "Revision:")} #{activityDetail.editingRevision}
              </span>
            </div>
                {/* Actions Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl">
                  <div className="flex items-center gap-2">
                    {activityDetail.status !== "archived" && !isEditing && (
                      <button
                        type="button"
                        onClick={() => move(route.record + "/edit")}
                        className="secondary min-h-9 text-xs px-3"
                      >
                        <span aria-hidden="true"><AppIcon name="edit" size={16} /></span>
                        {activityDetail.status === "published"
                          ? t("Chỉnh sửa để tạo bản mới", "Edit to prepare new version")
                          : t("Chỉnh sửa bản nháp", "Edit Draft")}
                      </button>
                    )}
                    {isEditing && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit()}
                          disabled={savingEdit}
                          className="primary min-h-9 text-xs px-3"
                        >
                          {savingEdit ? t("Đang lưu…", "Saving…") : t("Lưu bản nháp", "Save Draft")}
                        </button>
                        <button
                          type="button"
                          onClick={() => move(route.record + "/manage")}
                          className="secondary min-h-9 text-xs px-3"
                        >
                          {t("Hủy sửa", "Cancel")}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {activityDetail.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => void handlePublish()}
                        disabled={publishing || isEditing}
                        className="primary min-h-9 text-xs px-3 bg-emerald-700 hover:bg-emerald-800"
                      >
                        <span aria-hidden="true"><AppIcon name="check" size={16} /></span>
                        {publishing
                          ? t("Đang xuất bản…", "Publishing…")
                          : activityDetail.status === "published"
                          ? t("Xuất bản phiên bản mới", "Publish new version")
                          : t("Xuất bản đề bài", "Publish Assignment")}
                      </button>
                    )}

                    {activityDetail.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => setShowArchiveConfirm(true)}
                        disabled={archiving}
                        className="secondary min-h-9 text-xs px-3 text-red-700 hover:bg-red-50"
                      >
                        {archiving ? t("Đang lưu trữ…", "Archiving…") : t("Lưu trữ", "Archive")}
                      </button>
                    )}
                  </div>
                </div>

                {/* View / Edit Form */}
                <div className="space-y-4">
                  {isEditing ? (
                    <>
                      <div>
                        <label className="block text-sm font-medium mb-1">{t("Tiêu đề bài tập *", "Title *")}</label>
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="input w-full min-h-10 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium mb-1">{t("Hướng dẫn nộp bài *", "Instructions *")}</label>
                        <textarea
                          rows={4}
                          value={editInstructions}
                          onChange={(e) => setEditInstructions(e.target.value)}
                          className="input w-full p-2 text-sm"
                        />
                      </div>

                      {activityDetail.kind === "writing" && <WritingMethod value={editMethodPolicy} onChange={setEditMethodPolicy} />}
                      <AuthoringSchedule value={{ opensAt: editOpensAt, closesAt: editDeadline }}
                        onChange={schedule => { setEditOpensAt(schedule.opensAt); setEditDeadline(schedule.closesAt); }}
                        closeLabel={t("Hạn nộp", "Deadline")} />
                      <RubricFields value={editRubric} onChange={setEditRubric} />
                    </>
                  ) : (
                    <>
                      <div>
                        <h4 className="text-xs font-semibold uppercase text-ink-muted">{t("Hướng dẫn nộp bài", "Instructions")}</h4>
                        <p className="text-sm mt-1 whitespace-pre-wrap bg-gray-50 p-3 rounded-lg">{activityDetail.instructions || "—"}</p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <h4 className="text-xs font-semibold uppercase text-ink-muted">{t("Phương thức nộp bài", "Submission Method")}</h4>
                          <p className="text-sm mt-1 font-medium">
                            {activityDetail.kind === "speaking"
                              ? t("Ghi âm giọng nói (Audio)", "Voice recording (Audio)")
                              : activityDetail.methodPolicy === "text"
                              ? t("Gõ chữ Hán (Text)", "Hanzi text")
                              : activityDetail.methodPolicy === "image"
                              ? t("Chụp ảnh bài viết tay (Image)", "Handwritten photo")
                              : t("Chữ Hán hoặc Ảnh (Text + Image)", "Text or Image")}
                          </p>
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold uppercase text-ink-muted">{t("Lịch mở và hạn nộp", "Schedule")}</h4>
                          <p className="text-sm mt-1">
                            {activityDetail.opensAt ? `${t("Mở:", "Opens:")} ${new Date(activityDetail.opensAt).toLocaleString(locale === "vi" ? "vi-VN" : "en-US")}` : t("Mở tự do", "Open immediately")}
                            {" · "}
                            {activityDetail.deadline ? `${t("Hạn:", "Deadline:")} ${new Date(activityDetail.deadline).toLocaleString(locale === "vi" ? "vi-VN" : "en-US")}` : t("Không giới hạn hạn chót", "No deadline")}
                          </p>
                        </div>
                      </div>

                      <div>
                        <h4 className="text-xs font-semibold uppercase text-ink-muted mb-2">{t("Bảng tiêu chí Rubric", "Rubric Criteria")}</h4>
                        {activityDetail.rubric && activityDetail.rubric.length > 0 ? (
                          <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
                            {activityDetail.rubric.map((crit) => (
                              <div key={crit.id} className="p-3 bg-white flex justify-between items-center text-sm">
                                <div>
                                  <div className="font-semibold">{crit.name}</div>
                                  {crit.description && <p className="text-xs text-ink-muted mt-0.5">{crit.description}</p>}
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="text-xs font-bold text-forest bg-mint px-2 py-0.5 rounded">
                                    {t("Tối đa:", "Max:")} {crit.maxScore}đ · {t("Trọng số:", "Weight:")} {crit.weight}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-ink-muted italic">{t("Chưa có tiêu chí nào. Vui lòng bấm Chỉnh sửa để thêm Rubric.", "No rubric criteria yet. Click Edit to add criteria.")}</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </TeacherScreen>

      {/* Confirm Archive Modal */}
      <TeacherScreen
        open={showArchiveConfirm && !!selectedActivityId}
        onOpenChange={setShowArchiveConfirm}
        title={t("Xác nhận lưu trữ bài tập", "Confirm Archive Activity")}
        closeLabel={t("Đóng", "Close")}
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowArchiveConfirm(false)}
              disabled={archiving}
              className="secondary min-h-10 px-4 text-xs font-semibold"
            >
              {t("Hủy", "Cancel")}
            </button>
            <button
              type="button"
              onClick={() => void executeArchive()}
              disabled={archiving}
              className="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800"
            >
              {archiving ? t("Đang lưu trữ…", "Archiving…") : t("Lưu trữ bài tập", "Archive Activity")}
            </button>
          </>
        }
      >
        <p className="text-sm text-ink leading-relaxed">
          {t(
            "Bạn có chắc chắn muốn lưu trữ bài tập này? Sau khi lưu trữ, học sinh không thể nộp bài mới nhưng toàn bộ kết quả đã nộp và nhận xét Rubric sẽ được bảo toàn nguyên vẹn.",
            "Are you sure you want to archive this activity? Students will no longer be able to submit, but past records and rubric feedback will be preserved."
          )}
        </p>
      </TeacherScreen>
    </div>
  );
}
