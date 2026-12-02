"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { Modal } from "./ui/modal";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import { AudioPlayer } from "./audio-player";
import { TeacherAudioField } from "./teacher-audio-field";
import { lessonActivitySchema, lessonFormSchema, lessonMatchingSchema, lessonQuizSchema } from "./form-validation";
import { TeacherReviewResults } from "./teacher-review-results";
import { AuthoringSchedule, type ScheduleInput } from "./ui/authoring-schedule";
import { fromLocalDateTimeInput, toLocalDateTimeInput } from "./open-schedule";
import { TeacherPdfReview } from "./teacher-pdf-review";
import { Mascot } from "./mascot/mascot";
import {
  addActivity,
  archiveLesson,
  createDraftVersion,
  createLesson,
  deleteActivity,
  evaluatePublishChecklist,
  fetchLessonDetail,
  fetchTeacherLessons,
  formatLessonError,
  publishLesson,
  updateActivity,
  updateLesson,
  type Activity,
  type ActivityUnit,
  type Lesson,
  type LessonDetail,
  type PrePublishChecklist,
} from "./lessons-api";
import { fetchTeacherClasses, type TeacherClass } from "./classes-api";

function ReviewSettingsFields({ schedule, setSchedule, passScore, setPassScore }: {
  schedule: ScheduleInput; setSchedule: (value: ScheduleInput) => void;
  passScore: string; setPassScore: (value: string) => void;
}) {
  const { t } = useUi();
  return <>
    <AuthoringSchedule value={schedule} onChange={setSchedule} closeLabel={t("Đóng lượt mới lúc", "New attempts close at")} />
    <fieldset className="authoring-group">
      <legend>{t("Chấm điểm", "Scoring")}</legend>
      <p className="text-sm text-ink-muted">{t("Chấm tự động theo đáp án đúng. Các câu có cùng trọng số trên thang 100.", "Answers are graded automatically. Each question counts equally toward 100.")}</p>
      <label>{t("Ngưỡng đạt trên 100 (tùy chọn)", "Passing score out of 100 (optional)")}
        <input className="input sm:max-w-44" type="number" min={0} max={100} step={1} value={passScore} onChange={event => setPassScore(event.target.value)} />
      </label>
    </fieldset>
  </>;
}

function reviewSettings(schedule: ScheduleInput, passScore: string) {
  const opensAt = fromLocalDateTimeInput(schedule.opensAt);
  const closesAt = fromLocalDateTimeInput(schedule.closesAt);
  if (opensAt && closesAt && opensAt >= closesAt) throw { code: "LESSON_REVIEW_SCHEDULE" };
  const score = passScore.trim() ? Number(passScore) : null;
  if (score !== null && (!Number.isInteger(score) || score < 0 || score > 100)) throw { code: "LESSON_REVIEW_SCORE" };
  return { opensAt, closesAt, passScore: score };
}

function StatusBadge({ status }: { status: "draft" | "published" | "archived" }) {
  const { t } = useUi();
  switch (status) {
    case "published":
      return (
        <span className="badge bg-mint text-forest font-semibold">
          <span aria-hidden="true"><AppIcon name="check" size={20} /> </span>
          {t("Đã xuất bản", "Published")}
        </span>
      );
    case "draft":
      return (
        <span className="badge bg-[#fef3c7] text-[#92400e] font-semibold">
          <span aria-hidden="true"><AppIcon name="edit" size={20} /> </span>
          {t("Bản nháp", "Draft")}
        </span>
      );
    case "archived":
      return (
        <span className="badge bg-[#f3f4f6] text-[#4b5563] font-semibold">
          <span aria-hidden="true"><AppIcon name="archive" size={20} /> </span>
          {t("Đã lưu trữ", "Archived")}
        </span>
      );
  }
}

export function TeacherLessonsSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  // Navigation: "list" | "edit"
  const [view, setView] = useState<"list" | "edit">("list");
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  // Lesson list state
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [filter, setFilter] = useState<"all" | "draft" | "published" | "archived">("all");

  // Teacher classes
  const [classes, setClasses] = useState<TeacherClass[]>([]);

  // Current lesson detail in editor
  const [lessonDetail, setLessonDetail] = useState<LessonDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createFromPdf, setCreateFromPdf] = useState(false);
  const [newSchedule, setNewSchedule] = useState<ScheduleInput>({ opensAt: "", closesAt: "" });
  const [newPassScore, setNewPassScore] = useState("");
  const [editSchedule, setEditSchedule] = useState<ScheduleInput>({ opensAt: "", closesAt: "" });
  const [editPassScore, setEditPassScore] = useState("");
  const [quickPublishPdf, setQuickPublishPdf] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newScope, setNewScope] = useState<"public" | "class">("public");
  const [newClassId, setNewClassId] = useState<string>("");
  const [creatingLesson, setCreatingLesson] = useState(false);
  const [createError, setCreateError] = useState("");
  const [resultsLesson, setResultsLesson] = useState<Lesson | null>(null);

  // Edit Lesson Metadata Form State
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editScope, setEditScope] = useState<"public" | "class">("public");
  const [editClassId, setEditClassId] = useState("");
  const [readingText, setReadingText] = useState("");
  const [readingPinyin, setReadingPinyin] = useState("");
  const [readingTranslation, setReadingTranslation] = useState("");
  const [readingAudioId, setReadingAudioId] = useState("");
  const [uploadingReadingAudio, setUploadingReadingAudio] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaFeedback, setMetaFeedback] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // Add Activity State
  const [showAddActivity, setShowAddActivity] = useState(false);
  const [showPdfReview, setShowPdfReview] = useState(false);
  const [actType, setActType] = useState<"quiz" | "matching">("quiz");
  const [actTitle, setActTitle] = useState("");
  const [actInstructions, setActInstructions] = useState("");
  const [addingActivity, setAddingActivity] = useState(false);
  const [actError, setActError] = useState("");

  // Quiz unit creation form
  const [qPrompt, setQPrompt] = useState("");
  const [qPinyin, setQPinyin] = useState("");
  const [qTranslation, setQTranslation] = useState("");
  const [qAudioId, setQAudioId] = useState("");
  const [uploadingQuestionAudio, setUploadingQuestionAudio] = useState(false);
  const [qRequiresAudio, setQRequiresAudio] = useState(false);
  const [qOptions, setQOptions] = useState<string[]>(["", "", "", ""]);
  const [qCorrectAnswer, setQCorrectAnswer] = useState("");
  const [qExplanation, setQExplanation] = useState("");

  // Matching pair creation form
  const [matchPairs, setMatchPairs] = useState<{ prompt: string; pinyin: string; translation: string }[]>([
    { prompt: "", pinyin: "", translation: "" },
    { prompt: "", pinyin: "", translation: "" },
  ]);

  // Preview & Publish Checklist Modal
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // Confirmation Modals (replacing window.confirm / alert)
  const [confirmDeleteActId, setConfirmDeleteActId] = useState<string | null>(null);
  const [confirmArchiveLessonId, setConfirmArchiveLessonId] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);

  // Load Lessons and Classes
  const loadLessons = useCallback(async () => {
    if (!userId) return;
    setListLoading(true);
    setListError("");
    try {
      const token = await getToken();
      if (!token) return;
      const [lessonList, classList] = await Promise.all([
        fetchTeacherLessons(token),
        fetchTeacherClasses(token),
      ]);
      setLessons(lessonList);
      setClasses(classList);
    } catch (err: any) {
      setListError(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    } finally {
      setListLoading(false);
    }
  }, [userId, getToken, locale]);

  useEffect(() => {
    loadLessons();
  }, [loadLessons]);

  // Load Single Lesson Detail
  const openLessonEditor = useCallback(
    async (lessonId: string, importPdf = false) => {
      setSelectedLessonId(lessonId);
      setView("edit");
      setDetailLoading(true);
      setDetailError("");
      setMetaFeedback(null);
      setPublishFeedback(null);
      setActionErrorMsg(null);
      setShowAddActivity(false);
      setShowPdfReview(false);
      setQuickPublishPdf(importPdf);

      try {
        const token = await getToken();
        if (!token) return;
        const detail = await fetchLessonDetail(token, lessonId);
        setLessonDetail(detail);

        // Populate metadata fields
        setEditTitle(detail.title || "");
        setEditDescription(detail.description || "");
        setEditScope(detail.scope || "public");
        setEditClassId(detail.classId || "");
        setEditSchedule({ opensAt: toLocalDateTimeInput(detail.opensAt ?? null), closesAt: toLocalDateTimeInput(detail.closesAt ?? null) });
        setEditPassScore(detail.passScore == null ? "" : String(detail.passScore));

        const content = detail.version?.content;
        setReadingText(content?.text || "");
        setReadingPinyin(content?.pinyin || "");
        setReadingTranslation(content?.translation || "");
        setReadingAudioId(content?.audioAssetId || "");
        setQAudioId("");
        if (importPdf) setShowPdfReview(true);
      } catch (err: any) {
        setDetailError(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
      } finally {
        setDetailLoading(false);
      }
    },
    [getToken, locale]
  );

  function openCreateLesson(importPdf: boolean) {
    setCreateFromPdf(importPdf);
    setNewScope(classes.length ? "class" : "public");
    setNewClassId(classes.length === 1 ? classes[0]!.id : "");
    setNewSchedule({ opensAt: "", closesAt: "" });
    setNewPassScore("");
    setShowCreateModal(true);
    setCreateError("");
  }

  // Create Lesson Handler
  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = lessonFormSchema(t).safeParse({ title: newTitle, description: newDescription, scope: newScope, classId: newClassId });
    if (!result.success) {
      setCreateError(result.error.issues[0].message);
      return;
    }

    setCreatingLesson(true);
    setCreateError("");

    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };

      const created = await createLesson(token, {
        ...result.data,
        description: result.data.description || undefined,
        ...(createFromPdf ? reviewSettings(newSchedule, newPassScore) : {}),
        classId: result.data.scope === "class" ? result.data.classId : undefined,
      });

      setShowCreateModal(false);
      setNewTitle("");
      setNewDescription("");
      setNewScope("public");
      setNewClassId("");
      setNewSchedule({ opensAt: "", closesAt: "" });
      setNewPassScore("");

      await loadLessons();
      await openLessonEditor(created.id, createFromPdf);
    } catch (err: any) {
      setCreateError(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    } finally {
      setCreatingLesson(false);
    }
  };

  function clearReadingAudioForNewAudience() {
    if (!readingAudioId) return;
    setReadingAudioId("");
    setMetaFeedback({
      type: "error",
      msg: t("Đã đổi đối tượng nhận bài. Hãy chọn lại tệp âm thanh nếu bài này cần phần nghe.", "The lesson audience changed. Choose the audio file again if this lesson needs listening audio."),
    });
  }

  // Save Lesson Metadata
  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLessonId || !lessonDetail || uploadingReadingAudio) return;

    const result = lessonFormSchema(t).safeParse({ title: editTitle, description: editDescription, scope: editScope, classId: editClassId });
    if (!result.success) {
      setMetaFeedback({ type: "error", msg: result.error.issues[0].message });
      return;
    }

    setSavingMeta(true);
    setMetaFeedback(null);

    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };

      const updated = await updateLesson(token, selectedLessonId, {
        ...result.data,
        classId: result.data.scope === "class" ? result.data.classId : undefined,
        ...(lessonDetail?.publishedVersion == null ? reviewSettings(editSchedule, editPassScore) : {}),
        content: {
          text: readingText.trim(),
          pinyin: readingPinyin.trim(),
          translation: readingTranslation.trim(),
          audioAssetId: readingAudioId || null,
        },
      });

      const { activeVersion, ...savedLesson } = updated;
      setLessonDetail(previous => previous ? { ...previous, ...savedLesson, version: activeVersion } : previous);
      setMetaFeedback({
        type: "success",
        msg: t("Đã lưu thông tin bài học thành công!", "Lesson information saved successfully!"),
      });
      await loadLessons();
    } catch (err: any) {
      setMetaFeedback({
        type: "error",
        msg: formatLessonError(err?.code || "ERROR", err?.message || "", locale),
      });
    } finally {
      setSavingMeta(false);
    }
  };

  // Create Draft Version (for published lessons)
  const handleCreateNewVersion = async () => {
    if (!selectedLessonId) return;
    try {
      const token = await getToken();
      if (!token) return;
      await createDraftVersion(token, selectedLessonId);
      await openLessonEditor(selectedLessonId);
      await loadLessons();
    } catch (err: any) {
      setDetailError(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    }
  };

  // Add Activity Handler
  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLessonId || uploadingQuestionAudio) return;
    setActError("");
    const activity = lessonActivitySchema(t).safeParse({ title: actTitle, instructions: actInstructions });
    if (!activity.success) {
      setActError(activity.error.issues[0].message);
      return;
    }

    let units: ActivityUnit[] = [];

    if (actType === "quiz") {
      const question = lessonQuizSchema(t).safeParse({
        prompt: qPrompt, options: qOptions.map(option => option.trim()).filter(Boolean),
        correctAnswer: qCorrectAnswer, explanation: qExplanation, requiresAudio: qRequiresAudio, audioAssetId: qAudioId,
      });
      if (!question.success) {
        setActError(question.error.issues[0].message);
        return;
      }

      units = [
        {
          id: `u_${Date.now()}`,
          ...question.data,
          pinyin: qPinyin.trim() || undefined,
          translation: qTranslation.trim() || undefined,
          audioAssetId: question.data.audioAssetId || undefined,
        },
      ];
    } else {
      // Matching
      const pairs = lessonMatchingSchema(t).safeParse(matchPairs.filter(pair => pair.prompt.trim() && pair.translation.trim()));
      if (!pairs.success) {
        setActError(pairs.error.issues[0].message);
        return;
      }

      units = pairs.data.map((p, idx) => ({
        id: `m_${Date.now()}_${idx}`,
        prompt: p.prompt,
        pinyin: p.pinyin || undefined,
        translation: p.translation,
        correctAnswer: p.translation,
      }));
    }

    setAddingActivity(true);
    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };

      await addActivity(token, selectedLessonId, {
        type: actType,
        title: activity.data.title,
        instructions: activity.data.instructions || undefined,
        order: (lessonDetail?.activities?.length || 0) + 1,
        units,
      });

      // Reset activity forms
      setShowAddActivity(false);
      setActTitle("");
      setActInstructions("");
      setQPrompt("");
      setQPinyin("");
      setQTranslation("");
      setQAudioId("");
      setQRequiresAudio(false);
      setQOptions(["", "", "", ""]);
      setQCorrectAnswer("");
      setQExplanation("");
      setMatchPairs([
        { prompt: "", pinyin: "", translation: "" },
        { prompt: "", pinyin: "", translation: "" },
      ]);

      await openLessonEditor(selectedLessonId);
    } catch (err: any) {
      setActError(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    } finally {
      setAddingActivity(false);
    }
  };

  // Delete Activity
  const executeDeleteActivity = async (activityId: string) => {
    if (!selectedLessonId) return;
    setConfirmDeleteActId(null);
    setActionErrorMsg(null);
    try {
      const token = await getToken();
      if (!token) return;
      await deleteActivity(token, selectedLessonId, activityId);
      await openLessonEditor(selectedLessonId);
    } catch (err: any) {
      setActionErrorMsg(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    }
  };

  // Publish Lesson
  const handlePublish = async () => {
    if (!selectedLessonId || !lessonDetail || savingMeta || uploadingReadingAudio || uploadingQuestionAudio || hasUnsavedAudio) return;
    setPublishing(true);
    setPublishFeedback(null);

    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };

      await publishLesson(token, selectedLessonId);
      await openLessonEditor(selectedLessonId);
      setPublishFeedback({ type: "success", msg: t("Đã xuất bản. Học sinh truy cập theo lịch mở bài.", "Published. The lesson is available according to its schedule.") });
      await loadLessons();
      return true;
    } catch (err: any) {
      setPublishFeedback({
        type: "error",
        msg: formatLessonError(err?.code || "ERROR", err?.message || "", locale),
      });
    } finally {
      setPublishing(false);
    }
  };

  // Archive Lesson
  const executeArchive = async (lessonId: string) => {
    setConfirmArchiveLessonId(null);
    setActionErrorMsg(null);
    try {
      const token = await getToken();
      if (!token) return;
      await archiveLesson(token, lessonId);
      await loadLessons();
      if (selectedLessonId === lessonId) {
        await openLessonEditor(lessonId);
      }
    } catch (err: any) {
      setActionErrorMsg(formatLessonError(err?.code || "ERROR", err?.message || "", locale));
    }
  };

  // Filtered lessons
  const filteredLessons = lessons.filter((l) => (filter === "all" ? true : l.status === filter));

  // Pagination for teacher lessons
  const PAGE_SIZE = 6;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [filter]);

  const totalPages = Math.max(1, Math.ceil(filteredLessons.length / PAGE_SIZE));
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginatedLessons = filteredLessons.slice(startIndex, startIndex + PAGE_SIZE);

  // Current publish checklist
  const checklist: PrePublishChecklist = lessonDetail
    ? evaluatePublishChecklist(
        { scope: lessonDetail.scope, classId: lessonDetail.classId },
        lessonDetail.activities || []
      )
    : {
        hasActivities: false,
        quizUnitsComplete: false,
        quizExplanationsProvided: false,
        audioQuestionsAttached: false,
        matchingPairsComplete: false,
        classScopeValid: false,
        canPublish: false,
        errorMessages: [],
      };

  // -------------------------------------------------------------
  // Render: List View
  // -------------------------------------------------------------
  if (view === "list") {
    return (
      <div className="space-y-8">
        {/* Header Bar */}
        <section className="surface p-5 sm:p-6" aria-labelledby="lessons-manager-title">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 id="lessons-manager-title" className="mt-2 text-xl font-bold">
                {t("Soạn bài Nghe & Đọc", "Create listening & reading assignments")}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                {t(
                  "Thêm audio hoặc bài đọc, soạn câu hỏi trắc nghiệm rồi xuất bản cho lớp.",
                  "Add an audio recording or passage, write quiz questions, then publish to a class."
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 self-start sm:self-auto">
              <button type="button" onClick={() => openCreateLesson(true)} className="secondary min-h-11">
                {t("Tạo bài ôn từ PDF", "Create review from PDF")}
              </button>
              <button type="button" onClick={() => openCreateLesson(false)} className="primary inline-flex min-h-11 items-center gap-2">
                <AppIcon name="plus" size={18} />
                {t("Tạo bài ôn tập", "Create assignment")}
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={t("Lọc trạng thái bài học", "Filter by status")}>
            {(
              [
                ["all", "Tất cả", "All"],
                ["draft", "Bản nháp", "Draft"],
                ["published", "Đã xuất bản", "Published"],
                ["archived", "Đã lưu trữ", "Archived"],
              ] as const
            ).map(([key, vi, en]) => (
              <button
                key={key}
                type="button"
                className={filter === key ? "primary" : "secondary"}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {t(vi, en)}
              </button>
            ))}
          </div>
        </section>

        {/* Lessons List Grid */}
        {listLoading ? (
          <LoadingState label={t("Đang tải danh sách bài học…", "Loading lessons…")} />
        ) : listError ? (
          <div role="alert" className="rounded-2xl bg-red-50 p-6 text-sm text-red-800 shadow-card">
            <span className="font-semibold"><AppIcon name="close" size={20} /> {t("Lỗi: ", "Error: ")}</span>
            {listError}
          </div>
        ) : filteredLessons.length === 0 ? (
          <div className="rounded-2xl bg-white p-12 text-center shadow-card">
            <span aria-hidden="true" className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-mint/50 text-xl text-forest">
              <AppIcon name="book" size={40} />
            </span>
            <h3 className="font-semibold text-ink">
              {filter === "all"
                ? t("Chưa có bài học nào", "No lessons created yet")
                : t(`Không có bài học ở trạng thái "${filter}"`, `No lessons in "${filter}" status`)}
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              {t("Bắt đầu bằng việc tạo một bài học mới ở góc trên.", "Start by creating a new lesson above.")}
            </p>
          </div>
        ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedLessons.map((item) => {
              const assignedClass = classes.find((c) => c.id === item.classId);
              return (
                <div
                  key={item.id}
                  className="content-card"
                >
                  <div className="content-card-body">
                    <div className="content-card-header">
                      <StatusBadge status={item.status} />
                      <span className="rounded bg-lavender px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                        v{item.currentVersion}
                      </span>
                    </div>

                    <h3 className="content-card-title mt-4">{item.title}</h3>
                    {item.description && (
                      <p className="content-card-description line-clamp-2">{item.description}</p>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2 text-xs">
                      <span className="badge bg-lavender text-ink">
                        <AppIcon name={item.scope === "public" ? "globe" : "lock"} size={20} />
                        {item.scope === "public" ? t("Công khai", "Public") : assignedClass?.name || t("Lớp học riêng", "Private class")}
                      </span>
                    </div>
                  </div>

                  <div className="content-card-footer content-card-actions">
                    <button
                      type="button"
                      onClick={() => openLessonEditor(item.id)}
                      className="primary inline-flex min-h-[40px] flex-1 items-center justify-center text-xs font-semibold"
                    >
                      {item.status === "draft" ? t("Chỉnh sửa", "Edit") : t("Xem & Quản lý", "View & Manage")}
                    </button>
                    {item.scope === "class" && item.publishedVersion != null && (
                      <button type="button" className="secondary text-xs" onClick={() => setResultsLesson(item)}>
                        <AppIcon name="clipboard" size={16} /> {t("Kết quả lớp", "Class results")}
                      </button>
                    )}

                    {item.status === "published" && (
                      <button
                        type="button"
                        onClick={() => setConfirmArchiveLessonId(item.id)}
                        className="secondary inline-flex min-h-[40px] items-center justify-center text-xs"
                        title={t("Lưu trữ bài học", "Archive lesson")}
                        aria-label={t("Lưu trữ bài học", "Archive lesson")}
                      >
                        <AppIcon name="archive" size={20} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Teacher lesson pagination */}
          {totalPages > 1 && (
            <nav
              aria-label={t("Phân trang bài học", "Lessons pagination")}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-3 shadow-xs"
            >
              <div className="text-xs text-ink-muted font-medium">
                {t(
                  `Hiển thị ${startIndex + 1}–${Math.min(startIndex + PAGE_SIZE, filteredLessons.length)} trong ${filteredLessons.length} bài học`,
                  `Showing ${startIndex + 1}–${Math.min(startIndex + PAGE_SIZE, filteredLessons.length)} of ${filteredLessons.length} lessons`
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-8 items-center justify-center rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-forest hover:text-forest disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
                  aria-label={t("Trang trước", "Previous page")}
                >
                  <AppIcon name="previous" size={16} /> {t("Trước", "Prev")}
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCurrentPage(p)}
                      aria-current={currentPage === p ? "page" : undefined}
                      className={`inline-flex size-8 items-center justify-center rounded-lg text-xs font-bold transition-all active:scale-[0.98] ${
                        currentPage === p
                          ? "bg-forest text-white shadow-xs"
                          : "border border-line bg-white text-ink hover:border-forest hover:text-forest"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex min-h-8 items-center justify-center rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-forest hover:text-forest disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
                  aria-label={t("Trang tiếp", "Next page")}
                >
                  {t("Sau", "Next")} <AppIcon name="forward" size={16} />
                </button>
              </div>
            </nav>
          )}
        </div>
      )}

        {actionErrorMsg && (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center justify-between gap-3">
            <span>{actionErrorMsg}</span>
            <button type="button" onClick={() => setActionErrorMsg(null)} className="text-xs font-bold underline">
              {t("Đóng", "Dismiss")}
            </button>
          </div>
        )}

        {resultsLesson && <TeacherReviewResults key={resultsLesson.id} lesson={resultsLesson} onClose={() => setResultsLesson(null)} />}

        {/* Create Lesson Modal */}
        <Modal open={showCreateModal} onOpenChange={open => { if (!creatingLesson) setShowCreateModal(open); }} closeOnly={createFromPdf} wide={createFromPdf}
          title={createFromPdf ? t("Bài ôn từ PDF", "Review from PDF") : t("Tạo bài học mới", "Create a lesson")} closeLabel={t("Đóng", "Close")}>
          <form noValidate onSubmit={handleCreateLesson} className="mt-4 space-y-4">
            {creatingLesson && <div className="flex items-center gap-3" role="status"><Mascot activity="lesson-writing" size={56} />{t("Đang lưu bài ôn tập…", "Saving the assignment…")}</div>}
            <div>
              <label htmlFor="create-lesson-title" className="block text-sm font-semibold">
                {t("Tiêu đề bài học", "Lesson Title")} <span className="text-red-700">*</span>
              </label>
              <input
                id="create-lesson-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t("Ví dụ: Bài 1 - Chào hỏi và Giới thiệu", "e.g., Lesson 1 - Greetings")}
                className="mt-1.5 block w-full rounded-xl border border-gray-300 p-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="create-lesson-desc" className="block text-sm font-semibold">
                {t("Mô tả ngắn", "Short Description")}
              </label>
              <textarea
                id="create-lesson-desc"
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder={t("Mục tiêu bài học, ngữ cảnh…", "Lesson goals, context…")}
                className="mt-1.5 block w-full rounded-xl border border-gray-300 p-2.5 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="create-lesson-scope" className="block text-sm font-semibold">
                  {t("Phạm vi hiển thị", "Visibility scope")}
                </label>
                <select
                  id="create-lesson-scope"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value as "public" | "class")}
                  className="mt-1.5 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                >
                  <option value="public">{t("Công khai (Mọi người)", "Public (Anyone)")}</option>
                  <option value="class">{t("Lớp học riêng", "Private class")}</option>
                </select>
              </div>

              {newScope === "class" && (
                <div>
                  <label htmlFor="create-lesson-class" className="block text-sm font-semibold">
                    {t("Chọn lớp học", "Select class")} <span className="text-red-700">*</span>
                  </label>
                  <select
                    id="create-lesson-class"
                    value={newClassId}
                    onChange={(e) => setNewClassId(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                  >
                    <option value="">{t("-- Chọn lớp học --", "-- Select class --")}</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {createFromPdf && <ReviewSettingsFields schedule={newSchedule} setSchedule={setNewSchedule} passScore={newPassScore} setPassScore={setNewPassScore} />}
            {createError && (
              <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
                <AppIcon name="close" size={20} /> {createError}
              </div>
            )}

            <div className="authoring-footer">
              {!createFromPdf && <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="secondary min-h-[44px]"
              >
                {t("Hủy", "Cancel")}
              </button>}
              <button
                type="submit"
                disabled={creatingLesson}
                className="primary min-h-[44px]"
              >
                {creatingLesson ? t("Đang tạo…", "Creating…") : createFromPdf ? t("Tiếp tục tải PDF", "Continue to PDF upload") : t("Tạo & Soạn bài", "Create & Edit")}
              </button>
            </div>
          </form>
        </Modal>

        {/* Confirm Archive Lesson Modal */}
        <Modal
          open={!!confirmArchiveLessonId}
          onOpenChange={(open) => {
            if (!open) setConfirmArchiveLessonId(null);
          }}
          title={t("Xác nhận lưu trữ bài học", "Confirm Lesson Archival")}
          subtitle={t(
            "Học sinh sẽ không thể mở lượt luyện tập mới trên bài học đã lưu trữ.",
            "Students will not be able to start new practice attempts on an archived lesson."
          )}
          closeLabel={t("Đóng", "Close")}
        >
          <div className="space-y-4">
            <p className="text-sm text-ink-muted leading-relaxed">
              {t(
                "Các kết quả luyện tập trước đây của học sinh vẫn được giữ nguyên trong lịch sử. Bạn có chắc chắn muốn lưu trữ bài học này?",
                "Past practice attempts by students will remain in their history. Are you sure you want to archive this lesson?"
              )}
            </p>
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
              <button
                type="button"
                onClick={() => setConfirmArchiveLessonId(null)}
                className="secondary min-h-10 text-xs"
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmArchiveLessonId) void executeArchive(confirmArchiveLessonId);
                }}
                className="primary min-h-10 text-xs"
              >
                <AppIcon name="archive" size={16} />
                {t("Xác nhận lưu trữ", "Confirm Archive")}
              </button>
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  // -------------------------------------------------------------
  // Render: Editor View
  // -------------------------------------------------------------
  const isDraft = lessonDetail?.status !== "archived" && (lessonDetail?.version?.status ?? lessonDetail?.status) === "draft";
  const isPublished = lessonDetail?.status === "published" && !isDraft;
  const hasUnsavedAudio = isDraft && readingAudioId !== (lessonDetail?.version?.content?.audioAssetId ?? "");

  return (
    <div className="space-y-6">
      {/* Top Sticky Editor Bar */}
      <div className="ux-sticky-bar ux-editor-toolbar space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={uploadingReadingAudio || uploadingQuestionAudio}
            onClick={() => {
              setView("list");
              loadLessons();
            }}
            className="secondary inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold"
          >
            <span aria-hidden="true"><AppIcon name="back" size={16} /></span>
            {t("Quay lại danh sách", "Back to lessons")}
          </button>

          <nav aria-label={t("Các phần soạn bài", "Editor sections")} className="ux-segmented-tabs">
            <a className="ux-segmented-tab" href="#lesson-metadata">
              {t("Thông tin và bài đọc", "Details and reading")}
            </a>
            <a className="ux-segmented-tab" href="#lesson-activities">
              {t("Câu hỏi và luyện tập", "Questions and practice")} ({lessonDetail?.activities?.length || 0})
            </a>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {lessonDetail && <StatusBadge status={isDraft ? "draft" : lessonDetail.status} />}

          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            disabled={!lessonDetail}
            className="secondary inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold"
          >
            <span aria-hidden="true"><AppIcon name="eye" size={18} /></span>
            {t("Xem trước", "Preview")}
          </button>

          {isDraft && (
            <button
              type="button"
              onClick={handlePublish}
              disabled={publishing || savingMeta || uploadingReadingAudio || uploadingQuestionAudio || hasUnsavedAudio || !checklist.canPublish}
              className={`primary inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold ${
                !checklist.canPublish ? "opacity-60 cursor-not-allowed" : ""
              }`}
            >
              {publishing ? (
                t("Đang xuất bản…", "Publishing…")
              ) : (
                <>
                  <span aria-hidden="true"><AppIcon name="rocket" size={18} /></span>
                  {t("Xuất bản bài học", "Publish Lesson")}
                </>
              )}
            </button>
          )}

          {isPublished && (
            <button
              type="button"
              onClick={handleCreateNewVersion}
              className="primary inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold"
            >
              <span aria-hidden="true"><AppIcon name="edit" size={18} /></span>
              {t("Tạo bản nháp để chỉnh sửa", "Create an editable draft")}
            </button>
          )}
          {hasUnsavedAudio && <p className="text-xs font-medium text-ink-muted" role="status">{t("Lưu thông tin bài học để áp dụng thay đổi âm thanh.", "Save the lesson details to apply audio changes.")}</p>}
        </div>
      </div>

      {actionErrorMsg && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center justify-between gap-3">
          <span>{actionErrorMsg}</span>
          <button type="button" onClick={() => setActionErrorMsg(null)} className="text-xs font-bold underline">
            {t("Đóng", "Dismiss")}
          </button>
        </div>
      )}

      {detailLoading ? (
        <LoadingState scope="page" label={t("Đang tải dữ liệu bài học…", "Loading lesson data…")} />
      ) : detailError ? (
        <div role="alert" className="rounded-2xl bg-red-50 p-6 text-sm text-red-800 shadow-card">
          <AppIcon name="close" size={20} /> {detailError}
        </div>
      ) : lessonDetail ? (
        <>
          {/* Published/Archived Notice */}
          {!isDraft && (
            <div className="rounded-2xl bg-lavender/60 p-4 text-sm text-ink shadow-xs">
              <span className="font-semibold">
                <AppIcon name="info" size={16} /> {isPublished
                  ? t("Bài này đã xuất bản.", "This lesson is published.")
                  : t("Bài học này đã lưu trữ.", "This lesson is archived.")}
              </span>{" "}
              {isPublished &&
                t(
                  "Tạo bản nháp để chỉnh sửa nội dung bài.",
                  "Create a draft to edit the lesson content."
                )}
            </div>
          )}

          {/* Feedback */}
          {publishFeedback && (
            <div
              role={publishFeedback.type === "success" ? "status" : "alert"}
              className={`rounded-2xl p-4 text-sm font-medium ${
                publishFeedback.type === "success" ? "bg-mint/40 text-forest" : "bg-red-50 text-red-800"
              }`}
            >
              <AppIcon name={publishFeedback.type === "success" ? "check" : "close"} size={20} />
              {publishFeedback.msg}
            </div>
          )}

          {/* Section 1: Lesson Metadata & Reading Content */}
          <section className="lesson-editor-section surface p-5 sm:p-6" id="lesson-metadata" aria-labelledby="lesson-meta-title">
            <h2 id="lesson-meta-title" className="text-lg font-bold">
              {t("Thông tin cơ bản & Bài đọc giới thiệu", "Basic Info & Introduction Text")}
            </h2>

            <form noValidate onSubmit={handleSaveMetadata} className="mt-5 space-y-5">
              {isDraft && lessonDetail.publishedVersion == null && <details className="rounded-xl border border-line p-3"><summary className="cursor-pointer font-semibold">{t("Lịch mở bài và chấm điểm", "Availability and scoring")}</summary><div className="mt-3 grid gap-3"><ReviewSettingsFields schedule={editSchedule} setSchedule={setEditSchedule} passScore={editPassScore} setPassScore={setEditPassScore} /></div></details>}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-lesson-title" className="block text-sm font-semibold">
                    {t("Tiêu đề bài học", "Lesson title")} <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="edit-lesson-title"
                    type="text"
                    required
                    disabled={!isDraft || savingMeta}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-gray-300 p-2.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="edit-lesson-scope" className="block text-sm font-semibold">
                    {t("Phạm vi hiển thị", "Visibility scope")}
                  </label>
                  <select
                    id="edit-lesson-scope"
                    disabled={!isDraft || savingMeta || uploadingReadingAudio}
                    value={editScope}
                    onChange={event => {
                      setEditScope(event.target.value as "public" | "class");
                      clearReadingAudioForNewAudience();
                    }}
                    className="mt-1.5 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                  >
                    <option value="public">{t("Công khai (Mọi người)", "Public (Anyone)")}</option>
                    <option value="class">{t("Lớp học riêng", "Private class")}</option>
                  </select>
                </div>
              </div>

              {editScope === "class" && (
                <div>
                  <label htmlFor="edit-lesson-class" className="block text-sm font-semibold">
                    {t("Lớp học áp dụng", "Assigned class")} <span className="text-red-700">*</span>
                  </label>
                  <select
                    id="edit-lesson-class"
                    disabled={!isDraft || savingMeta || uploadingReadingAudio}
                    value={editClassId}
                    onChange={event => {
                      setEditClassId(event.target.value);
                      clearReadingAudioForNewAudience();
                    }}
                    className="mt-1.5 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                  >
                    <option value="">{t("-- Chọn lớp học --", "-- Select class --")}</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="edit-lesson-desc" className="block text-sm font-semibold">
                  {t("Mô tả bài học", "Lesson description")}
                </label>
                <textarea
                  id="edit-lesson-desc"
                  rows={2}
                  disabled={!isDraft || savingMeta}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-gray-300 p-2.5 text-sm"
                />
              </div>

              {/* Reading Content */}
              <div className="rounded-xl border border-lavender bg-canvas/40 p-4 space-y-4">
                <h3 className="text-sm font-bold text-forest">
                  {t("Nội dung bài đọc / Mẫu hội thoại (Tùy chọn)", "Reading text / Conversation (Optional)")}
                </h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reading-text" className="block text-xs font-semibold">
                      {t("Chữ Hán (Hanzi)", "Chinese Text (Hanzi)")}
                    </label>
                    <textarea
                      id="reading-text"
                      rows={3}
                      disabled={!isDraft || savingMeta}
                      value={readingText}
                      onChange={(e) => setReadingText(e.target.value)}
                      placeholder="你好！我是王老师。"
                      className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="reading-pinyin" className="block text-xs font-semibold">
                      {t("Phiên âm (Pinyin)", "Pinyin")}
                    </label>
                    <textarea
                      id="reading-pinyin"
                      rows={3}
                      disabled={!isDraft || savingMeta}
                      value={readingPinyin}
                      onChange={(e) => setReadingPinyin(e.target.value)}
                      placeholder="Nǐ hǎo! Wǒ shì Wáng lǎoshī."
                      className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reading-trans" className="block text-xs font-semibold">
                    {t("Bản dịch nghĩa (Translation)", "Translation")}
                  </label>
                  <input
                    id="reading-trans"
                    type="text"
                    disabled={!isDraft || savingMeta}
                    value={readingTranslation}
                    onChange={(e) => setReadingTranslation(e.target.value)}
                    placeholder="Xin chào! Tôi là thầy Vương."
                    className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                  />
                </div>

                <TeacherAudioField
                  title={t("Âm thanh bài đọc", "Reading audio")}
                  getToken={getToken}
                  scope={editScope}
                  classId={editClassId}
                  assetId={readingAudioId}
                  disabled={!isDraft || savingMeta || publishing}
                  onBusyChange={setUploadingReadingAudio}
                  onChange={id => setReadingAudioId(id ?? "")}
                />
              </div>

              {metaFeedback && (
                <div
                  role={metaFeedback.type === "success" ? "status" : "alert"}
                  className={`rounded-xl p-3 text-sm ${
                    metaFeedback.type === "success" ? "bg-mint/40 text-forest font-semibold" : "bg-red-50 text-red-800"
                  }`}
                >
                  {metaFeedback.msg}
                </div>
              )}

              {isDraft && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingMeta || uploadingReadingAudio}
                    className="primary min-h-[44px]"
                  >
                    {savingMeta ? t("Đang lưu…", "Saving…") : t("Lưu thông tin bài học", "Save Lesson Info")}
                  </button>
                </div>
              )}
            </form>
          </section>

          {/* Section 2: Activities & Questions */}
          <section className="lesson-editor-section surface p-5 sm:p-6" id="lesson-activities" aria-labelledby="lesson-activities-title">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lavender pb-4">
              <div>
                <h2 id="lesson-activities-title" className="text-lg font-bold">
                  {t("Hoạt động & Câu hỏi luyện tập", "Activities & Questions")}
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  {t(
                    "Bao gồm Trắc nghiệm (cần giải thích và audio nếu là câu nghe) và Ghép cặp (ít nhất 2 cặp).",
                    "Includes Quizzes (with explanation & audio if required) and Matching (min 2 pairs)."
                  )}
                </p>
              </div>

              {isDraft && (
                <div className="flex flex-wrap gap-2">
                  {lessonDetail.version?.id && (
                    <button type="button" className="secondary min-h-11" onClick={() => setShowPdfReview(true)}>
                      {t("Tạo bài ôn từ PDF", "Create review from PDF")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddActivity(true);
                      setActError("");
                    }}
                    className="primary inline-flex min-h-[44px] items-center gap-2"
                  >
                    <span aria-hidden="true" className="font-bold"><AppIcon name="plus" size={16} /></span>
                    {t("Thêm hoạt động mới", "Add New Activity")}
                  </button>
                </div>
              )}
            </div>

            {showPdfReview && isDraft && selectedLessonId && lessonDetail.version?.id && (
              <TeacherPdfReview
                key={lessonDetail.version.id}
                lessonId={selectedLessonId}
                draftVersionId={lessonDetail.version.id}
                order={lessonDetail.activities.length + 1}
                onClose={() => setShowPdfReview(false)}
                allowPublish={quickPublishPdf && !uploadingReadingAudio && !uploadingQuestionAudio && !hasUnsavedAudio}
                onSaved={publish => {
                  setShowPdfReview(false);
                  setQuickPublishPdf(false);
                  void (async () => {
                    if (publish && await handlePublish()) return;
                    try {
                      const token = await getToken();
                      const next = await fetchLessonDetail(token ?? "", selectedLessonId);
                      setLessonDetail(current => current?.id === next.id && current.version?.id === next.version?.id ? { ...current, activities: next.activities } : current);
                    } catch {
                      setActionErrorMsg(t("Đã lưu câu hỏi. Hãy mở lại bài để cập nhật danh sách.", "Questions saved. Reopen the lesson to refresh the activity list."));
                    }
                  })();
                }}
              />
            )}

            {/* Activities List */}
            {lessonDetail.activities && lessonDetail.activities.length > 0 ? (
              <div className="mt-6 space-y-6">
                {lessonDetail.activities.map((act, actIdx) => (
                  <div
                    key={act.id}
                    className="rounded-xl border border-lavender bg-canvas/30 p-5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lavender/60 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="badge bg-mint text-forest font-semibold">
                          #{actIdx + 1}
                        </span>
                        <span className="badge bg-lavender uppercase text-xs font-semibold">
                          {act.type === "quiz" ? t("Trắc nghiệm", "Quiz") : t("Ghép cặp", "Matching")}
                        </span>
                        <h3 className="font-bold">{act.title}</h3>
                      </div>

                      {isDraft && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteActId(act.id)}
                          className="rounded-lg p-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                          title={t("Xóa hoạt động này", "Delete this activity")}
                        >
                          <AppIcon name="close" size={20} /> {t("Xóa", "Delete")}
                        </button>
                      )}
                    </div>

                    {act.instructions && (
                      <p className="mt-2 text-xs text-ink-muted italic">{act.instructions}</p>
                    )}
                    {act.readingText && (
                      <details className="mt-3 rounded-lg border border-lavender p-3 text-sm">
                        <summary className="cursor-pointer font-semibold">{t("Đoạn đọc học viên sẽ thấy", "Passage shown to students")}</summary>
                        <p className="mt-2 whitespace-pre-wrap break-words text-ink-muted">{act.readingText}</p>
                      </details>
                    )}

                    {/* Question Units display */}
                    <div className="mt-4 space-y-3">
                      {act.units.map((unit, uIdx) => (
                        <div
                          key={unit.id}
                          className="rounded-lg border border-lavender bg-white p-4 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-forest">
                              {act.type === "quiz" ? t(`Câu ${uIdx + 1}: `, `Question ${uIdx + 1}: `) : t(`Cặp ${uIdx + 1}: `, `Pair ${uIdx + 1}: `)}
                              <span className="text-ink">{unit.prompt}</span>
                            </span>

                            {unit.requiresAudio && (
                              <span className="badge bg-mint/40 text-forest text-xs font-medium">
                                <AppIcon name="headphones" size={20} /> {t("Câu hỏi nghe", "Listening question")}
                              </span>
                            )}
                          </div>

                          {unit.pinyin && (
                            <p className="mt-1 font-mono text-xs text-ink-muted">
                              Pinyin: {unit.pinyin}
                            </p>
                          )}
                          {unit.translation && (
                            <p className="mt-0.5 text-xs text-ink-muted">
                              {t("Dịch:", "Meaning:")} {unit.translation}
                            </p>
                          )}

                          {unit.audioAssetId && (
                            <div className="mt-2">
                              <AudioPlayer assetId={unit.audioAssetId} title={unit.prompt} />
                            </div>
                          )}

                          {act.type === "quiz" && unit.options && (
                            <div className="mt-3">
                              <p className="text-xs font-semibold text-ink-muted mb-1.5">
                                {t("Các lựa chọn:", "Options:")}
                              </p>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {unit.options.map((opt, optIdx) => (
                                  <div
                                    key={optIdx}
                                    className={`rounded-lg px-3 py-2 text-xs font-medium ${
                                      opt === unit.correctAnswer
                                        ? "bg-mint/40 text-forest border border-forest/30"
                                        : "bg-lavender/50 text-ink"
                                    }`}
                                  >
                                    <span className="font-bold mr-1.5">
                                      {String.fromCharCode(65 + optIdx)}.
                                    </span>
                                    {opt}
                                    {opt === unit.correctAnswer && <>{" "}<AppIcon name="check" size={20} /> {t("(Đáp án đúng)", "(Correct answer)")}</>}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {act.type === "quiz" && unit.explanation && (
                            <div className="mt-3 rounded-lg bg-mint/20 p-2.5 text-xs text-forest">
                              <span className="font-semibold"><AppIcon name="idea" size={20} /> {t("Giải thích: ", "Explanation: ")}</span>
                              {unit.explanation}
                            </div>
                          )}

                          {act.type === "matching" && (
                            <div className="mt-2 flex items-center gap-2 text-xs">
                              <span className="badge bg-mint/40 text-forest">
                                {unit.prompt}
                              </span>
                              <span>⇄</span>
                              <span className="badge bg-lavender text-ink">
                                {unit.correctAnswer}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-ink-muted">
                {t(
                  "Chưa có hoạt động nào trong bài học này. Bấm \"Thêm hoạt động mới\" để bắt đầu.",
                  "No activities in this lesson yet. Click \"Add New Activity\" to begin."
                )}
              </div>
            )}

            {/* Add Activity Modal */}
            <Modal
              open={isDraft && showAddActivity}
              onOpenChange={open => { if (!uploadingQuestionAudio && !addingActivity) setShowAddActivity(open); }}
              title={t("Thêm hoạt động mới", "Add New Activity")}
              subtitle={t(
                "Tạo câu hỏi trắc nghiệm (có lời giải thích) hoặc trò chơi ghép cặp từ vựng",
                "Create a quiz question (with explanation) or a vocabulary matching game"
              )}
              closeLabel={t("Đóng", "Close")}
              wide
            >
              <form noValidate onSubmit={handleAddActivity} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="add-act-type" className="block text-xs font-semibold">
                      {t("Loại hoạt động", "Activity Type")}
                    </label>
                    <select
                      id="add-act-type"
                      value={actType}
                      onChange={(e) => setActType(e.target.value as "quiz" | "matching")}
                      className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                    >
                      <option value="quiz">{t("Trắc nghiệm (Quiz)", "Quiz")}</option>
                      <option value="matching">{t("Ghép cặp (Matching)", "Matching")}</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="add-act-title" className="block text-xs font-semibold">
                      {t("Tiêu đề hoạt động", "Activity Title")} <span className="text-red-700">*</span>
                    </label>
                    <input
                      id="add-act-title"
                      type="text"
                      required
                      value={actTitle}
                      onChange={(e) => setActTitle(e.target.value)}
                      placeholder={
                        actType === "quiz"
                          ? t("Ví dụ: Trắc nghiệm từ vựng & nghe", "e.g., Vocabulary Quiz")
                          : t("Ví dụ: Ghép chữ Hán và ý nghĩa", "e.g., Hanzi Meaning Match")
                      }
                      className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="add-act-instructions" className="block text-xs font-semibold">
                    {t("Hướng dẫn học sinh", "Instructions")}
                  </label>
                  <input
                    id="add-act-instructions"
                    type="text"
                    value={actInstructions}
                    onChange={(e) => setActInstructions(e.target.value)}
                    placeholder={
                      actType === "quiz"
                        ? t("Chọn đáp án đúng nhất cho câu hỏi dưới đây.", "Choose the best answer.")
                        : t("Chạm hoặc nhấn phím để ghép từng cặp tương ứng.", "Match the pairs.")
                    }
                    className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                  />
                </div>

                {/* Quiz specific fields */}
                {actType === "quiz" ? (
                  <div className="rounded-xl border border-lavender bg-canvas/40 p-4 space-y-4">
                    <h4 className="text-xs font-bold text-forest">
                      {t("Câu hỏi trắc nghiệm (Quiz Unit)", "Quiz Question Unit")}
                    </h4>

                    <div>
                      <label htmlFor="quiz-prompt" className="block text-xs font-semibold">
                        {t("Đề bài / Câu hỏi", "Prompt / Question")} <span className="text-red-700">*</span>
                      </label>
                      <input
                        id="quiz-prompt"
                        type="text"
                        required
                        value={qPrompt}
                        onChange={(e) => setQPrompt(e.target.value)}
                        placeholder="你好 có nghĩa là gì?"
                        className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="quiz-pinyin" className="block text-xs font-semibold">
                          {t("Pinyin (Tùy chọn)", "Pinyin (Optional)")}
                        </label>
                        <input
                          id="quiz-pinyin"
                          type="text"
                          value={qPinyin}
                          onChange={(e) => setQPinyin(e.target.value)}
                          placeholder="Nǐ hǎo"
                          className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="quiz-translation" className="block text-xs font-semibold">
                          {t("Dịch nghĩa (Tùy chọn)", "Meaning (Optional)")}
                        </label>
                        <input
                          id="quiz-translation"
                          type="text"
                          value={qTranslation}
                          onChange={(e) => setQTranslation(e.target.value)}
                          placeholder="Xin chào"
                          className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg border border-lavender bg-lavender/30 p-3">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qRequiresAudio}
                          onChange={(e) => setQRequiresAudio(e.target.checked)}
                          className="size-4 rounded accent-forest"
                        />
                        <span className="text-xs font-semibold">
                          {t("Đây là câu hỏi nghe (Bắt buộc có file âm thanh)", "Listening question (Audio file required)")}
                        </span>
                      </label>

                      <TeacherAudioField
                        title={t("Âm thanh câu hỏi", "Question audio")}
                        getToken={getToken}
                        scope={lessonDetail.scope}
                        classId={lessonDetail.classId ?? undefined}
                        assetId={qAudioId}
                        disabled={addingActivity || uploadingQuestionAudio}
                        onBusyChange={setUploadingQuestionAudio}
                        onChange={id => setQAudioId(id ?? "")}
                      />
                    </div>

                    {/* Options */}
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        {t("Các lựa chọn (Ít nhất 2 lựa chọn)", "Options (Min 2 options)")} <span className="text-red-700">*</span>
                      </label>
                      <div className="space-y-2">
                        {qOptions.map((opt, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-2">
                            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-lavender font-bold text-xs">
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const updated = [...qOptions];
                                updated[optIdx] = e.target.value;
                                setQOptions(updated);
                              }}
                              placeholder={t(`Lựa chọn ${optIdx + 1}`, `Option ${optIdx + 1}`)}
                              className="block w-full rounded-lg border border-gray-300 bg-white p-2 text-sm"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Correct answer */}
                    <div>
                      <label htmlFor="quiz-correct-ans" className="block text-xs font-semibold">
                        {t("Đáp án đúng", "Correct Answer")} <span className="text-red-700">*</span>
                      </label>
                      <select
                        id="quiz-correct-ans"
                        value={qCorrectAnswer}
                        onChange={(e) => setQCorrectAnswer(e.target.value)}
                        className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm font-medium"
                      >
                        <option value="">{t("-- Chọn đáp án đúng trong các lựa chọn --", "-- Select correct option --")}</option>
                        {qOptions
                          .filter((o) => o.trim())
                          .map((opt, idx) => (
                            <option key={idx} value={opt}>
                              {opt}
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* Explanation (Required) */}
                    <div>
                      <label htmlFor="quiz-explanation" className="block text-xs font-semibold">
                        {t("Lời giải thích chi tiết (Bắt buộc)", "Answer Explanation (Required)")}{" "}
                        <span className="text-red-700">*</span>
                      </label>
                      <textarea
                        id="quiz-explanation"
                        rows={2}
                        required
                        value={qExplanation}
                        onChange={(e) => setQExplanation(e.target.value)}
                        placeholder={t(
                          "Giải thích vì sao đáp án này đúng, ngữ cảnh sử dụng…",
                          "Explain why this answer is correct, usage context…"
                        )}
                        className="mt-1 block w-full rounded-xl border border-gray-300 bg-white p-2.5 text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  /* Matching specific fields */
                  <div className="rounded-xl border border-lavender bg-canvas/40 p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-forest">
                        {t("Các cặp ghép (Ít nhất 2 cặp)", "Matching Pairs (Min 2 pairs)")} <span className="text-red-700">*</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          setMatchPairs((prev) => [...prev, { prompt: "", pinyin: "", translation: "" }])
                        }
                        className="rounded-lg bg-mint/40 px-2.5 py-1 text-xs font-semibold text-forest hover:bg-mint/60"
                      >
                        <AppIcon name="plus" size={16} /> {t("Thêm cặp", "Add Pair")}
                      </button>
                    </div>

                    <div className="space-y-3">
                      {matchPairs.map((pair, pIdx) => (
                        <div
                          key={pIdx}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-lavender bg-white p-2.5"
                        >
                          <span className="badge bg-mint text-forest text-xs font-bold">
                            #{pIdx + 1}
                          </span>
                          <input
                            type="text"
                            required
                            value={pair.prompt}
                            onChange={(e) => {
                              const next = [...matchPairs];
                              next[pIdx]!.prompt = e.target.value;
                              setMatchPairs(next);
                            }}
                            placeholder={t("Chữ Hán (Ví dụ: 你好)", "Hanzi (e.g. 你好)")}
                            className="flex-1 min-w-[120px] rounded-lg border border-gray-300 bg-white p-2 text-xs"
                          />
                          <input
                            type="text"
                            value={pair.pinyin}
                            onChange={(e) => {
                              const next = [...matchPairs];
                              next[pIdx]!.pinyin = e.target.value;
                              setMatchPairs(next);
                            }}
                            placeholder="Pinyin (Nǐ hǎo)"
                            className="flex-1 min-w-[100px] rounded-lg border border-gray-300 bg-white p-2 text-xs"
                          />
                          <input
                            type="text"
                            required
                            value={pair.translation}
                            onChange={(e) => {
                              const next = [...matchPairs];
                              next[pIdx]!.translation = e.target.value;
                              setMatchPairs(next);
                            }}
                            placeholder={t("Nghĩa (Ví dụ: Xin chào)", "Meaning (e.g. Hello)")}
                            className="flex-1 min-w-[120px] rounded-lg border border-gray-300 bg-white p-2 text-xs font-medium"
                          />
                          {matchPairs.length > 2 && (
                            <button
                              type="button"
                              onClick={() => setMatchPairs(matchPairs.filter((_, i) => i !== pIdx))}
                              aria-label={t(`Xóa cặp ${pIdx + 1}`, `Remove pair ${pIdx + 1}`)}
                              className="text-red-700 hover:text-red-900 text-sm px-1.5"
                            >
                              <AppIcon name="close" size={20} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {actError && (
                  <div role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">
                    <AppIcon name="close" size={20} /> {actError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    disabled={uploadingQuestionAudio || addingActivity}
                    onClick={() => setShowAddActivity(false)}
                    className="secondary min-h-[40px] text-xs"
                  >
                    {t("Hủy", "Cancel")}
                  </button>
                  <button
                    type="submit"
                    disabled={addingActivity || uploadingQuestionAudio}
                    className="primary min-h-[40px] text-xs font-semibold"
                  >
                    {addingActivity ? t("Đang lưu…", "Saving…") : t("Lưu hoạt động", "Save Activity")}
                  </button>
                </div>
              </form>
            </Modal>

            {/* Confirm Delete Activity Modal */}
            <Modal
              open={!!confirmDeleteActId}
              onOpenChange={(open) => {
                if (!open) setConfirmDeleteActId(null);
              }}
              title={t("Xác nhận xóa hoạt động", "Confirm Delete Activity")}
              closeLabel={t("Đóng", "Close")}
              footer={
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteActId(null)}
                    className="secondary min-h-10 px-4 text-xs font-semibold"
                  >
                    {t("Hủy", "Cancel")}
                  </button>
                  <button
                    type="button"
                    onClick={() => confirmDeleteActId && executeDeleteActivity(confirmDeleteActId)}
                    className="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    {t("Xóa hoạt động", "Delete Activity")}
                  </button>
                </>
              }
            >
              <p className="text-sm text-ink leading-relaxed">
                {t(
                  "Bạn có chắc chắn muốn xóa hoạt động luyện tập này khỏi bài học không? Thao tác này không thể hoàn tác.",
                  "Are you sure you want to delete this practice activity from the lesson? This action cannot be undone."
                )}
              </p>
            </Modal>
          </section>

          {/* Preview & Pre-Publish Checklist Modal */}
<Modal open={showPreviewModal} onOpenChange={setShowPreviewModal} title={t("Xem trước: ", "Preview: ") + lessonDetail.title} closeLabel={t("Đóng", "Close")} wide>
                {/* Body */}
                <div className="space-y-6">
                  {/* Checklist Summary Box */}
                  <div
                    className={`rounded-2xl border p-5 ${
                      checklist.canPublish
                        ? "border-mint bg-mint/15 text-forest"
                        : "border-[#fcd34d] bg-[#fefce8] text-[#78350f]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-sm">
                        <AppIcon name={checklist.canPublish ? "check" : "lock"} size={24} />{" "}
                        {checklist.canPublish
                          ? t("Đủ điều kiện xuất bản", "Ready to Publish")
                          : t("Chưa đủ điều kiện xuất bản", "Not Ready for Publishing")}
                      </h4>
                      <span className="badge bg-white text-xs font-bold">
                        {checklist.canPublish ? t("Sẵn sàng", "Ready") : t("Cần bổ sung", "Needs attention")}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-2 sm:grid-cols-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={checklist.hasActivities ? "text-forest font-bold" : "text-red-700 font-bold"}>
                          <AppIcon name={checklist.hasActivities ? "check" : "close"} size={20} alt={checklist.hasActivities ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                        </span>
                        <span>{t("Có ít nhất 1 hoạt động", "At least 1 activity present")}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={checklist.quizUnitsComplete ? "text-forest font-bold" : "text-red-700 font-bold"}>
                          <AppIcon name={checklist.quizUnitsComplete ? "check" : "close"} size={20} alt={checklist.quizUnitsComplete ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                        </span>
                        <span>{t("Trắc nghiệm: Đủ đề bài, >=2 lựa chọn & đáp án", "Quiz: Prompt, >=2 options & answer")}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={checklist.quizExplanationsProvided ? "text-forest font-bold" : "text-red-700 font-bold"}>
                          <AppIcon name={checklist.quizExplanationsProvided ? "check" : "close"} size={20} alt={checklist.quizExplanationsProvided ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                        </span>
                        <span>{t("Trắc nghiệm: Có giải thích chi tiết", "Quiz: Explanation provided")}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={checklist.audioQuestionsAttached ? "text-forest font-bold" : "text-red-700 font-bold"}>
                          <AppIcon name={checklist.audioQuestionsAttached ? "check" : "close"} size={20} alt={checklist.audioQuestionsAttached ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                        </span>
                        <span>{t("Câu hỏi nghe đã có tệp âm thanh", "Listening questions have audio")}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={checklist.matchingPairsComplete ? "text-forest font-bold" : "text-red-700 font-bold"}>
                          <AppIcon name={checklist.matchingPairsComplete ? "check" : "close"} size={20} alt={checklist.matchingPairsComplete ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                        </span>
                        <span>{t("Ghép cặp: Có ít nhất 2 cặp ghép", "Matching: >= 2 pairs")}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={checklist.classScopeValid ? "text-forest font-bold" : "text-red-700 font-bold"}>
                          <AppIcon name={checklist.classScopeValid ? "check" : "close"} size={20} alt={checklist.classScopeValid ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                        </span>
                        <span>{t("Phạm vi lớp: Đã chọn lớp học hợp lệ", "Class scope: Valid class assigned")}</span>
                      </div>
                    </div>

                    {checklist.errorMessages.length > 0 && (
                      <div className="mt-4 border-t border-amber-200 pt-3 text-xs space-y-1">
                        <span className="font-bold">{t("Cần hoàn thiện trước khi xuất bản:", "Required fixes:")}</span>
                        {checklist.errorMessages.map((err, errIdx) => (
                          <p key={errIdx} className="text-red-700">
                            • {locale === "vi" ? err.vi : err.en}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Student View Simulation */}
                  <div className="rounded-2xl border border-lavender bg-canvas/40 p-6 space-y-6">
                    <div className="flex items-center justify-between border-b border-lavender pb-3">
                      <span className="text-xs font-bold uppercase text-ink-muted">
                        {t("Giao diện học sinh (Mô phỏng)", "Student Interface Simulation")}
                      </span>
                      <span className="badge bg-mint text-forest text-xs">
                        {lessonDetail.scope === "public" ? t("Công khai", "Public") : t("Lớp riêng", "Class-scoped")}
                      </span>
                    </div>

                    {/* Reading Content */}
                    {lessonDetail.version?.content?.text && (
                      <div className="rounded-xl bg-white p-5 shadow-xs space-y-3">
                        <h4 className="text-xs font-bold text-forest uppercase">
                          {t("Bài đọc / Hội thoại", "Reading & Dialogue")}
                        </h4>
                        <p className="text-2xl font-bold leading-relaxed text-forest" lang="zh-Hans">
                          {lessonDetail.version.content.text}
                        </p>
                        {lessonDetail.version.content.pinyin && (
                          <p className="font-mono text-sm text-ink-muted">
                            {lessonDetail.version.content.pinyin}
                          </p>
                        )}
                        {lessonDetail.version.content.translation && (
                          <p className="text-sm text-ink-muted">
                            {lessonDetail.version.content.translation}
                          </p>
                        )}
                        {lessonDetail.version.content.audioAssetId && (
                          <div className="pt-2">
                            <AudioPlayer
                              assetId={lessonDetail.version.content.audioAssetId}
                              title={t("Phát âm thanh bài đọc", "Play reading audio")}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Interactive Activities */}
                    {lessonDetail.activities.map((act, actIdx) => (
                      <div key={act.id} className="rounded-xl bg-white p-5 shadow-xs space-y-4">
                        <div className="flex items-center gap-2">
                          <span className="badge bg-mint text-forest font-bold">
                            {t(`Hoạt động ${actIdx + 1}`, `Activity ${actIdx + 1}`)}
                          </span>
                          <span className="font-bold text-sm">{act.title}</span>
                        </div>

                        {act.instructions && (
                          <p className="text-xs text-ink-muted">{act.instructions}</p>
                        )}

                        <div className="space-y-4 pt-2">
                          {act.units.map((unit, uIdx) => (
                            <div key={unit.id} className="rounded-xl border border-lavender p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-semibold">
                                  {act.type === "quiz" ? `${uIdx + 1}. ` : `Cặp ${uIdx + 1}: `}
                                  {unit.prompt}
                                </span>
                                {unit.requiresAudio && (
                                  <span className="badge bg-mint/40 text-forest text-xs">
                                    <AppIcon name="headphones" size={20} /> Audio
                                  </span>
                                )}
                              </div>

                              {unit.audioAssetId && (
                                <AudioPlayer assetId={unit.audioAssetId} title={unit.prompt} />
                              )}

                              {act.type === "quiz" && unit.options && (
                                <div className="grid gap-2 sm:grid-cols-2 pt-1">
                                  {unit.options.map((opt, oIdx) => (
                                    <div
                                      key={oIdx}
                                      className={`rounded-xl border p-3 text-xs font-medium cursor-pointer transition-colors ${
                                        opt === unit.correctAnswer
                                          ? "border-mint bg-mint/20 text-forest font-bold"
                                          : "border-gray-200 bg-canvas hover:bg-lavender/50"
                                      }`}
                                    >
                                      <span className="mr-1.5 font-bold">{String.fromCharCode(65 + oIdx)}.</span>
                                      {opt}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {act.type === "quiz" && unit.explanation && (
                                <div className="rounded-lg bg-mint/10 p-2.5 text-xs text-forest">
                                  <span className="font-semibold"><AppIcon name="idea" size={20} /> {t("Giải thích đáp án: ", "Explanation: ")}</span>
                                  {unit.explanation}
                                </div>
                              )}

                              {act.type === "matching" && (
                                <div className="flex items-center gap-3 pt-1">
                                  <span className="rounded-xl bg-mint/30 px-3 py-1.5 text-xs font-bold text-forest">
                                    {unit.prompt}
                                  </span>
                                  <span>⇄</span>
                                  <span className="rounded-xl bg-lavender px-3 py-1.5 text-xs font-semibold text-ink">
                                    {unit.correctAnswer}
                                  </span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-lavender pt-5">
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(false)}
                    className="secondary min-h-[44px]"
                  >
                    {t("Đóng", "Close")}
                  </button>

                  {isDraft && (
                    <button
                      type="button"
                      onClick={async () => {
                        await handlePublish();
                        setShowPreviewModal(false);
                      }}
                      disabled={publishing || savingMeta || uploadingReadingAudio || uploadingQuestionAudio || hasUnsavedAudio || !checklist.canPublish}
                      className={`primary min-h-[44px] inline-flex items-center gap-2 ${
                        !checklist.canPublish ? "opacity-60 cursor-not-allowed" : ""
                      }`}
                    >
                      {publishing ? (
                        t("Đang xuất bản…", "Publishing…")
                      ) : (
                        <>
                          <span aria-hidden="true"><AppIcon name="rocket" size={20} /></span>
                          {t("Xuất bản bài học ngay", "Publish Lesson Now")}
                        </>
                      )}
                    </button>
                  )}
                </div>

</Modal>
        </>
      ) : null}
    </div>
  );
}
