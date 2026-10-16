"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { useUi } from "./ui-provider";
import { fetchTeacherClasses, type TeacherClass } from "./classes-api";
import {
  createChallenge,
  fetchTeacherChallenge,
  fetchTeacherChallenges,
  formatChallengeError,
  formatVietnamDateTime,
  getVietnamIsoWeekAndYear,
  getVietnamWeekDateRange,
  updateChallenge,
  publishChallenge,
  utcToVietnamDateTimeLocal,
  vietnamDateTimeLocalToUtc,
  type ChallengeQuestion,
  type TeacherChallenge,
} from "./challenges-api";
import { ChallengeLeaderboardModal } from "./challenge-leaderboard";
import { AudioPlayer } from "./audio-player";
import { Modal } from "./ui/modal";

function StatusBadge({
  status,
  isLocked,
}: {
  status: "draft" | "published" | "closed";
  isLocked: boolean;
}) {
  const { t } = useUi();

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {status === "draft" && (
        <span className="badge bg-[#fef3c7] text-[#92400e] font-medium">
          <span aria-hidden="true"><AppIcon name="edit" size={20} /></span>
          {t("Bản nháp", "Draft")}
        </span>
      )}
      {status === "published" && (
        <span className="badge bg-mint text-forest font-medium">
          <span aria-hidden="true"><AppIcon name="check" size={20} /></span>
          {t("Đã xuất bản", "Published")}
        </span>
      )}
      {status === "closed" && (
        <span className="badge bg-lavender text-ink-muted font-medium">
          <span aria-hidden="true">⏹</span>
          {t("Đã kết thúc", "Closed")}
        </span>
      )}
      {isLocked && (
        <span className="badge bg-[#fee2e2] text-[#991b1b] font-semibold border border-[#f87171]">
          <span aria-hidden="true"><AppIcon name="lock" size={20} /></span>
          {t("Đã khóa đề (Có học sinh thi)", "Locked (Attempts started)")}
        </span>
      )}
    </div>
  );
}

const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

export function TeacherChallengesSection() {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();

  // Class Selection State
  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string>("");

  // Challenges List State
  const [challenges, setChallenges] = useState<TeacherChallenge[]>([]);
  const [challengesLoading, setChallengesLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "published" | "closed">("all");

  // Editor State
  const [editingChallengeId, setEditingChallengeId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [viewMode, setViewMode] = useState<"edit" | "preview">("edit");

  // Form Fields
  const [formWeekNumber, setFormWeekNumber] = useState<number>(1);
  const [formYear, setFormYear] = useState<number>(new Date().getFullYear());
  const [formTitle, setFormTitle] = useState("");
  const [formStartAt, setFormStartAt] = useState(""); // Vietnam local YYYY-MM-DDTHH:mm
  const [formDeadline, setFormDeadline] = useState(""); // Vietnam local YYYY-MM-DDTHH:mm
  const [formQuestions, setFormQuestions] = useState<ChallengeQuestion[]>([]);

  // Challenge server metadata
  const [activeChallenge, setActiveChallenge] = useState<TeacherChallenge | null>(null);

  // Operations state
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [operationError, setOperationError] = useState("");
  const [operationSuccess, setOperationSuccess] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [leaderboardChallenge, setLeaderboardChallenge] = useState<TeacherChallenge | null>(null);

  // Load classes owned by teacher
  const loadClasses = useCallback(async () => {
    if (!userId) return;
    setClassesLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const list = await fetchTeacherClasses(token);
      setClasses(list);
      if (list.length > 0 && !selectedClassId) {
        setSelectedClassId(list[0]!.id);
      }
    } catch {
      // non-fatal
    } finally {
      setClassesLoading(false);
    }
  }, [userId, getToken, selectedClassId]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  // Load challenges for selected class
  const loadChallenges = useCallback(async () => {
    if (!selectedClassId || !userId) return;
    setChallengesLoading(true);
    setListError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const list = await fetchTeacherChallenges(token, selectedClassId);
      setChallenges(list);
    } catch (err: any) {
      setListError(
        formatChallengeError(err?.code || "ERROR", err?.message || "", locale)
      );
    } finally {
      setChallengesLoading(false);
    }
  }, [selectedClassId, userId, getToken, locale]);

  useEffect(() => {
    loadChallenges();
  }, [loadChallenges]);

  // Set default schedule helper for a given year & week
  const applyDefaultSchedule = useCallback((year: number, week: number) => {
    const { startAtWindow, deadlineWindow } = getVietnamWeekDateRange(year, week);
    setFormStartAt(utcToVietnamDateTimeLocal(startAtWindow.toISOString()));
    setFormDeadline(utcToVietnamDateTimeLocal(deadlineWindow.toISOString()));
  }, []);

  // Initialize a blank challenge draft
  const handleStartCreateNew = () => {
    const { year, weekNumber } = getVietnamIsoWeekAndYear();
    setIsCreatingNew(true);
    setEditingChallengeId(null);
    setActiveChallenge(null);
    setViewMode("edit");
    setOperationError("");
    setOperationSuccess("");
    setConfirmPublish(false);

    setFormYear(year);
    setFormWeekNumber(weekNumber);
    setFormTitle(
      locale === "vi"
        ? `Thử thách tuần ${weekNumber}`
        : `Week ${weekNumber} Challenge`
    );
    applyDefaultSchedule(year, weekNumber);

    // Initial empty question
    setFormQuestions([
      {
        questionId: "",
        prompt: "",
        audioAssetId: null,
        options: ["", ""],
        correctIndex: 0,
        explanation: "",
      },
    ]);
  };

  // Open an existing challenge for editing or viewing
  const handleSelectChallenge = async (challenge: TeacherChallenge) => {
    setIsCreatingNew(false);
    setEditingChallengeId(challenge.id);
    setActiveChallenge(challenge);
    setViewMode("edit");
    setOperationError("");
    setOperationSuccess("");
    setConfirmPublish(false);

    setFormYear(challenge.year);
    setFormWeekNumber(challenge.weekNumber);
    setFormTitle(challenge.title);
    setFormStartAt(utcToVietnamDateTimeLocal(challenge.startAt));
    setFormDeadline(utcToVietnamDateTimeLocal(challenge.deadline));
    setFormQuestions(
      challenge.questions && challenge.questions.length > 0
        ? challenge.questions.map((q) => ({
            ...q,
            options: [...q.options],
          }))
        : []
    );

    // Fetch latest fresh detail from server
    try {
      const token = await getToken();
      if (token) {
        const fresh = await fetchTeacherChallenge(token, selectedClassId, challenge.id);
        setActiveChallenge(fresh);
        setFormQuestions(
          fresh.questions.map((q) => ({
            ...q,
            options: [...q.options],
          }))
        );
      }
    } catch {
      // Keep state from list if detail fetch fails
    }
  };

  // Change week or year in form
  const handleWeekOrYearChange = (newYear: number, newWeek: number) => {
    setFormYear(newYear);
    setFormWeekNumber(newWeek);
    if (!formTitle || formTitle.startsWith("Thử thách tuần") || formTitle.startsWith("Week ")) {
      setFormTitle(
        locale === "vi"
          ? `Thử thách tuần ${newWeek}`
          : `Week ${newWeek} Challenge`
      );
    }
    applyDefaultSchedule(newYear, newWeek);
  };

  // Question manipulation helpers
  const handleAddQuestion = () => {
    if (formQuestions.length >= 50) return;
    setFormQuestions((prev) => [
      ...prev,
      {
        questionId: "",
        prompt: "",
        audioAssetId: null,
        options: ["", ""],
        correctIndex: 0,
        explanation: "",
      },
    ]);
  };

  const handleRemoveQuestion = (index: number) => {
    setFormQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveQuestion = (index: number, direction: "up" | "down") => {
    setFormQuestions((prev) => {
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index]!;
      copy[index] = copy[targetIndex]!;
      copy[targetIndex] = temp;
      return copy;
    });
  };

  const handleUpdateQuestionField = (
    index: number,
    field: keyof ChallengeQuestion,
    value: any
  ) => {
    setFormQuestions((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index]!, [field]: value };
      return copy;
    });
  };

  const handleAddOption = (qIndex: number) => {
    setFormQuestions((prev) => {
      const copy = [...prev];
      const q = copy[qIndex]!;
      if (q.options.length >= 6) return prev;
      copy[qIndex] = { ...q, options: [...q.options, ""] };
      return copy;
    });
  };

  const handleRemoveOption = (qIndex: number, optIndex: number) => {
    setFormQuestions((prev) => {
      const copy = [...prev];
      const q = copy[qIndex]!;
      if (q.options.length <= 2) return prev;
      const newOpts = q.options.filter((_, i) => i !== optIndex);
      let newCorrectIndex = q.correctIndex;
      if (newCorrectIndex >= newOpts.length) {
        newCorrectIndex = newOpts.length - 1;
      }
      copy[qIndex] = { ...q, options: newOpts, correctIndex: newCorrectIndex };
      return copy;
    });
  };

  const handleUpdateOption = (
    qIndex: number,
    optIndex: number,
    value: string
  ) => {
    setFormQuestions((prev) => {
      const copy = [...prev];
      const q = copy[qIndex]!;
      const newOpts = [...q.options];
      newOpts[optIndex] = value;
      copy[qIndex] = { ...q, options: newOpts };
      return copy;
    });
  };

  // Save Challenge Draft
  const handleSaveDraft = async () => {
    setOperationError("");
    setOperationSuccess("");

    if (!formTitle.trim()) {
      setOperationError(
        t("Tiêu đề thử thách không được để trống.", "Challenge title cannot be empty.")
      );
      return;
    }

    if (!formStartAt || !formDeadline) {
      setOperationError(
        t("Vui lòng thiết lập giờ mở đề và hạn chót.", "Please specify start time and deadline.")
      );
      return;
    }

    const startAtUtc = vietnamDateTimeLocalToUtc(formStartAt);
    const deadlineUtc = vietnamDateTimeLocalToUtc(formDeadline);

    if (new Date(deadlineUtc) <= new Date(startAtUtc)) {
      setOperationError(
        t("Hạn chót nộp bài phải diễn ra sau giờ mở đề.", "Deadline must be after start time.")
      );
      return;
    }

    setSaving(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");

      const payload = {
        weekNumber: formWeekNumber,
        year: formYear,
        title: formTitle.trim(),
        startAt: startAtUtc,
        deadline: deadlineUtc,
        questions: formQuestions.map((q) => ({
          questionId: q.questionId || undefined,
          prompt: q.prompt.trim(),
          audioAssetId: q.audioAssetId ? q.audioAssetId.trim() : null,
          options: q.options.map((opt) => opt.trim()),
          correctIndex: q.correctIndex,
          explanation: q.explanation.trim(),
        })),
      };

      let result: TeacherChallenge;
      if (isCreatingNew || !editingChallengeId) {
        result = await createChallenge(token, selectedClassId, payload);
        setIsCreatingNew(false);
        setEditingChallengeId(result.id);
      } else {
        result = await updateChallenge(
          token,
          selectedClassId,
          editingChallengeId,
          payload
        );
      }

      setActiveChallenge(result);
      setOperationSuccess(
        t("Đã lưu bản nháp thử thách thành công!", "Challenge draft saved successfully!")
      );
      await loadChallenges();
    } catch (err: any) {
      const msg = formatChallengeError(
        err?.code || "ERROR",
        err?.message || "",
        locale
      );
      setOperationError(msg);
      // If server returns lock error, reload the challenge to reflect lock state
      if (err?.code === "CHALLENGE_LOCKED_ATTEMPTS_EXIST" && editingChallengeId) {
        const token = await getToken();
        if (token) {
          try {
            const locked = await fetchTeacherChallenge(token, selectedClassId, editingChallengeId);
            setActiveChallenge(locked);
          } catch {
            // ignore
          }
        }
      }
    } finally {
      setSaving(false);
    }
  };

  // Publish Challenge
  const handlePublish = async () => {
    if (!editingChallengeId) return;
    setOperationError("");
    setOperationSuccess("");
    setPublishing(true);

    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");

      // First save pending changes before publishing
      const startAtUtc = vietnamDateTimeLocalToUtc(formStartAt);
      const deadlineUtc = vietnamDateTimeLocalToUtc(formDeadline);

      await updateChallenge(token, selectedClassId, editingChallengeId, {
        weekNumber: formWeekNumber,
        year: formYear,
        title: formTitle.trim(),
        startAt: startAtUtc,
        deadline: deadlineUtc,
        questions: formQuestions.map((q) => ({
          questionId: q.questionId || undefined,
          prompt: q.prompt.trim(),
          audioAssetId: q.audioAssetId ? q.audioAssetId.trim() : null,
          options: q.options.map((opt) => opt.trim()),
          correctIndex: q.correctIndex,
          explanation: q.explanation.trim(),
        })),
      });

      // Then call publish
      const published = await publishChallenge(
        token,
        selectedClassId,
        editingChallengeId
      );
      setActiveChallenge(published);
      setConfirmPublish(false);
      setOperationSuccess(
        t(
          "Thử thách tuần đã được xuất bản thành công! Học sinh trong lớp có thể làm bài theo lịch.",
          "Weekly challenge published successfully! Students can participate according to the schedule."
        )
      );
      await loadChallenges();
    } catch (err: any) {
      const msg = formatChallengeError(
        err?.code || "ERROR",
        err?.message || "",
        locale
      );
      setOperationError(msg);
      if (err?.code === "CHALLENGE_LOCKED_ATTEMPTS_EXIST") {
        const token = await getToken();
        if (token) {
          try {
            const locked = await fetchTeacherChallenge(token, selectedClassId, editingChallengeId);
            setActiveChallenge(locked);
          } catch {
            // ignore
          }
        }
      }
    } finally {
      setPublishing(false);
    }
  };

  const isChallengeLocked = activeChallenge?.isLocked === true;
  const isChallengeClosed = activeChallenge?.status === "closed";
  const isReadOnly = isChallengeLocked || isChallengeClosed;

  return (
    <div className="space-y-6">
      {/* HEADER SECTION: Class Selector & Actions */}
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="badge bg-mint/40 text-forest font-semibold">
                {t("Weekly Challenge", "Weekly Challenge")}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight">
              {t("Thử thách tuần & Đề thi lớp học", "Weekly Challenges & Class Tests")}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t(
                "Mỗi lớp có duy nhất 1 thử thách tính hạng/tuần. Đề được khóa bất biến ngay khi có học sinh đầu tiên bắt đầu.",
                "Each class has exactly 1 ranked challenge per week. Content is permanently locked after the first student starts."
              )}
            </p>
          </div>

          {/* Class Selector Dropdown */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto max-w-full min-w-0">
            <label htmlFor="challenge-class-select" className="text-xs font-semibold text-ink-muted shrink-0">
              {t("Lớp học:", "Class:")}
            </label>
            <select
              id="challenge-class-select"
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setEditingChallengeId(null);
                setIsCreatingNew(false);
                setActiveChallenge(null);
              }}
              disabled={classesLoading || classes.length === 0}
              className="min-h-11 rounded-xl border border-lavender bg-white px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none w-full sm:w-auto max-w-full min-w-0 truncate"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* NO CLASSES STATE */}
      {!classesLoading && classes.length === 0 && (
        <section className="rounded-2xl bg-white p-8 text-center shadow-card">
          <p className="text-base font-semibold">
            {t("Chưa có lớp học nào.", "No classes found.")}
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            {t(
              "Vui lòng tạo lớp học trong tab 'Lớp học' trước khi soạn thử thách tuần.",
              "Please create a class in the 'Classes' tab before creating weekly challenges."
            )}
          </p>
        </section>
      )}

      {/* CHALLENGES LIST & CREATE TRIGGER */}
      {selectedClassId && !isCreatingNew && !editingChallengeId && (
        <section className="rounded-2xl bg-white p-6 shadow-card space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold">
                {t("Danh sách thử thách tuần của lớp", "Weekly Challenges for Class")}
              </h3>
              <p className="text-xs text-ink-muted">
                {t(
                  "Chọn một thử thách để xem/chỉnh sửa hoặc tạo mới cho tuần tiếp theo.",
                  "Select a challenge to view/edit or create a new one for an upcoming week."
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartCreateNew}
              className="primary min-h-11 inline-flex items-center gap-2"
            >
              <span aria-hidden="true">+</span>
              {t("Tạo thử thách mới", "Create New Challenge")}
            </button>
          </div>

          {!challengesLoading && challenges.length > 0 && (
            <div className="ux-filter-pills" role="group" aria-label={t("Lọc theo trạng thái", "Filter by status")}>
              {(
                [
                  { id: "all", label: t("Tất cả", "All"), count: challenges.length },
                  { id: "draft", label: t("Bản nháp", "Draft"), count: challenges.filter((c) => c.status === "draft").length },
                  { id: "published", label: t("Đã xuất bản", "Published"), count: challenges.filter((c) => c.status === "published").length },
                  { id: "closed", label: t("Đã kết thúc", "Closed"), count: challenges.filter((c) => c.status === "closed").length },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className="ux-pill"
                  aria-pressed={statusFilter === tab.id}
                >
                  <span>{tab.label}</span>
                  <span className="ml-1 opacity-75">({tab.count})</span>
                </button>
              ))}
            </div>
          )}

          {challengesLoading && (
            <div role="status" className="space-y-3 py-6">
              <div className="h-6 w-1/3 rounded bg-lavender animate-pulse" />
              <div className="h-16 w-full rounded-xl bg-lavender/50 animate-pulse" />
              <div className="h-16 w-full rounded-xl bg-lavender/50 animate-pulse" />
            </div>
          )}

          {listError && (
            <div role="alert" className="rounded-xl bg-[#fee2e2] p-4 text-sm text-[#991b1b]">
              <p className="font-semibold">{t("Lỗi tải danh sách thử thách:", "Failed to load challenges:")}</p>
              <p className="mt-1">{listError}</p>
              <button
                type="button"
                onClick={loadChallenges}
                className="mt-2 text-xs font-semibold underline"
              >
                {t("Thử lại", "Retry")}
              </button>
            </div>
          )}

          {!challengesLoading && !listError && challenges.length === 0 && (
            <div className="rounded-xl border border-dashed border-lavender p-10 text-center">
              <span className="text-3xl" aria-hidden="true"><AppIcon name="target" size={40} /></span>
              <h4 className="mt-2 font-semibold">
                {t("Lớp này chưa có thử thách tuần nào", "No weekly challenges created yet")}
              </h4>
              <p className="mt-1 text-sm text-ink-muted max-w-md mx-auto">
                {t(
                  "Thử thách tuần giúp học sinh rèn luyện và xếp hạng trong lớp. Mỗi tuần có 1 bộ đề riêng duy nhất.",
                  "Weekly challenges allow students to practice and rank within the class. Each week has a unique challenge."
                )}
              </p>
              <button
                type="button"
                onClick={handleStartCreateNew}
                className="primary mt-4 inline-flex items-center gap-2"
              >
                <span aria-hidden="true">+</span>
                {t("Soạn thử thách đầu tiên", "Create First Challenge")}
              </button>
            </div>
          )}

          {!challengesLoading && challenges.length > 0 && (
            <div className="content-card-grid">
              {challenges
                .filter((c) => statusFilter === "all" || c.status === statusFilter)
                .map((c) => (
                <article
                  key={c.id}
                  className="content-card"
                >
                  <div className="content-card-body space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-forest">
                        {t(`Tuần ${c.weekNumber} / ${c.year}`, `Week ${c.weekNumber} / ${c.year}`)}
                      </span>
                      <StatusBadge status={c.status} isLocked={c.isLocked} />
                      <span className="text-xs text-ink-muted">
                        • {c.totalQuestions} {t("câu hỏi", "questions")}
                      </span>
                    </div>
                    <h4 className="content-card-title">{c.title}</h4>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                      <span>
                        <strong className="text-forest">{t("Mở đề:", "Opens:")}</strong>{" "}
                        {formatVietnamDateTime(c.startAt, locale)}
                      </span>
                      <span>
                        <strong className="text-[#991b1b]">{t("Hạn nộp:", "Deadline:")}</strong>{" "}
                        {formatVietnamDateTime(c.deadline, locale)}
                      </span>
                    </div>
                  </div>

                  <div className="content-card-footer content-card-actions">
                    {c.status !== "draft" && (
                      <button
                        type="button"
                        onClick={() => setLeaderboardChallenge(c)}
                        className="secondary min-h-11 px-3 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <AppIcon name="trophy" size={16} />
                        <span>{t("Bảng xếp hạng", "Leaderboard")}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelectChallenge(c)}
                      className="secondary min-h-11 px-4 text-xs font-semibold"
                    >
                      {c.isLocked
                        ? t("Xem đề (Đã khóa)", "View Challenge (Locked)")
                        : t("Soạn / Quản lý", "Edit / Manage")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* CHALLENGE AUTHORING & PREVIEW WORKSPACE */}
      {(isCreatingNew || editingChallengeId) && (
        <section className="space-y-6">
          {/* TOP NAV & WORKSPACE BAR */}
          <div className="ux-sticky-bar flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-4 shadow-card">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsCreatingNew(false);
                  setEditingChallengeId(null);
                  setActiveChallenge(null);
                  setOperationError("");
                  setOperationSuccess("");
                }}
                className="secondary min-h-11 px-3 text-xs font-semibold inline-flex items-center gap-1.5"
                aria-label={t("Quay lại danh sách", "Back to list")}
              >
                <span aria-hidden="true">←</span>
                {t("Danh sách", "List")}
              </button>
              <div>
                <h3 className="text-base font-bold">
                  {isCreatingNew
                    ? t("Tạo thử thách mới", "Create New Challenge")
                    : activeChallenge?.title || t("Chỉnh sửa thử thách", "Edit Challenge")}
                </h3>
                {activeChallenge && (
                  <div className="mt-0.5">
                    <StatusBadge
                      status={activeChallenge.status}
                      isLocked={activeChallenge.isLocked}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeChallenge && activeChallenge.status !== "draft" && (
                <button
                  type="button"
                  onClick={() => setLeaderboardChallenge(activeChallenge)}
                  className="secondary min-h-10 rounded-xl px-3 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                >
                  <AppIcon name="trophy" size={16} />
                  <span>{t("Bảng xếp hạng", "Leaderboard")}</span>
                </button>
              )}

              {/* View Mode Toggle: Edit vs Preview */}
              <div className="ux-segmented-tabs" role="group">
                <button
                  type="button"
                  onClick={() => setViewMode("edit")}
                  className="ux-segmented-tab min-h-9 px-3 text-xs font-semibold"
                  aria-pressed={viewMode === "edit"}
                >
                  <AppIcon name="edit" size={18} /> {t("Soạn thảo", "Authoring")}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("preview")}
                  className="ux-segmented-tab min-h-9 px-3 text-xs font-semibold"
                  aria-pressed={viewMode === "preview"}
                >
                  <AppIcon name="eye" size={18} /> {t("Xem trước", "Preview")}
                </button>
              </div>

              {!isReadOnly && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={saving || publishing}
                    className="secondary min-h-10 px-4 text-xs font-semibold"
                  >
                    {saving ? t("Đang lưu…", "Saving…") : t("Lưu nháp", "Save Draft")}
                  </button>
                  {editingChallengeId && activeChallenge?.status !== "published" && (
                    <button
                      type="button"
                      onClick={() => setConfirmPublish(true)}
                      disabled={saving || publishing || formQuestions.length === 0}
                      className="primary min-h-10 px-4 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <AppIcon name="rocket" size={16} /> {t("Xuất bản", "Publish")}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* SERVER LOCK PROMINENT BANNER (BR-07 / AC-09) */}
          {isChallengeLocked && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-[#f87171] bg-[#fef2f2] p-6 shadow-sm space-y-2 text-[#991b1b]"
            >
              <div className="flex items-center gap-2">
                <span className="text-2xl" aria-hidden="true"><AppIcon name="lock" size={28} /></span>
                <h4 className="text-lg font-bold">
                  {t(
                    "Thử thách đã bị khóa bất biến (Immutability Lock)",
                    "Challenge is Permanently Locked"
                  )}
                </h4>
              </div>
              <p className="text-sm leading-relaxed">
                {t(
                  "Đã có học sinh đầu tiên bắt đầu làm bài lúc ",
                  "The first student attempt started at "
                )}
                <strong>{formatVietnamDateTime(activeChallenge.firstAttemptAt || "", locale)}</strong>.
                {t(
                  " Theo Quy tắc Nghiệp vụ BR-07, toàn bộ nội dung câu hỏi, thang điểm, đáp án đúng và thời gian làm bài đã được khóa nguyên tử để đảm bảo tính công bằng tuyệt đối cho tất cả thí sinh. Mọi thao tác chỉnh sửa đề hoặc thay đổi lịch thi đều bị vô hiệu hóa hoàn toàn.",
                  " According to Business Rule BR-07, all questions, scoring scale, correct answers, and scheduling bounds are atomically locked to ensure absolute fairness for all students. Modifying questions or schedule is completely disabled."
                )}
              </p>
            </div>
          )}

          {/* STATUS NOTIFICATIONS */}
          {operationError && (
            <div role="alert" className="rounded-xl bg-[#fee2e2] p-4 text-sm text-[#991b1b]">
              <p className="font-semibold">{t("Lỗi thao tác:", "Action error:")}</p>
              <p className="mt-1">{operationError}</p>
            </div>
          )}

          {operationSuccess && (
            <div role="status" className="rounded-xl bg-mint/40 p-4 text-sm text-forest font-medium">
              <span aria-hidden="true"><AppIcon name="check" size={20} /> </span>
              {operationSuccess}
            </div>
          )}

          {/* EDIT MODE */}
          {viewMode === "edit" && (
            <div className="space-y-6">
              {/* SETTINGS CARD: WEEK, TITLE, SCHEDULE */}
              <div className="rounded-2xl bg-white p-6 shadow-card space-y-6">
                <h4 className="text-base font-bold border-b border-lavender/60 pb-3">
                  {t("1. Thông tin kỳ thi & Lịch mở đề", "1. Challenge Information & Schedule")}
                </h4>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Year */}
                  <div>
                    <label htmlFor="challenge-year" className="block text-xs font-semibold text-ink-muted">
                      {t("Năm (Việt Nam)", "Year (Vietnam)")}
                    </label>
                    <input
                      id="challenge-year"
                      type="number"
                      min={2020}
                      max={2100}
                      value={formYear}
                      disabled={isReadOnly}
                      onChange={(e) => handleWeekOrYearChange(Number(e.target.value), formWeekNumber)}
                      className="mt-1.5 w-full min-h-11 rounded-xl border border-lavender px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                    />
                  </div>

                  {/* Week Number */}
                  <div>
                    <label htmlFor="challenge-week" className="block text-xs font-semibold text-ink-muted">
                      {t("Số thứ tự tuần ISO (1..53)", "ISO Week Number (1..53)")}
                    </label>
                    <input
                      id="challenge-week"
                      type="number"
                      min={1}
                      max={53}
                      value={formWeekNumber}
                      disabled={isReadOnly}
                      onChange={(e) => handleWeekOrYearChange(formYear, Number(e.target.value))}
                      className="mt-1.5 w-full min-h-11 rounded-xl border border-lavender px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                    />
                  </div>

                  {/* Title */}
                  <div className="sm:col-span-2">
                    <label htmlFor="challenge-title" className="block text-xs font-semibold text-ink-muted">
                      {t("Tiêu đề thử thách", "Challenge Title")} *
                    </label>
                    <input
                      id="challenge-title"
                      type="text"
                      maxLength={100}
                      value={formTitle}
                      disabled={isReadOnly}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder={t("Ví dụ: Thử thách tuần 40: Từ vựng HSK1", "e.g., Week 40 Challenge: HSK1 Vocabulary")}
                      className="mt-1.5 w-full min-h-11 rounded-xl border border-lavender px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                    />
                  </div>
                </div>

                {/* Schedule Inputs */}
                <div className="rounded-xl bg-canvas p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-forest">
                      🕒 {t("Khung thời gian tuần lịch Việt Nam:", "Vietnam Calendar Week Window:")}
                    </p>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => applyDefaultSchedule(formYear, formWeekNumber)}
                        className="text-xs font-semibold text-forest underline hover:text-ink"
                      >
                        {t("Đặt chuẩn cả tuần (T2 00:00 - CN 23:59)", "Reset to full week (Mon 00:00 - Sun 23:59)")}
                      </button>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    {/* Start At */}
                    <div>
                      <label htmlFor="challenge-startAt" className="block text-xs font-semibold text-ink-muted">
                        {t("Thời điểm mở đề (Giờ Việt Nam)", "Start Time (Vietnam Time UTC+7)")} *
                      </label>
                      <input
                        id="challenge-startAt"
                        type="datetime-local"
                        value={formStartAt}
                        disabled={isReadOnly}
                        onChange={(e) => setFormStartAt(e.target.value)}
                        className="mt-1.5 w-full min-h-11 rounded-xl border border-lavender px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                      />
                    </div>

                    {/* Deadline */}
                    <div>
                      <label htmlFor="challenge-deadline" className="block text-xs font-semibold text-ink-muted">
                        {t("Hạn chót nộp bài (Giờ Việt Nam)", "Deadline (Vietnam Time UTC+7)")} *
                      </label>
                      <input
                        id="challenge-deadline"
                        type="datetime-local"
                        value={formDeadline}
                        disabled={isReadOnly}
                        onChange={(e) => setFormDeadline(e.target.value)}
                        className="mt-1.5 w-full min-h-11 rounded-xl border border-lavender px-3 py-2 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    {t(
                      "* Theo BR-07: Giờ mở đề phải >= Thứ Hai 00:00:00 và Hạn chót nộp bài phải <= Chủ nhật 23:59:59 của tuần đã chọn. Sau hạn chót, server đóng cổng nộp bài.",
                      "* Under BR-07: Start time must be >= Monday 00:00:00 and Deadline must be <= Sunday 23:59:59 of the selected week. The server rejects submissions after the deadline."
                    )}
                  </p>
                </div>
              </div>

              {/* QUESTIONS SECTION */}
              <div className="rounded-2xl bg-white p-6 shadow-card space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lavender/60 pb-3">
                  <div>
                    <h4 className="text-base font-bold">
                      {t("2. Bộ câu hỏi thử thách", "2. Challenge Questions")}
                    </h4>
                    <p className="text-xs text-ink-muted">
                      {t(
                        `Tổng số: ${formQuestions.length}/50 câu hỏi. Mỗi câu có từ 2-6 lựa chọn và 1 giải thích chi tiết.`,
                        `Total: ${formQuestions.length}/50 questions. Each question requires 2-6 options and a detailed explanation.`
                      )}
                    </p>
                  </div>

                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={handleAddQuestion}
                      disabled={formQuestions.length >= 50}
                      className="primary min-h-11 inline-flex items-center gap-1.5 text-xs font-semibold"
                    >
                      <span aria-hidden="true">+</span>
                      {t("Thêm câu hỏi", "Add Question")}
                    </button>
                  )}
                </div>

                {formQuestions.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-lavender/40 p-3">
                    <span className="text-xs font-semibold text-ink-muted mr-1">
                      {t("Đi tới câu:", "Jump to:")}
                    </span>
                    {formQuestions.map((q, qIdx) => {
                      const isComplete =
                        Boolean(q.prompt.trim()) &&
                        q.options.filter((o) => o.trim()).length >= 2 &&
                        Boolean(q.explanation.trim());
                      return (
                        <a
                          key={qIdx}
                          href={`#challenge-q-${qIdx}`}
                          className={`inline-flex size-7 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
                            isComplete
                              ? "bg-mint text-forest border border-forest/20 hover:bg-mint/80"
                              : "bg-white text-ink-muted border border-lavender hover:border-forest"
                          }`}
                          title={
                            isComplete
                              ? t(`Câu ${qIdx + 1}: Đã điền đủ`, `Q${qIdx + 1}: Complete`)
                              : t(`Câu ${qIdx + 1}: Còn thiếu thông tin`, `Q${qIdx + 1}: Incomplete`)
                          }
                        >
                          {qIdx + 1}
                        </a>
                      );
                    })}
                  </div>
                )}

                {formQuestions.length === 0 && (
                  <div className="rounded-xl border border-dashed border-lavender p-8 text-center">
                    <p className="text-sm text-ink-muted">
                      {t("Đề thi chưa có câu hỏi nào. Nhấn 'Thêm câu hỏi' để bắt đầu soạn đề.", "No questions added yet. Click 'Add Question' to start.")}
                    </p>
                  </div>
                )}

                {/* QUESTIONS LIST */}
                <div className="space-y-6">
                  {formQuestions.map((q, qIndex) => (
                    <article
                      id={`challenge-q-${qIndex}`}
                      key={q.questionId || `q-${qIndex}`}
                      className="rounded-xl border border-lavender bg-canvas p-5 space-y-4 shadow-sm scroll-mt-24"
                    >
                      {/* Question Header */}
                      <div className="flex items-center justify-between gap-2 border-b border-lavender/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="grid size-7 place-items-center rounded-lg bg-mint text-xs font-bold text-forest">
                            {qIndex + 1}
                          </span>
                          <span className="text-sm font-semibold">
                            {t(`Câu hỏi ${qIndex + 1}`, `Question ${qIndex + 1}`)}
                          </span>
                        </div>

                        {!isReadOnly && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveQuestion(qIndex, "up")}
                              disabled={qIndex === 0}
                              className="secondary min-h-8 min-w-8 p-1 text-xs disabled:opacity-40"
                              title={t("Di chuyển lên", "Move up")}
                              aria-label={t(`Di chuyển câu ${qIndex + 1} lên`, `Move question ${qIndex + 1} up`)}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveQuestion(qIndex, "down")}
                              disabled={qIndex === formQuestions.length - 1}
                              className="secondary min-h-8 min-w-8 p-1 text-xs disabled:opacity-40"
                              title={t("Di chuyển xuống", "Move down")}
                              aria-label={t(`Di chuyển câu ${qIndex + 1} xuống`, `Move question ${qIndex + 1} down`)}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveQuestion(qIndex)}
                              disabled={formQuestions.length <= 1}
                              className="danger min-h-8 px-2 text-xs disabled:opacity-40"
                              aria-label={t(`Xóa câu hỏi ${qIndex + 1}`, `Delete question ${qIndex + 1}`)}
                            >
                              <AppIcon name="close" size={20} /> {t("Xóa", "Delete")}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Prompt */}
                      <div>
                        <label
                          htmlFor={`q-prompt-${qIndex}`}
                          className="block text-xs font-semibold text-ink-muted"
                        >
                          {t("Nội dung câu hỏi (chữ Hán / pinyin / nghĩa)", "Prompt (Hanzi / Pinyin / Meaning)")} *
                        </label>
                        <textarea
                          id={`q-prompt-${qIndex}`}
                          rows={2}
                          maxLength={500}
                          value={q.prompt}
                          disabled={isReadOnly}
                          onChange={(e) => handleUpdateQuestionField(qIndex, "prompt", e.target.value)}
                          placeholder={t("Ví dụ: '你好' có nghĩa là gì?", "e.g., What does '你好' mean?")}
                          className="mt-1 w-full rounded-xl border border-lavender bg-white p-3 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                        />
                      </div>

                      {/* Audio Asset ID (Optional) */}
                      <div>
                        <label
                          htmlFor={`q-audio-${qIndex}`}
                          className="block text-xs font-semibold text-ink-muted"
                        >
                          {t("Cloudinary Audio Public ID (Tùy chọn cho câu hỏi nghe)", "Cloudinary Audio Public ID (Optional for listening)")}
                        </label>
                        <input
                          id={`q-audio-${qIndex}`}
                          type="text"
                          value={q.audioAssetId || ""}
                          disabled={isReadOnly}
                          onChange={(e) => handleUpdateQuestionField(qIndex, "audioAssetId", e.target.value.trim() || null)}
                          placeholder={t("Ví dụ: kazhen/audio/lesson1-q1", "e.g., kazhen/audio/lesson1-q1")}
                          className="mt-1 w-full min-h-10 rounded-xl border border-lavender bg-white px-3 py-2 text-sm shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                        />
                        {q.audioAssetId && (
                          <div className="mt-2">
                            <AudioPlayer assetId={q.audioAssetId} />
                          </div>
                        )}
                      </div>

                      {/* Options */}
                      <fieldset className="space-y-3">
                        <legend className="text-xs font-semibold text-ink-muted">
                          {t("Lựa chọn đáp án (Chọn radio để đánh dấu đáp án ĐÚNG):", "Answer Options (Check radio to select CORRECT answer):")} *
                        </legend>

                        <div className="space-y-2">
                          {q.options.map((opt, optIndex) => {
                            const isCorrect = q.correctIndex === optIndex;
                            return (
                              <div
                                key={optIndex}
                                className={`flex items-center gap-2 rounded-xl border p-2 transition-colors ${
                                  isCorrect
                                    ? "border-forest bg-mint/20"
                                    : "border-lavender bg-white"
                                }`}
                              >
                                <label
                                  className="flex shrink-0 items-center gap-1.5 cursor-pointer px-2"
                                  title={t("Chọn làm đáp án đúng", "Select as correct answer")}
                                >
                                  <input
                                    type="radio"
                                    name={`q-correct-${qIndex}`}
                                    checked={isCorrect}
                                    disabled={isReadOnly}
                                    onChange={() => handleUpdateQuestionField(qIndex, "correctIndex", optIndex)}
                                    className="size-4 text-forest focus:ring-forest cursor-pointer"
                                  />
                                  <span className="text-xs font-bold">
                                    {OPTION_LABELS[optIndex]}
                                  </span>
                                </label>

                                <input
                                  type="text"
                                  value={opt}
                                  disabled={isReadOnly}
                                  onChange={(e) => handleUpdateOption(qIndex, optIndex, e.target.value)}
                                  placeholder={t(`Lựa chọn ${OPTION_LABELS[optIndex]}`, `Option ${OPTION_LABELS[optIndex]}`)}
                                  className="w-full min-h-9 rounded-lg border border-lavender/60 px-3 py-1.5 text-sm shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                                />

                                {!isReadOnly && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveOption(qIndex, optIndex)}
                                    disabled={q.options.length <= 2}
                                    className="danger min-h-8 min-w-8 p-1 text-xs disabled:opacity-30"
                                    title={t("Xóa lựa chọn", "Remove option")}
                                    aria-label={t(`Xóa lựa chọn ${OPTION_LABELS[optIndex]}`, `Remove option ${OPTION_LABELS[optIndex]}`)}
                                  >
                                    <AppIcon name="close" size={20} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {!isReadOnly && q.options.length < 6 && (
                          <button
                            type="button"
                            onClick={() => handleAddOption(qIndex)}
                            className="secondary min-h-9 px-3 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <span aria-hidden="true">+</span>
                            {t("Thêm lựa chọn", "Add Option")}
                          </button>
                        )}
                      </fieldset>

                      {/* Explanation */}
                      <div>
                        <label
                          htmlFor={`q-explanation-${qIndex}`}
                          className="block text-xs font-semibold text-ink-muted"
                        >
                          {t("Giải thích chi tiết (Bắt buộc; công bố cho học sinh sau hạn nộp)", "Detailed Explanation (Required; revealed to students after deadline)")} *
                        </label>
                        <textarea
                          id={`q-explanation-${qIndex}`}
                          rows={2}
                          maxLength={2000}
                          value={q.explanation}
                          disabled={isReadOnly}
                          onChange={(e) => handleUpdateQuestionField(qIndex, "explanation", e.target.value)}
                          placeholder={t("Ví dụ: '你好' (nǐ hǎo) là lời chào phổ biến nhất trong tiếng Trung...", "e.g., '你好' (nǐ hǎo) is the most common greeting in Chinese...")}
                          className="mt-1 w-full rounded-xl border border-lavender bg-white p-3 text-sm font-medium shadow-sm focus:border-forest focus:outline-none disabled:bg-lavender/40"
                        />
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              {/* SAVE & PUBLISH ACTION BAR */}
              {!isReadOnly && (
                <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl bg-white p-6 shadow-card">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={saving || publishing}
                    className="secondary min-h-11 px-5 text-sm font-semibold"
                  >
                    {saving ? t("Đang lưu…", "Saving…") : t("Lưu bản nháp", "Save Draft")}
                  </button>

                  {editingChallengeId && activeChallenge?.status !== "published" && (
                    <button
                      type="button"
                      onClick={() => setConfirmPublish(true)}
                      disabled={saving || publishing || formQuestions.length === 0}
                      className="primary min-h-11 px-6 text-sm font-bold"
                    >
                      <AppIcon name="rocket" size={20} /> {t("Xuất bản thử thách", "Publish Challenge")}
                    </button>
                  )}
                </div>
              )}

              {/* CONFIRM PUBLISH MODAL */}
              <Modal
                open={confirmPublish}
                onOpenChange={setConfirmPublish}
                title={t("Xác nhận xuất bản thử thách tuần", "Confirm Weekly Challenge Publication")}
                subtitle={`${formTitle} • ${t(`Tuần ${formWeekNumber}/${formYear}`, `Week ${formWeekNumber}/${formYear}`)}`}
                closeLabel={t("Đóng", "Close")}
                footer={
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmPublish(false)}
                      disabled={publishing}
                      className="secondary min-h-10 px-4 text-xs font-semibold"
                    >
                      {t("Kiểm tra lại", "Review Again")}
                    </button>
                    <button
                      type="button"
                      onClick={handlePublish}
                      disabled={publishing}
                      className="primary min-h-10 px-5 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <AppIcon name="rocket" size={16} />
                      {publishing ? t("Đang xuất bản…", "Publishing…") : t("Đồng ý xuất bản", "Yes, Publish")}
                    </button>
                  </>
                }
              >
                <div className="space-y-4 text-sm text-ink">
                  <div className="rounded-xl border border-lavender bg-canvas p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t("Số câu hỏi:", "Total questions:")}</span>
                      <strong className="text-forest">{formQuestions.length} {t("câu", "questions")}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t("Thời gian mở đề:", "Opens at:")}</span>
                      <strong>{formStartAt ? formatVietnamDateTime(vietnamDateTimeLocalToUtc(formStartAt), locale) : "—"}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">{t("Hạn chót nộp bài:", "Deadline:")}</span>
                      <strong className="text-[#991b1b]">{formDeadline ? formatVietnamDateTime(vietnamDateTimeLocalToUtc(formDeadline), locale) : "—"}</strong>
                    </div>
                  </div>
                  <p className="leading-relaxed text-ink-muted">
                    {t(
                      "Sau khi xuất bản, học sinh trong lớp sẽ nhìn thấy thử thách và có thể tham gia khi đến giờ mở đề. Đề thi sẽ tự động khóa bất biến (BR-07) ngay khi có học sinh đầu tiên bắt đầu làm bài.",
                      "Once published, students in the class can see and participate when the challenge opens. The challenge will automatically lock permanently (BR-07) once the first student starts."
                    )}
                  </p>
                </div>
              </Modal>
            </div>
          )}

          {/* PREVIEW MODE */}
          {viewMode === "preview" && (
            <div className="space-y-6">
              {/* Challenge Overview Banner in Preview */}
              <div className="rounded-2xl bg-white p-6 shadow-card space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lavender/60 pb-3">
                  <div>
                    <span className="badge bg-mint text-forest font-semibold">
                      {t("Chế độ xem trước của Giáo viên", "Teacher Preview Mode")}
                    </span>
                    <h2 className="mt-2 text-2xl font-bold tracking-tight">{formTitle}</h2>
                  </div>
                  <div className="text-right text-xs text-ink-muted">
                    <p>
                      <strong>{t("Mở đề:", "Starts:")}</strong> {formatVietnamDateTime(vietnamDateTimeLocalToUtc(formStartAt), locale)}
                    </p>
                    <p className="mt-0.5">
                      <strong className="text-[#991b1b]">{t("Hạn nộp:", "Deadline:")}</strong>{" "}
                      {formatVietnamDateTime(vietnamDateTimeLocalToUtc(formDeadline), locale)}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-canvas p-4 text-xs leading-relaxed text-ink-muted">
                  <p>
                    <AppIcon name="idea" size={24} />{" "}
                    {t(
                      "Ghi chú dành cho Giáo viên: Ở chế độ xem trước, bạn thấy trước đáp án đúng và phần giải thích. Học sinh khi làm bài sẽ KHÔNG thấy đáp án đúng hay giải thích trước hạn nộp bài (BR-07, BR-08).",
                      "Teacher Note: In preview mode, you see the correct answer indicators and explanations. Students will NOT see correct answers or explanations prior to the deadline (BR-07, BR-08)."
                    )}
                  </p>
                </div>
              </div>

              {/* Questions Preview List */}
              <div className="space-y-6">
                {formQuestions.map((q, idx) => (
                  <article
                    key={idx}
                    className="rounded-2xl bg-white p-6 shadow-card space-y-5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid size-8 place-items-center rounded-xl bg-mint text-sm font-bold text-forest">
                        {idx + 1}
                      </span>
                      <h3 className="text-lg font-bold">{q.prompt || t("(Chưa có nội dung câu hỏi)", "(No prompt entered)")}</h3>
                    </div>

                    {q.audioAssetId && (
                      <div className="max-w-md">
                        <AudioPlayer assetId={q.audioAssetId} />
                      </div>
                    )}

                    {/* Options Preview */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => {
                        const isCorrect = q.correctIndex === optIdx;
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-center gap-3 rounded-xl border p-3.5 transition-all ${
                              isCorrect
                                ? "border-forest bg-mint/30 shadow-sm"
                                : "border-lavender bg-white"
                            }`}
                          >
                            <span
                              className={`grid size-7 place-items-center rounded-lg text-xs font-bold ${
                                isCorrect
                                  ? "bg-forest text-white"
                                  : "bg-lavender text-ink"
                              }`}
                            >
                              {OPTION_LABELS[optIdx]}
                            </span>
                            <span className="text-sm font-medium">{opt || `(${t("Trống", "Empty")})`}</span>
                            {isCorrect && (
                              <span className="ml-auto text-xs font-bold text-forest">
                                <AppIcon name="check" size={20} /> {t("Đáp án đúng", "Correct")}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Explanation Box */}
                    <div className="rounded-xl border border-lavender bg-lavender/40 p-4 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-forest">
                        <span aria-hidden="true"><AppIcon name="idea" size={20} /></span>
                        <span>{t("Giải thích chi tiết (Hiển thị sau hạn nộp):", "Detailed Explanation (Shown after deadline):")}</span>
                      </div>
                      <p className="text-xs leading-relaxed text-ink">
                        {q.explanation || t("(Chưa có giải thích)", "(No explanation entered)")}
                      </p>
                    </div>
                  </article>
                ))}
              </div>

              {/* Back to Edit Button */}
              <div className="text-center pt-4">
                <button
                  type="button"
                  onClick={() => setViewMode("edit")}
                  className="primary min-h-11 px-6 text-sm font-semibold"
                >
                  <AppIcon name="edit" size={20} /> {t("Quay lại màn hình soạn thảo", "Back to Editor")}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {leaderboardChallenge && (
        <ChallengeLeaderboardModal
          open={Boolean(leaderboardChallenge)}
          onOpenChange={(open) => {
            if (!open) setLeaderboardChallenge(null);
          }}
          challengeId={leaderboardChallenge.id}
          challengeTitle={leaderboardChallenge.title}
          weekNumber={leaderboardChallenge.weekNumber}
          year={leaderboardChallenge.year}
          deadline={leaderboardChallenge.deadline}
          isTeacher={true}
        />
      )}
    </div>
  );
}
