"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  createOrResumeStudentDraft,
  fetchOpenActivityDetail,
  fetchStudentDraft,
  formatOpenActivityError,
  submitOpenDraft,
  type OpenActivityDetail,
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
import { SkeletonBlock, SkeletonStatus } from "./ui/loading-state";
import { WritingNote } from "./writing-note";
import { Mascot } from "./mascot/mascot";
import { classroomAssignmentHref, classroomHref } from "./classroom-navigation";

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

export function AssignmentPageSkeleton({ preview }: { preview: boolean }) {
  const { t } = useUi();
  return (
    <SkeletonStatus label={t("Đang mở bài…", "Opening assignment…")}>
      <div className="classroom-flow mx-auto w-full max-w-4xl">
        <SkeletonBlock className="h-11 w-32" />
        <div className="space-y-2">
          <SkeletonBlock className="h-4 w-28" />
          <SkeletonBlock className="h-9 w-64 max-w-full" />
        </div>
        <AssignmentBodySkeleton preview={preview} />
      </div>
    </SkeletonStatus>
  );
}

function AssignmentBodySkeleton({ preview }: { preview: boolean }) {
  return <div className="surface space-y-4 p-5">
    <SkeletonBlock className="h-5 w-1/3" />
    <SkeletonBlock className="h-20 w-full rounded-xl" />
    {!preview && <SkeletonBlock className="h-48 w-full rounded-xl" />}
  </div>;
}


export function StudentAssignmentWorkspace({ classId, activityId, className, preview, skill }: {
  classId: string;
  activityId: string;
  className: string;
  preview: boolean;
  skill?: string;
}) {
  const { getToken } = useAuth();
  const { locale, t } = useUi();
  const getTokenRef = useRef(getToken);
  useEffect(() => { getTokenRef.current = getToken; }, [getToken]);
  const router = useRouter();
  const backHref = classroomHref(classId, "assignments", skill);
  const [activeActivity, setActiveActivity] = useState<OpenActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code?: string; message?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const leavingRef = useRef(false);
  const [engineState, setEngineState] = useState<DraftEngineState | null>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [writingMode, setWritingMode] = useState<"text" | "image">("text");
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

  useEffect(() => {
    let active = true;
    async function openAssignment() {
      setLoading(true);
      setLoadError(null);
      try {
        const token = await getTokenRef.current();
        if (!active) return;
        if (!token) throw { code: "SESSION_EXPIRED" };
        const detail = await fetchOpenActivityDetail(token, activityId);
        if (!active) return;
        if (detail.classId !== classId || detail.activityId !== activityId) {
          throw { code: "OPEN_RESOURCE_NOT_FOUND" };
        }
        if (preview) {
          setActiveActivity(detail);
          return;
        }
        const slot = await createOrResumeStudentDraft(token, activityId, { operationKey: "draft_slot_" + detail.activityId });
        if (!active) return;
        const draft = await fetchStudentDraft(token, slot.draftId);
        if (!active) return;
        if (draft.classId !== classId) throw { code: "OPEN_RESOURCE_NOT_FOUND" };
        const pinned = detail.versionId === draft.activityVersionId
          ? detail
          : await fetchOpenActivityDetail(token, activityId, draft.activityVersionId);
        if (!active) return;
        const engine = new OpenDraftEngine({
          initialDraft: draft,
          getToken: () => getTokenRef.current(),
          onStateChange: state => { if (engineRef.current === engine) setEngineState(state); },
        });
        engineRef.current = engine;
        setEngineState(engine.getState());
        setWritingMode(!draft.content.text.trim() && draft.content.imageAssetIds.length ? "image" : "text");
        setActiveActivity(pinned);
      } catch (error) {
        if (active) setLoadError(error as { code?: string; message?: string });
      } finally {
        if (active) setLoading(false);
      }
    }
    void openAssignment();
    return () => {
      active = false;
      const engine = engineRef.current;
      engineRef.current = null;
      if (engine) {
        // In-app navigation can unmount the workspace before the debounce expires.
        void engine.flush().finally(() => engine.destroy());
      }
    };
  }, [activityId, classId, preview, retry]);

  useEffect(() => {
    if (submitResult || (!engineState?.isDirty && !mediaBusy && !isSubmitting)) return;
    function warnOnUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnOnUnload);
    return () => window.removeEventListener("beforeunload", warnOnUnload);
  }, [engineState?.isDirty, isSubmitting, mediaBusy, submitResult]);

  const handleCloseWorkspace = async () => {
    if (mediaBusyRef.current || submitBusyRef.current || leavingRef.current) return;
    leavingRef.current = true;
    const engine = engineRef.current;
    if (engine && !submitResult) {
      await engine.flush();
      const latest = engine.getState();
      if (latest.isDirty || ["error", "conflict", "revoked", "saving"].includes(latest.status)) {
        setSubmitError(t("Bản nháp chưa lưu được. Hãy thử lưu lại trước khi rời bài.", "Your draft could not be saved. Try saving again before leaving."));
        leavingRef.current = false;
        return;
      }
    }
    router.push(backHref);
  };
  // Bind callbacks to the engine rendered with this uploader, never a later draft.
  const workspaceEngine = engineRef.current;
  const prepareMutation = async () => {
    if (!workspaceEngine || workspaceEngine !== engineRef.current || mediaBusyRef.current || submitBusyRef.current || leavingRef.current) throw new Error(t("Đang xử lý bài làm. Vui lòng chờ.", "Please wait for the current operation."));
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
    const engine = engineRef.current;
    if (!activeActivity || !engineState || !engine) return;
    if (mediaBusyRef.current || submitBusyRef.current || leavingRef.current || isComposing) return;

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
      await engine.flush();

      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };

      const latestState = engine.getState();
      if (latestState.isDirty || ["error", "conflict", "revoked", "saving"].includes(latestState.status)) {
        setSubmitError(t("Bản nháp chưa lưu thành công. Hãy xử lý lỗi lưu trước khi nộp.", "Save or resolve the draft before submitting."));
        return;
      }
      if (!submitOperationRef.current || submitOperationRef.current.draftId !== latestState.draftId || submitOperationRef.current.revision !== latestState.revision) {
        submitOperationRef.current = { draftId: latestState.draftId, revision: latestState.revision, key: `sub_${crypto.randomUUID()}` };
      }
      const operationKey = submitOperationRef.current.key;

      const res = await submitOpenDraft(token, latestState.draftId, {
        expectedRevision: latestState.revision,
        operationKey,
      });

      setSubmitResult(res);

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

    } catch (err: any) {
      setSubmitError(formatOpenActivityError(err.code, err.message, locale));
    } finally {
      setIsSubmitting(false);
      submitBusyRef.current = false;
    }
  };


  return (
    <section className="classroom-flow mx-auto w-full max-w-4xl" aria-labelledby="assignment-page-title">
      <div className="classroom-toolbar">
        <Link className="classroom-text-link" href={backHref} aria-disabled={mediaBusy || isSubmitting} onNavigate={event => {
          if (!engineRef.current) return;
          event.preventDefault();
          void handleCloseWorkspace();
        }}>
          <AppIcon name="back" size={18} />{t("Về bài ôn tập", "Back to assignments")}
        </Link>
      </div>
      <header className="classroom-page-title">
        <p>{className}</p>
        <h1 id="assignment-page-title">{activeActivity?.title ?? (preview ? t("Xem đề bài", "Assignment preview") : t("Làm bài", "Assignment"))}</h1>
      </header>
      {loading ? (
        <SkeletonStatus label={t("Đang mở bài…", "Opening assignment…")}>
          <AssignmentBodySkeleton preview={preview} />
        </SkeletonStatus>
      ) : loadError ? (
        <div className="classroom-message classroom-toolbar" role="alert">
          <p>{formatOpenActivityError(loadError.code || "ERROR", loadError.message || "", locale)}</p>
          <button type="button" className="classroom-text-link" onClick={() => setRetry(value => value + 1)}>{t("Thử lại", "Try again")}</button>
        </div>
      ) : preview && activeActivity ? (
        <div className="space-y-5">
          <AssignmentInstructions activity={activeActivity} expanded />
          <Link href={classroomAssignmentHref(classId, activityId, { skill })} replace className="primary">
            {t("Làm bài", "Start assignment")}<AppIcon name="next" size={18} />
          </Link>
        </div>
      ) :
        submitResult ? (
          <div className="surface space-y-6 p-5 text-center sm:p-7">
            <Mascot pose="completed" size={112} />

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
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 border border-sky-200">
                  {t("Lượt nộp ", "Submission ")}{submitResult.submissionRevision}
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
                {t("Về bài ôn tập", "Back to assignments")}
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
                    <AppIcon name="check" size={14} />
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
                  <span className="text-xl"><AppIcon name="warning" size={16} /></span>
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

            <AssignmentInstructions activity={activeActivity} />

            {/* Speaking Recorder Component */}
            {activeActivity.kind === "speaking" && (
              <SpeakingRecorder
                key={engineState.draftId}
                draftId={engineState.draftId}
                expectedRevision={engineState.revision}
                currentAudioAssetId={engineState.localContent.audioAssetId}
                getToken={getToken}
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

            {activeActivity.kind === "writing" && activeActivity.methodPolicy === "text_image" && (
              <div className="ux-filter-pills" role="group" aria-label={t("Cách làm bài viết", "Writing method")}>
                <button type="button" className="ux-pill" aria-pressed={writingMode === "text"} disabled={isComposing || mediaBusy || isSubmitting} onClick={() => setWritingMode("text")}>
                  <AppIcon name="writing" size={16} /> {t("Gõ bài viết", "Type answer")}
                </button>
                <button type="button" className="ux-pill" aria-pressed={writingMode === "image"} disabled={isComposing || mediaBusy || isSubmitting} onClick={() => setWritingMode("image")}>
                  <AppIcon name="image" size={16} /> {t("Ảnh viết tay", "Handwritten photos")}
                  {engineState.localContent.imageAssetIds.length > 0 && <span>({engineState.localContent.imageAssetIds.length})</span>}
                </button>
              </div>
            )}

            {/* Writing Image Uploader Component */}
            {activeActivity.kind === "writing" &&
              (activeActivity.methodPolicy === "image" ||
                (activeActivity.methodPolicy === "text_image" && writingMode === "image")) && (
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
                    : t("Đã bỏ ghi chú khỏi bài nói, bản ghi âm vẫn được giữ. Nội dung cũ bên dưới còn có thể sao chép trước khi rời bài.", "Notes removed from the speaking draft; your recording is retained. You can copy the previous notes below before leaving this assignment.")}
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
              (activeActivity.methodPolicy === "text_image" && writingMode === "text") ||
              !activeActivity.methodPolicy) && (
              <WritingNote
                text={engineState.localContent.text}
                textMarks={engineState.localContent.textMarks}
                disabled={mediaBusy || isSubmitting || engineState.status === "revoked" || engineState.status === "conflict"}
                onChange={(text, marks) => engineRef.current?.updateText(text, marks)}
                onComposing={setIsComposing}
              />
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
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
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
    </section>
  );
}

function AssignmentInstructions({ activity, expanded = false }: { activity: OpenActivityDetail; expanded?: boolean }) {
  const { t } = useUi();
  return (
    <div className="space-y-3">
      {/* Instructions */}
      <div className="rounded-xl border border-lavender/50 bg-stone-50 p-4">
        <h4 className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
          {t("Hướng dẫn từ giáo viên", "Teacher instructions")}
        </h4>
        <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
          {activity.instructions}
        </p>
      </div>

      {/* Rubric Criteria Guide */}
      {activity.rubric.length > 0 && (
        <details open={expanded || undefined} className="rounded-xl border border-lavender/50 bg-white p-3.5 group">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-ink flex items-center justify-between">
            <span>
              {t("Tiêu chí chấm điểm", "Grading criteria")} ({activity.rubric.length})
            </span>
            <span className="text-ink-muted text-xs transition group-open:rotate-180"><AppIcon name="down" size={16} /></span>
          </summary>
          <div className="mt-3 space-y-2 pt-2 border-t border-lavender/30">
            {activity.rubric.map((crit) => (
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

    </div>
  );
}
