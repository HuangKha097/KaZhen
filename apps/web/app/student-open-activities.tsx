"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchStudentMemberships, type StudentMembership } from "./classes-api";
import {
  createOrResumeStudentDraft,
  fetchOpenActivityDetail,
  fetchStudentDraft,
  fetchStudentOpenActivities,
  formatOpenActivityError,
  submitOpenDraft,
  type OpenActivityDetail,
  type OpenActivitySummary,
  type OpenSubmissionDraft,
  type SubmitOpenDraftResponse,
} from "./open-activities-api";
import { OpenDraftEngine, type DraftEngineState } from "./open-draft-engine";
import { SpeakingRecorder } from "./speaking-recorder";
import { WritingImageUploader } from "./writing-image-uploader";
import { fetchStudentProgress, type StudentProgress } from "./practice-api";
import { setPendingReward } from "./ui/reward-celebration";
import { CountUp } from "./ui/count-up";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { LoadingState } from "./ui/loading-state";
import { Modal } from "./ui/modal";
import { StudentOpenHistory } from "./student-open-history";
import { audioCoordinator } from "./audio-coordinator";

function formatDateTime(isoString: string | null): string {
  if (!isoString) return "—";
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(d);
  } catch {
    return isoString;
  }
}

export function StudentOpenActivitiesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  const [classes, setClasses] = useState<StudentMembership[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [loadingClasses, setLoadingClasses] = useState(false);

  const [activities, setActivities] = useState<OpenActivitySummary[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);
  const [openActivityError, setOpenActivityError] = useState<string | null>(null);

  // UX Filter & Popup Modal state
  const [kindFilter, setKindFilter] = useState<"all" | "speaking" | "writing">("all");
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [previewActivity, setPreviewActivity] = useState<OpenActivityDetail | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Active Draft Workspace state
  const [activeActivity, setActiveActivity] = useState<OpenActivityDetail | null>(null);
  const [isOpeningDraft, setIsOpeningDraft] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [engineState, setEngineState] = useState<DraftEngineState | null>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<SubmitOpenDraftResponse | null>(null);
  const [studentProgress, setStudentProgress] = useState<StudentProgress | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Keep legacy notes available for copying after the student removes them.
  const [removedSpeakingNotes, setRemovedSpeakingNotes] = useState<string | null>(null);
  const engineRef = useRef<OpenDraftEngine | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const mediaBusyRef = useRef(false);
  const mediaOwnerRef = useRef<OpenDraftEngine | null>(null);
  const submitBusyRef = useRef(false);
  const submitOperationRef = useRef<{ draftId: string; revision: number; key: string } | null>(null);
  const recordingMusicReleaseRef = useRef<(() => void) | null>(null);
  const releaseRecordingMusic = () => {
    recordingMusicReleaseRef.current?.();
    recordingMusicReleaseRef.current = null;
  };
  const handleRecordingStart = () => {
    // Retakes share one hold, lasting through preview, save and submit errors.
    if (recordingMusicReleaseRef.current) return () => {};
    const release = audioCoordinator.holdBackgroundMusic();
    recordingMusicReleaseRef.current = release;
    // Roll back a new hold if permission/start fails. An older take's hold stays.
    return () => {
      if (recordingMusicReleaseRef.current === release) releaseRecordingMusic();
    };
  };
  useEffect(() => () => {
    engineRef.current?.destroy(); engineRef.current = null;
    recordingMusicReleaseRef.current?.(); recordingMusicReleaseRef.current = null;
  }, []);
  // Bind callbacks to the engine rendered with this uploader, never a later draft.
  const workspaceEngine = engineRef.current;
  const prepareMutation = async () => {
    if (!workspaceEngine || workspaceEngine !== engineRef.current || mediaBusyRef.current || submitBusyRef.current) throw new Error(t("Đang xử lý bài làm. Vui lòng chờ.", "Please wait for the current operation."));
    mediaOwnerRef.current = workspaceEngine;
    mediaBusyRef.current = true; setMediaBusy(true);
    try { return await workspaceEngine.prepareMediaMutation(); }
    catch (err) {
      if (mediaOwnerRef.current === workspaceEngine) {
        mediaOwnerRef.current = null;
        mediaBusyRef.current = false; setMediaBusy(false);
      }
      throw err;
    }
  };
  const finishMutation = () => {
    if (!workspaceEngine || mediaOwnerRef.current !== workspaceEngine) return;
    workspaceEngine.finishMediaMutation();
    mediaOwnerRef.current = null;
    mediaBusyRef.current = false; setMediaBusy(false);
  };

  // Load approved classes
  const loadApprovedClasses = useCallback(async () => {
    if (!userId) return;
    setLoadingClasses(true);
    try {
      const token = await getToken();
      if (!token) return;
      const list = await fetchStudentMemberships(token);
      const approved = Array.isArray(list) ? list.filter((m) => m.status === "approved") : [];
      setClasses(approved);
      if (approved.length > 0 && !selectedClassId) {
        setSelectedClassId(approved[0]!.classId);
      }
    } catch {
      // silent fallback
    } finally {
      setLoadingClasses(false);
    }
  }, [getToken, selectedClassId, userId]);

  useEffect(() => {
    void loadApprovedClasses();
  }, [loadApprovedClasses]);

  // Load published open activities for selected class
  const loadActivities = useCallback(async () => {
    if (!userId || !selectedClassId) {
      setActivities([]);
      return;
    }

    setLoadingActivities(true);
    setActivitiesError(null);

    try {
      const token = await getToken();
      if (!token) return;

      const res = await fetchStudentOpenActivities(token, selectedClassId, 1, 50);
      const list = Array.isArray(res) ? res : (res as any)?.data || [];
      setActivities(list);
    } catch (err: any) {
      setActivitiesError(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      setLoadingActivities(false);
    }
  }, [getToken, locale, selectedClassId, userId]);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  // Preview activity instructions & rubric before starting draft
  const handlePreviewActivity = async (summary: OpenActivitySummary) => {
    if (previewLoading) return;
    setPreviewLoading(true);
    setOpenActivityError(null);
    try {
      const token = await getToken();
      if (!token) return;
      const detail = await fetchOpenActivityDetail(token, summary.activityId);
      setPreviewActivity(detail);
    } catch (err: any) {
      setOpenActivityError(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      setPreviewLoading(false);
    }
  };

  // Open draft workspace for an activity
  const handleOpenActivity = async (summary: OpenActivitySummary) => {
    if (isOpeningDraft) return;
    setIsOpeningDraft(true);
    setSubmitResult(null);
    setSubmitError(null);
    setOpenActivityError(null);
    setPreviewActivity(null);

    try {
      const token = await getToken();
      if (!token) return;

      // 1. Fetch activity detail
      const detail = await fetchOpenActivityDetail(token, summary.activityId);
      setActiveActivity(detail);

      // 2. Create or resume student draft
      const draftSlot = await createOrResumeStudentDraft(token, summary.activityId, {
        operationKey: `draft_slot_${detail.activityId}`,
      });

      // 3. Fetch full draft object
      const fullDraft = await fetchStudentDraft(token, draftSlot.draftId);
      // Work against the version pinned when this student started.
      setActiveActivity(await fetchOpenActivityDetail(token, summary.activityId, fullDraft.activityVersionId));

      // 4. Initialize draft engine
      if (engineRef.current) {
        engineRef.current.destroy();
      }

      const engine = new OpenDraftEngine({
        initialDraft: fullDraft,
        getToken,
        onStateChange: (newState) => {
          if (engineRef.current === engine) setEngineState(newState);
        },
        debounceMs: 1500,
      });

      engineRef.current = engine;
      releaseRecordingMusic();
      setEngineState(engine.getState());
      setRemovedSpeakingNotes(null);
      setWorkspaceOpen(true);
    } catch (err: any) {
      setOpenActivityError(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      setIsOpeningDraft(false);
    }
  };

  const handleCloseWorkspace = async () => {
    if (mediaBusyRef.current || submitBusyRef.current) return;
    if (engineRef.current) {
      await engineRef.current.flush();
      const latest = engineRef.current.getState();
      if (latest.isDirty || ["error", "conflict", "revoked", "saving"].includes(latest.status)) {
        setSubmitError(t("Bản nháp chưa lưu thành công. Nội dung vẫn được giữ trong cửa sổ này.", "The draft has not saved. Your edits are retained in this workspace."));
        return;
      }
      engineRef.current.destroy();
      engineRef.current = null;
    }
    releaseRecordingMusic();
    setWorkspaceOpen(false);
    setActiveActivity(null);
    setEngineState(null);
    setSubmitResult(null);
    setStudentProgress(null);
    setSubmitError(null);
    setRemovedSpeakingNotes(null);
  };

  const handleRemoveSpeakingNotes = () => {
    const engine = engineRef.current;
    if (!engine || mediaBusyRef.current || submitBusyRef.current) return;
    const state = engine.getState();
    if (["revoked", "conflict", "saving"].includes(state.status)) return;
    setRemovedSpeakingNotes(state.localContent.text);
    engine.updateText("");
    setSubmitError(null);
  };

  const handleSubmitDraft = async () => {
    if (!activeActivity || !engineState || !engineRef.current) return;
    if (mediaBusyRef.current || submitBusyRef.current || isComposing) return;

    // Content completeness check
    const content = engineState.localContent;
    const hasText = Boolean(content.text && content.text.trim().length > 0);
    const hasAudio = Boolean(content.audioAssetId);
    const hasImages = (content.imageAssetIds || []).length > 0;

    if (activeActivity.kind === "speaking" || activeActivity.methodPolicy === "audio") {
      if (hasText || hasImages) {
        setSubmitError(t(
          "Bài nói chỉ nhận bản ghi âm. Hãy bỏ ghi chú hoặc ảnh khỏi bản nháp trước khi nộp.",
          "Speaking submissions accept audio only. Remove notes or images from the draft before submitting."
        ));
        return;
      }
      if (!hasAudio) {
        setSubmitError(
          t(
            "Vui lòng ghi âm hoặc tải lên tệp âm thanh trước khi nộp bài.",
            "Please record or upload audio before submitting."
          )
        );
        return;
      }
    } else {
      if (activeActivity.methodPolicy === "text" && !hasText) {
        setSubmitError(
          t(
            "Vui lòng nhập nội dung bài viết chữ Hán trước khi nộp bài.",
            "Please enter your Chinese essay text before submitting."
          )
        );
        return;
      }
      if (activeActivity.methodPolicy === "image" && !hasImages) {
        setSubmitError(
          t(
            "Vui lòng tải lên ít nhất một ảnh bài viết tay trước khi nộp bài.",
            "Please upload at least one handwritten image before submitting."
          )
        );
        return;
      }
      if (activeActivity.methodPolicy === "text_image" && !hasText && !hasImages) {
        setSubmitError(
          t(
            "Vui lòng nhập nội dung văn bản hoặc tải lên ảnh bài viết tay trước khi nộp bài.",
            "Please enter text or upload an image before submitting."
          )
        );
        return;
      }
    }

    setSubmitError(null);
    setIsSubmitting(true);
    submitBusyRef.current = true;

    try {
      // 1. Flush any pending draft edits first
      await engineRef.current.flush();

      const token = await getToken();
      if (!token) throw new Error("Authentication required");

      const latestState = engineRef.current.getState();
      if (latestState.isDirty || ["error", "conflict", "revoked", "saving"].includes(latestState.status)) throw new Error(t("Bản nháp chưa lưu thành công. Hãy xử lý lỗi lưu trước khi nộp.", "Save or resolve the draft before submitting."));
      if (!submitOperationRef.current || submitOperationRef.current.draftId !== latestState.draftId || submitOperationRef.current.revision !== latestState.revision) {
        submitOperationRef.current = { draftId: latestState.draftId, revision: latestState.revision, key: `sub_${crypto.randomUUID()}` };
      }
      const operationKey = submitOperationRef.current.key;

      const res = await submitOpenDraft(token, latestState.draftId, {
        expectedRevision: latestState.revision,
        operationKey,
      });

      setSubmitResult(res);
      releaseRecordingMusic();

      let prog: StudentProgress | null = null;
      try {
        prog = await fetchStudentProgress(token);
        setStudentProgress(prog);
      } catch {
        // Fallback if network issue fetching progress
      }

      const progTotalXp = prog?.totalXp ?? (res.xpDelta || 0);
      const previousXp = Math.max(0, progTotalXp - (res.xpDelta || 0));
      const newXp = progTotalXp;
      const currentStreak = prog?.currentStreak ?? 0;
      const previousStreak =
        res.activityRecorded && currentStreak > 0
          ? Math.max(0, currentStreak - 1)
          : currentStreak;
      const hasChanged = (res.xpDelta || 0) > 0 || res.activityRecorded;

      if (hasChanged) {
        setPendingReward({
          previousXp,
          newXp,
          previousStreak,
          newStreak: currentStreak,
          xpAwarded: res.xpDelta || 0,
          hasChanged: true,
          timestamp: Date.now(),
        });
        window.dispatchEvent(new Event("kazhen:practice-completed"));
      }

      // Reload activities to reflect latest status
      if (selectedClassId) {
        void loadActivities();
      }
    } catch (err: any) {
      setSubmitError(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      setIsSubmitting(false);
      submitBusyRef.current = false;
    }
  };

  if (!userId || (classes || []).length === 0) {
    return userId ? <StudentOpenHistory getToken={getToken} /> : null;
  }

  const safeActivities = activities || [];
  const speakingCount = safeActivities.filter((a) => a.kind === "speaking").length;
  const writingCount = safeActivities.filter((a) => a.kind === "writing").length;
  const filteredActivities =
    kindFilter === "all"
      ? safeActivities
      : safeActivities.filter((a) => a.kind === kindFilter);

  return (
    <div className="space-y-6">
      {/* Class Selection & Filter Header Card */}
      <section className="rounded-2xl bg-white p-6 shadow-card border border-line space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
              <AppIcon name="writing" size={24} />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-ink truncate">
                {t("Bài nói & viết", "Speaking & Writing")}
              </h2>
              <p className="text-xs text-ink-muted">
                {t(
                  "Luyện tập bài tập mở và phát triển kỹ năng nói, viết.",
                  "Practice open activities to build speaking and writing skills."
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto max-w-full min-w-0">
            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              className="secondary min-h-11 text-xs font-semibold"
            >
              <AppIcon name="progress" size={16} />
              {t("Bài đã nộp & Phản hồi", "Submissions & Feedback")}
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="student-open-class-select"
                className="text-sm font-semibold text-ink whitespace-nowrap"
              >
                {t("Lớp học:", "Class:")}
              </label>
              <select
                id="student-open-class-select"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                disabled={loadingClasses || classes.length === 0}
                className="min-h-11 w-full sm:w-auto max-w-full min-w-0 rounded-xl border border-lavender bg-white px-3 py-2 text-sm font-medium shadow-sm transition hover:border-forest/50 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 truncate"
              >
                {classes.length === 0 ? (
                  <option value="">{t("Chưa tham gia lớp nào", "No classes joined")}</option>
                ) : (
                  classes.map((cls) => (
                    <option key={cls.classId} value={cls.classId}>
                      {cls.className || cls.classCode}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </div>

        {/* Kind Filter Pills */}
        {safeActivities.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line/60">
            <div className="ux-filter-pills" role="group" aria-label={t("Lọc loại bài tập", "Filter activity type")}>
              <button
                type="button"
                className="ux-pill"
                aria-pressed={kindFilter === "all"}
                onClick={() => setKindFilter("all")}
              >
                {t("Tất cả", "All")} ({safeActivities.length})
              </button>
              <button
                type="button"
                className="ux-pill"
                aria-pressed={kindFilter === "speaking"}
                onClick={() => setKindFilter("speaking")}
              >
                <AppIcon name="micro" size={14} />
                {t("Bài nói", "Speaking")} ({speakingCount})
              </button>
              <button
                type="button"
                className="ux-pill"
                aria-pressed={kindFilter === "writing"}
                onClick={() => setKindFilter("writing")}
              >
                <AppIcon name="writing" size={14} />
                {t("Bài viết", "Writing")} ({writingCount})
              </button>
            </div>
            <span className="text-xs text-ink-muted">
              {t("Bản nháp tự động lưu khi làm bài", "Drafts auto-save while working")}
            </span>
          </div>
        )}
      </section>

      {openActivityError && (
        <div
          className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center justify-between gap-3"
          role="alert"
        >
          <span>{openActivityError}</span>
          <button
            type="button"
            onClick={() => setOpenActivityError(null)}
            className="text-xs font-bold text-rose-900 underline shrink-0"
          >
            {t("Đóng", "Dismiss")}
          </button>
        </div>
      )}

      {/* Activities List */}
      {loadingActivities ? (
        <LoadingState label={t("Đang tải danh sách bài tập…", "Loading activities…")} />
      ) : activitiesError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          {activitiesError}
        </div>
      ) : filteredActivities.length === 0 ? (
        <div className="rounded-2xl border border-lavender/50 bg-white p-8 text-center shadow-card">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest/10 text-forest mb-3">
            <AppIcon name="writing" size={28} />
          </div>
          <h3 className="text-base font-bold text-ink">
            {t("Chưa có bài tập nào", "No activities available")}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            {t(
              "Giáo viên chưa giao bài nói hoặc viết nào cho mục lọc này.",
              "The teacher has not published any speaking or writing activities matching this filter."
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredActivities.map((act) => {
            const isSpeaking = act.kind === "speaking";
            return (
              <div
                key={act.activityId}
                className="flex flex-col justify-between rounded-2xl border border-lavender/40 bg-white p-5 shadow-card hover:shadow-md transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                        isSpeaking
                          ? "bg-sky-50 text-sky-700 border border-sky-200"
                          : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      }`}
                    >
                      <AppIcon name={isSpeaking ? "micro" : "writing"} size={14} />
                      {isSpeaking ? t("Bài nói", "Speaking") : t("Bài viết", "Writing")}
                    </span>

                    <span className="text-xs text-ink-muted">
                      {t("Cập nhật:", "Updated:")} {formatDateTime(act.updatedAt)}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-ink line-clamp-2 mb-2">
                    {act.title}
                  </h3>
                </div>

                <div className="mt-4 pt-4 border-t border-lavender/30 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePreviewActivity(act)}
                    disabled={previewLoading || isOpeningDraft}
                    className="secondary min-h-10 text-xs font-semibold"
                  >
                    <AppIcon name="book" size={15} />
                    {t("Xem đề & Rubric", "Preview & Rubric")}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenActivity(act)}
                    disabled={isOpeningDraft}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-forest/90 active:scale-95 disabled:opacity-50"
                  >
                    <AppIcon name="edit" size={16} />
                    {t("Làm bài", "Start assignment")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Submitted Work & Feedback Section */}
      <StudentOpenHistory getToken={getToken} />

      {/* Draft Workspace Modal */}
      <Modal
        open={workspaceOpen}
        onOpenChange={(open) => {
          if (!open) void handleCloseWorkspace();
        }}
        title={submitResult ? t("Biên nhận nộp bài", "Submission Receipt") : activeActivity?.title || t("Không gian làm bài", "Assignment workspace")}
        closeLabel={t("Đóng", "Close")}
        wide
      >
        {submitResult ? (
          <div className="space-y-6 py-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-forest/15 text-forest">
              <span className="animate-bump inline-flex shrink-0 items-center justify-center">
                <AppIcon name="streak" size={36} animated />
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-bold text-ink">
                {t("Nộp bài thành công!", "Submitted successfully!")}
              </h3>
              <p className="text-sm text-ink-muted">
                {t(
                  "Bài làm của bạn đã được ghi nhận vào hệ thống an toàn.",
                  "Your work has been securely committed to the system."
                )}
              </p>
            </div>

            {/* 3 Summary Grid Cards matching Quiz Completion */}
            <div className="grid gap-3 sm:grid-cols-3 text-left">
              <div className="rounded-xl bg-mint/25 border border-forest/20 p-3.5">
                <p className="text-[11px] font-semibold text-forest uppercase tracking-wider">
                  {t("XP lượt này", "XP this attempt")}
                </p>
                <p className="flex items-center gap-2 text-xl font-extrabold text-forest mt-1">
                  <span className="animate-bump inline-flex shrink-0 items-center justify-center">
                    <AppIcon name="xp" size={24} animated />
                  </span>
                  <span>
                    +<CountUp to={submitResult.xpDelta} from={0} duration={0.6} decimals={0} /> XP
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-canvas border border-line p-3.5">
                <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                  {t("Tổng XP", "Total XP")}
                </p>
                <p className="flex items-center gap-2 text-xl font-extrabold text-ink mt-1 tabular-nums">
                  <span
                    className="animate-bump inline-flex shrink-0 items-center justify-center"
                    style={{ animationDelay: "150ms" }}
                  >
                    <AppIcon name="star" size={24} animated />
                  </span>
                  <span>
                    <CountUp
                      to={studentProgress?.totalXp ?? (submitResult.xpDelta || 0)}
                      from={0}
                      duration={0.75}
                      decimals={0}
                    />{" "}
                    XP
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3.5">
                <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">
                  {t("Chuỗi hiện tại", "Current streak")}
                </p>
                <p className="flex items-center gap-2 text-xl font-extrabold text-amber-800 mt-1">
                  <span
                    className="animate-bump inline-flex shrink-0 items-center justify-center"
                    style={{ animationDelay: "300ms" }}
                  >
                    <AppIcon name="streak" size={24} animated />
                  </span>
                  <span>
                    {studentProgress ? (
                      <>
                        <CountUp
                          to={studentProgress.currentStreak}
                          from={0}
                          duration={0.6}
                          decimals={0}
                        />{" "}
                        {t("ngày", "days")}
                      </>
                    ) : (
                      <>
                        {submitResult.activityRecorded ? "1" : "—"}{" "}
                        {t("ngày", "days")}
                      </>
                    )}
                  </span>
                </p>
              </div>
            </div>

            {studentProgress && (
              <p className="text-xs text-ink-muted leading-relaxed pt-1 border-t border-line/60 text-left">
                {studentProgress.hasCompletedToday
                  ? t("Đã luyện hôm nay (giờ Việt Nam)", "Practiced today (Vietnam time)")
                  : t("Hôm nay cần luyện", "Practice today")}
                {" · "}
                {studentProgress.weekProtectionUsed
                  ? t(
                      `Ngày bảo vệ tuần này: ${studentProgress.weekProtectedDate}`,
                      `Protected day this week: ${studentProgress.weekProtectedDate}`
                    )
                  : t("Chưa dùng ngày bảo vệ tuần này", "Weekly protection unused")}
              </p>
            )}

            <div className="rounded-xl bg-lavender/20 p-4 text-left border border-lavender/40 text-xs text-ink-muted space-y-1.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-ink">{t("Mã bài nộp:", "Submission ID:")}</span>{" "}
                  <span className="font-mono">{submitResult.submissionId}</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 border border-sky-200">
                  {t("Lượt nộp #", "Submission revision #")}{submitResult.submissionRevision}
                </span>
              </div>
              <div>
                <span className="font-semibold text-ink">{t("Thời gian nộp:", "Submitted at:")}</span>{" "}
                {formatDateTime(submitResult.submittedAt)}
              </div>
              <div className="text-[11px] text-ink-muted/80 pt-1">
                {t(
                  "Giáo viên phụ trách lớp sẽ chấm điểm và phản hồi theo tiêu chí rubric đã công bố.",
                  "The teacher will review your submission based on the published rubric criteria."
                )}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => void handleCloseWorkspace()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-forest px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-forest/90 active:scale-95"
              >
                {t("Hoàn thành & Quay lại", "Done & Return")}
              </button>
            </div>
          </div>
        ) : activeActivity && engineState && (
          <div className="space-y-5">
            {/* Activity Meta & Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-lavender/15 p-3.5 border border-lavender/30">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    activeActivity.kind === "speaking"
                      ? "bg-sky-50 text-sky-700 border border-sky-200"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  }`}
                >
                  <AppIcon name={activeActivity.kind === "speaking" ? "micro" : "writing"} size={14} />
                  {activeActivity.kind === "speaking" ? t("Bài nói", "Speaking") : t("Bài viết", "Writing")}
                </span>

                <span className="text-xs text-ink-muted font-medium">
                  {t("Bản nháp #", "Draft revision #")}{engineState.revision}
                </span>
              </div>

              {/* Status Indicator Pill */}
              <div className="flex items-center gap-2">
                {engineState.status === "saving" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 border border-blue-200 animate-pulse">
                    <span className="h-2 w-2 rounded-full bg-blue-600 animate-ping" />
                    {t("Đang lưu…", "Saving…")}
                  </span>
                )}
                {engineState.status === "saved" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    <svg className="h-3 w-3 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                    </svg>
                    {t("Đã lưu lúc", "Saved at")} {formatDateTime(engineState.savedAt)}
                  </span>
                )}
                {engineState.status === "editing" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 border border-amber-200">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    {t("Chưa lưu", "Unsaved changes")}
                  </span>
                )}
                {engineState.status === "error" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 border border-red-200">
                    <span className="h-2 w-2 rounded-full bg-red-500" />
                    {t("Chưa thể lưu (lỗi kết nối)", "Failed to save (offline)")}
                  </span>
                )}
                {engineState.status === "conflict" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700 border border-orange-200 animate-bounce">
                    <span className="h-2 w-2 rounded-full bg-orange-500" />
                    {t("Xung đột phiên bản", "Revision conflict")}
                  </span>
                )}
                {engineState.status === "revoked" && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800 border border-red-300">
                    {t("Mất quyền truy cập", "Access revoked")}
                  </span>
                )}
              </div>
            </div>

            {/* 409 Conflict Dialog / Banner */}
            {engineState.status === "conflict" && engineState.conflictInfo && (
              <div className="rounded-xl border border-orange-300 bg-orange-50 p-4 text-orange-950 space-y-3" role="alert">
                <div className="flex items-start gap-2.5">
                  <span className="text-xl">⚠️</span>
                  <div>
                    <h4 className="font-bold text-sm text-orange-900">
                      {t("Phát hiện xung đột chỉnh sửa từ tab khác", "Edit conflict detected from another tab")}
                    </h4>
                    <p className="text-xs text-orange-800 mt-1">
                      {t(
                        `Nội dung đã được lưu từ một phiên làm việc khác (phiên bản máy chủ: #${engineState.conflictInfo.serverRevision}). Các thay đổi bạn vừa gõ ở tab này vẫn được giữ an toàn bên dưới. Vui lòng chọn cách xử lý:`,
                        `The draft was saved in another session (server revision #${engineState.conflictInfo.serverRevision}). Your recent edits in this tab are preserved below. Please choose:`
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.keepLocalAndOverwrite()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-orange-700 active:scale-95"
                  >
                    {t("Giữ bản của tôi & lưu đè", "Keep my edits & overwrite")}
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.discardAndLoadServer()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-bold text-orange-800 shadow-sm hover:bg-orange-100 active:scale-95"
                  >
                    {t("Nạp bản từ máy chủ", "Load server version")}
                  </button>
                </div>
              </div>
            )}

            {/* Instructions */}
            <div className="rounded-xl border border-lavender/50 bg-stone-50 p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                {t("Hướng dẫn từ giáo viên", "Teacher instructions")}
              </h4>
              <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {activeActivity.instructions}
              </p>
            </div>

            {/* Rubric Criteria Guide */}
            {activeActivity.rubric.length > 0 && (
              <details className="rounded-xl border border-lavender/50 bg-white p-3.5 group">
                <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-ink flex items-center justify-between">
                  <span>
                    {t("Bảng tiêu chí chấm điểm (Rubric)", "Grading criteria (Rubric)")} ({activeActivity.rubric.length})
                  </span>
                  <span className="text-ink-muted text-xs transition group-open:rotate-180">▼</span>
                </summary>
                <div className="mt-3 space-y-2 pt-2 border-t border-lavender/30">
                  {activeActivity.rubric.map((crit) => (
                    <div key={crit.id} className="flex items-start justify-between gap-3 text-xs">
                      <div>
                        <span className="font-semibold text-ink">{crit.name}</span>
                        {crit.description && (
                          <p className="text-ink-muted mt-0.5">{crit.description}</p>
                        )}
                      </div>
                      <div className="shrink-0 font-medium text-forest">
                        {crit.maxScore}đ ({t("Hệ số", "Weight")} {crit.weight})
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Speaking Recorder Component */}
            {activeActivity.kind === "speaking" && (
              <SpeakingRecorder
                key={engineState.draftId}
                draftId={engineState.draftId}
                expectedRevision={engineState.revision}
                currentAudioAssetId={engineState.localContent.audioAssetId}
                getToken={getToken}
                onRecordingStart={handleRecordingStart}
                prepareMutation={prepareMutation}
                onMutationFinished={finishMutation}
                onAssetAttached={(assetId, newRevision) => {
                  if (workspaceEngine !== engineRef.current) return;
                  workspaceEngine?.applyServerAssetUpdate(
                    assetId,
                    workspaceEngine.getState().localContent.imageAssetIds,
                    newRevision
                  );
                }}
                onAssetDetached={(_detachedId, newRevision) => {
                  if (workspaceEngine !== engineRef.current) return;
                  workspaceEngine?.applyServerAssetUpdate(
                    null,
                    workspaceEngine.getState().localContent.imageAssetIds,
                    newRevision
                  );
                }}
                disabled={mediaBusy || isSubmitting || engineState.status === "revoked" || engineState.status === "conflict"}
              />
            )}

            {/* Writing Image Uploader Component */}
            {activeActivity.kind === "writing" &&
              (activeActivity.methodPolicy === "image" ||
                activeActivity.methodPolicy === "text_image") && (
                <WritingImageUploader
                  key={engineState.draftId}
                  draftId={engineState.draftId}
                  expectedRevision={engineState.revision}
                  currentImageAssetIds={engineState.localContent.imageAssetIds || []}
                  getToken={getToken}
                  prepareMutation={prepareMutation}
                  onMutationFinished={finishMutation}
                  onAssetAttached={(assetId, newRevision) => {
                    if (!workspaceEngine || workspaceEngine !== engineRef.current) return;
                    const currentImages = workspaceEngine.getState().localContent.imageAssetIds;
                    const updated = currentImages.includes(assetId)
                      ? currentImages
                      : [...currentImages, assetId];
                    workspaceEngine.applyServerAssetUpdate(
                      workspaceEngine.getState().localContent.audioAssetId,
                      updated,
                      newRevision
                    );
                  }}
                  onAssetDetached={(detachedId, newRevision) => {
                    if (!workspaceEngine || workspaceEngine !== engineRef.current) return;
                    const updated = workspaceEngine.getState().localContent.imageAssetIds.filter(
                      (id) => id !== detachedId
                    );
                    workspaceEngine.applyServerAssetUpdate(
                      workspaceEngine.getState().localContent.audioAssetId,
                      updated,
                      newRevision
                    );
                  }}
                  disabled={mediaBusy || isSubmitting || engineState.status === "revoked" || engineState.status === "conflict"}
                />
              )}

            {activeActivity.kind === "speaking" && (engineState.localContent.text.trim() || removedSpeakingNotes) && (
              <div className="space-y-3 rounded-xl border border-lavender p-4">
                <p className="text-sm text-ink">
                  {engineState.localContent.text.trim()
                    ? t("Bài nói chỉ nhận bản ghi âm. Bản nháp cũ đang có ghi chú; hãy sao chép nếu cần rồi bỏ ghi chú khỏi bài nói để nộp.", "Speaking submissions accept audio only. This older draft contains notes; copy them if needed, then remove them from the speaking draft to submit.")
                    : t("Đã bỏ ghi chú khỏi bài nói, bản ghi âm vẫn được giữ. Nội dung cũ bên dưới còn có thể sao chép trước khi đóng cửa sổ.", "Notes removed from the speaking draft; your recording is retained. You can copy the previous notes below before closing this workspace.")}
                </p>
                <pre className="whitespace-pre-wrap break-words rounded-lg bg-stone-50 p-3 text-sm text-ink select-text">
                  {engineState.localContent.text.trim() ? engineState.localContent.text : removedSpeakingNotes}
                </pre>
                {engineState.localContent.text.trim() && (
                  <button type="button" onClick={handleRemoveSpeakingNotes}
                    disabled={mediaBusy || isSubmitting || ["revoked", "conflict", "saving"].includes(engineState.status)}
                    className="rounded-xl border border-lavender px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
                    {t("Bỏ ghi chú khỏi bài nói", "Remove notes from speaking draft")}
                  </button>
                )}
              </div>
            )}

            {/* Writing text editor; speaking submissions contain audio only. */}
            {activeActivity.kind === "writing" && (activeActivity.methodPolicy === "text" ||
              activeActivity.methodPolicy === "text_image" ||
              !activeActivity.methodPolicy) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="open-draft-textarea"
                    className="text-xs font-bold uppercase tracking-wider text-ink"
                  >
                    {t("Nội dung bài viết chữ Hán", "Chinese written submission")}
                  </label>
                  <span className="text-xs text-ink-muted">
                    {Array.from((engineState.localContent.text || "").normalize("NFC")).length} / 5000{" "}
                    {t("ký tự", "characters")}
                  </span>
                </div>

                <textarea
                  id="open-draft-textarea"
                  rows={8}
                  value={engineState.localContent.text}
                  onChange={(e) => engineRef.current?.updateText(e.target.value)}
                  onCompositionStart={() => setIsComposing(true)}
                  onCompositionEnd={(e) => {
                    setIsComposing(false);
                    engineRef.current?.updateText(e.currentTarget.value);
                  }}
                  onKeyDown={(e) => {
                    if (isComposing && e.key === "Enter") {
                      // Prevent premature form actions during Hanzi IME character selection
                      e.stopPropagation();
                    }
                  }}
                  disabled={mediaBusy || isSubmitting || engineState.status === "revoked" || engineState.status === "conflict"}
                  placeholder={
                    t(
                          "Nhập nội dung bài viết chữ Hán của bạn tại đây (hỗ trợ bộ gõ Pinyin/Wubi)…",
                          "Type your Chinese written essay here (supports Pinyin/Wubi IME)…"
                        )
                  }
                  className="w-full rounded-xl border border-lavender p-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 disabled:bg-stone-100 disabled:opacity-60 resize-y"
                />
              </div>
            )}

            {/* Error Message */}
            {engineState.errorMessage && engineState.status !== "conflict" && (
              <p className="text-xs text-red-600 font-medium">
                {engineState.errorMessage}
              </p>
            )}

            {/* Submit Error Banner */}
            {submitError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800" role="alert">
                {submitError}
              </div>
            )}

            {/* Workspace Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-lavender/40">
              <button
                type="button"
                onClick={() => void handleCloseWorkspace()}
                disabled={isSubmitting}
                className="rounded-xl border border-lavender px-4 py-2 text-sm font-semibold text-ink hover:bg-stone-50 disabled:opacity-50"
              >
                {t("Đóng lại", "Close")}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.flush()}
                  disabled={
                    !engineState.isDirty ||
                    engineState.status === "saving" ||
                    engineState.status === "conflict" ||
                    engineState.status === "revoked" ||
                    isSubmitting
                  }
                  className="rounded-xl bg-forest/10 px-4 py-2 text-sm font-bold text-forest transition hover:bg-forest/20 active:scale-95 disabled:opacity-50"
                >
                  {engineState.status === "saving"
                    ? t("Đang lưu…", "Saving…")
                    : t("Lưu nháp", "Save draft")}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSubmitDraft()}
                  disabled={
                    engineState.status === "saving" ||
                    engineState.status === "conflict" ||
                    engineState.status === "revoked" ||
                    isSubmitting
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-forest px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-forest/90 active:scale-95 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      {t("Đang nộp…", "Submitting…")}
                    </>
                  ) : (
                    <>
                      <AppIcon name="edit" size={16} />
                      {t("Nộp bài", "Submit assignment")}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Preview Instructions & Rubric Modal */}
      <Modal
        open={!!previewActivity}
        onOpenChange={(open) => {
          if (!open) setPreviewActivity(null);
        }}
        title={previewActivity?.title || t("Chi tiết đề bài & Tiêu chí chấm", "Assignment & Rubric Preview")}
        subtitle={
          previewActivity
            ? previewActivity.kind === "speaking"
              ? t("Bài tập Nói (Ghi âm / Tải lên tệp âm thanh)", "Speaking Assignment (Record or Upload Audio)")
              : t("Bài tập Viết (Văn bản chữ Hán / Ảnh viết tay)", "Writing Assignment (Chinese Text / Handwritten Image)")
            : undefined
        }
        closeLabel={t("Đóng", "Close")}
      >
        {previewActivity && (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-canvas p-4 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-forest">
                {t("Đề bài & Hướng dẫn từ giáo viên", "Teacher Instructions")}
              </p>
              <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {previewActivity.instructions}
              </p>
            </div>

            {previewActivity.rubric.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {t("Bảng tiêu chí chấm điểm (Rubric)", "Grading Rubric Criteria")} ({previewActivity.rubric.length})
                </p>
                <div className="divide-y divide-line rounded-xl border border-line bg-white overflow-hidden">
                  {previewActivity.rubric.map((crit) => (
                    <div key={crit.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-bold text-ink">{crit.name}</p>
                        {crit.description && (
                          <p className="text-ink-muted leading-relaxed">{crit.description}</p>
                        )}
                      </div>
                      <span className="badge bg-mint/60 text-forest font-bold shrink-0">
                        {crit.maxScore}đ · {t("Hệ số", "Weight")} {crit.weight}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-line">
              <button
                type="button"
                onClick={() => setPreviewActivity(null)}
                className="secondary text-xs min-h-10"
              >
                {t("Để sau", "Close")}
              </button>
              <button
                type="button"
                disabled={isOpeningDraft}
                onClick={() => {
                  const summary = safeActivities.find((a) => a.activityId === previewActivity.activityId);
                  if (summary) {
                    void handleOpenActivity(summary);
                  }
                }}
                className="primary text-xs min-h-10"
              >
                <AppIcon name="edit" size={16} />
                {t("Bắt đầu làm bài ngay", "Start assignment now")}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Submissions & Teacher Feedback Popup Modal */}
      <Modal
        open={historyModalOpen}
        onOpenChange={setHistoryModalOpen}
        title={t("Bài đã nộp & Phản hồi của giáo viên", "Submitted Work & Teacher Feedback")}
        subtitle={t(
          "Xem toàn bộ lịch sử nộp bài Nói / Viết và điểm chấm theo tiêu chí Rubric.",
          "Inspect your Speaking / Writing submissions and Rubric feedback."
        )}
        closeLabel={t("Đóng", "Close")}
        wide
      >
        <StudentOpenHistory getToken={getToken} embedded />
      </Modal>
    </div>
  );
}
