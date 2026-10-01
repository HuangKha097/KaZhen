"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AudioPlayer } from "./audio-player";
import { QuizPracticeView } from "./quiz-practice";
import { MatchingPracticeView } from "./matching-practice";
import { fetchStudentProgress, listPracticeAttempts, type PracticeAttemptSummary, type StudentProgress } from "./practice-api";
import {
  fetchAvailableLessons,
  fetchStudentLessonDetail,
  formatLessonError,
  type Activity,
  type Lesson,
  type LessonDetail,
} from "./lessons-api";
import { useUi } from "./ui-provider";

interface StudentLessonsProps {
  initialClassId?: string | null;
  onSelectLesson?: (lessonId: string) => void;
}

export function StudentLessonsSection({ initialClassId }: StudentLessonsProps) {
  const { getToken, userId } = useAuth();
  const { t, locale, profile, state: authState } = useUi();

  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [skillFilter, setSkillFilter] = useState<"all" | "vocab" | "listening" | "reading">("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "public" | "class">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Reader state
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);

  // History and resume state (P3-05)
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyList, setHistoryList] = useState<PracticeAttemptSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [studentProgress, setStudentProgress] = useState<StudentProgress | null>(null);
  const [progressError, setProgressError] = useState(false);
  const [resumeActivity, setResumeActivity] = useState<{
    attemptId: string;
    activityId: string;
    type: "quiz" | "matching" | string;
    lessonTitle: string;
  } | null>(null);

  const loadHistory = useCallback(async (page = 1) => {
    if (!userId) return;
    setLoadingHistory(true);
    setHistoryError(null);
    if (page === 1) {
      setStudentProgress(null);
      setProgressError(false);
    }
    try {
      const token = await getToken();
      if (!token) throw new Error(t("Phiên đăng nhập đã hết hạn", "Session expired"));
      const res = await listPracticeAttempts(token, { page, limit: 20 });
      setHistoryList((previous) => page === 1 ? res.data : [...previous, ...res.data]);
      setHistoryPage(page);
      setHistoryTotalPages(res.meta.totalPages);
      if (page === 1) {
        try {
          setStudentProgress(await fetchStudentProgress(token));
          setProgressError(false);
        } catch {
          setProgressError(true);
        }
      }
    } catch (err: any) {
      setHistoryError(err?.message || "Không thể tải lịch sử luyện tập");
    } finally {
      setLoadingHistory(false);
    }
  }, [getToken, t, userId]);

  const loadLessons = useCallback(async () => {

    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const data = await fetchAvailableLessons(token, initialClassId || undefined);
      setLessons(data);
    } catch (err: any) {
      setError(formatLessonError(err?.code || "FETCH_FAILED", err?.message, locale));
    } finally {
      setLoading(false);
    }
  }, [getToken, initialClassId, locale]);

  useEffect(() => {
    loadLessons();
  }, [loadLessons]);

  // Skill tabs
  const skillTabs: { key: "all" | "vocab" | "listening" | "reading"; vi: string; en: string }[] = [
    { key: "all", vi: "Tất cả bài học", en: "All lessons" },
    { key: "reading", vi: "Đọc hiểu", en: "Reading" },
    { key: "listening", vi: "Nghe", en: "Listening" },
    { key: "vocab", vi: "Từ vựng", en: "Vocabulary" },
  ];

  // Filtering
  const filteredLessons = lessons.filter((lesson) => {
    // Scope filter
    if (scopeFilter === "public" && lesson.scope !== "public") return false;
    if (scopeFilter === "class" && lesson.scope !== "class") return false;

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = lesson.title.toLowerCase().includes(q);
      const matchDesc = lesson.description?.toLowerCase().includes(q);
      if (!matchTitle && !matchDesc) return false;
    }

    // Skill filter
    if (skillFilter === "reading") {
      // All lessons with text or general lessons
      return true;
    }
    if (skillFilter === "listening") {
      // Title or description mentions listening, or will be filtered by audio
      return true;
    }
    if (skillFilter === "vocab") {
      // Vocabulary focus
      return true;
    }

    return true;
  });

  // If viewing a lesson reader
  if (activeLessonId) {
    return (
      <LessonReaderView
        lessonId={activeLessonId}
        onBack={() => setActiveLessonId(null)}
      />
    );
  }

  // If resuming an attempt directly from history (P3-05)
  if (resumeActivity) {
    if (resumeActivity.type === "matching") {
      return (
        <MatchingPracticeView
          activityId={resumeActivity.activityId}
          attemptId={resumeActivity.attemptId}
          lessonTitle={resumeActivity.lessonTitle}
          onExit={() => setResumeActivity(null)}
        />
      );
    }
    return (
      <QuizPracticeView
        activityId={resumeActivity.activityId}
        attemptId={resumeActivity.attemptId}
        lessonTitle={resumeActivity.lessonTitle}
        onExit={() => setResumeActivity(null)}
      />
    );
  }


  return (
    <div className="space-y-6" id="student-lessons-container">
      {/* Scope and Skill Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Kỹ năng", "Skills")}>
          {skillTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={skillFilter === tab.key ? "primary" : "secondary"}
              aria-pressed={skillFilter === tab.key}
              onClick={() => setSkillFilter(tab.key)}
            >
              {t(tab.vi, tab.en)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Scope selector */}
          <div className="flex rounded-xl bg-lavender/60 p-1" role="group" aria-label={t("Phạm vi", "Scope")}>
            <button
              type="button"
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                scopeFilter === "all" ? "bg-white text-forest shadow-xs" : "text-ink-muted hover:text-forest"
              }`}
              onClick={() => setScopeFilter("all")}
            >
              {t("Tất cả", "All")}
            </button>
            <button
              type="button"
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                scopeFilter === "public" ? "bg-white text-forest shadow-xs" : "text-ink-muted hover:text-forest"
              }`}
              onClick={() => setScopeFilter("public")}
            >
              {t("Công khai", "Public")}
            </button>
            {userId && (
              <button
                type="button"
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  scopeFilter === "class" ? "bg-white text-forest shadow-xs" : "text-ink-muted hover:text-forest"
                }`}
                onClick={() => setScopeFilter("class")}
              >
                {t("Lớp học của tôi", "My Classes")}
              </button>
            )}
          </div>

          {userId && (
            <button
              type="button"
              onClick={() => {
                setShowHistoryModal(true);
                void loadHistory(1);
              }}
              className="rounded-xl border border-lavender bg-lavender/40 px-3 py-1.5 text-xs font-semibold text-forest hover:bg-lavender/80 transition-all inline-flex items-center gap-1.5 min-h-9"
            >
              <span aria-hidden="true">📜</span>
              {t("Lịch sử luyện tập", "Practice history")}
            </button>
          )}

          <span className="badge bg-mint/40 text-forest" title={t("Không giới hạn thứ tự", "No sequential locking")}>
            <span aria-hidden="true">🔓</span>
            {t("Tự do chọn bài", "Choose freely")}
          </span>
        </div>
      </div>

      {/* Guest notice banner (FR-03) */}
      {!userId && authState === "ready" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mint/70 bg-mint/20 p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-forest font-bold">
              ℹ
            </span>
            <p className="text-sm text-forest leading-5">
              {t(
                "Bạn đang duyệt với tư cách Khách. Bạn có thể tự do mở đọc và nghe tất cả các bài học công khai. Đăng nhập để tham gia lớp và lưu kết quả học tập.",
                "You are browsing as a Guest. You can freely read and listen to all public lessons. Sign in to join classes and save study progress."
              )}
            </p>
          </div>
          <Link href="/sign-in" className="primary shrink-0 text-xs py-2 px-4">
            {t("Đăng nhập ngay", "Sign in now")}
          </Link>
        </div>
      )}

      {/* Search Input */}
      <div className="relative">
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t("Tìm kiếm bài học theo tiêu đề hoặc mô tả...", "Search lessons by title or description...")}
          aria-label={t("Tìm kiếm bài học", "Search lessons")}
          className="w-full rounded-xl border border-mint/70 bg-white px-4 py-3 text-sm placeholder:text-ink-muted/70 focus:border-forest focus:outline-hidden focus:ring-2 focus:ring-forest/20"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-muted hover:text-forest"
            aria-label={t("Xóa tìm kiếm", "Clear search")}
          >
            ✕
          </button>
        )}
      </div>

      {/* Lessons List States */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2" aria-busy="true" aria-label={t("Đang tải bài học", "Loading lessons")}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="animate-pulse rounded-2xl border border-mint/40 bg-white p-5 space-y-4">
              <div className="flex justify-between items-center">
                <div className="h-5 w-24 rounded-full bg-lavender/60" />
                <div className="h-5 w-16 rounded-full bg-lavender/60" />
              </div>
              <div className="h-6 w-3/4 rounded-md bg-lavender/60" />
              <div className="h-4 w-full rounded-md bg-lavender/40" />
              <div className="h-10 w-full rounded-xl bg-lavender/50" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#fee2e2] bg-[#fef2f2] p-6 text-center">
          <p className="text-sm font-semibold text-[#991b1b]">{error}</p>
          <button
            type="button"
            onClick={loadLessons}
            className="secondary mt-4 inline-flex text-xs"
          >
            {t("Thử lại", "Try again")}
          </button>
        </div>
      ) : filteredLessons.length === 0 ? (
        <div className="rounded-2xl border border-mint/40 bg-white p-8 text-center">
          <span aria-hidden="true" className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-mint/50 text-2xl text-forest">
            学
          </span>
          <h3 className="font-semibold text-lg">
            {lessons.length === 0
              ? t("Chưa có bài học nào được xuất bản", "No lessons published yet")
              : t("Không tìm thấy bài học phù hợp", "No matching lessons found")}
          </h3>
          <p className="mt-2 text-sm text-ink-muted max-w-md mx-auto">
            {lessons.length === 0
              ? t(
                  "Giáo viên chưa xuất bản bài học công khai hoặc bài học trong lớp của bạn. Vui lòng quay lại sau.",
                  "No public lessons or class lessons have been published yet. Please check back later."
                )
              : t(
                  "Hãy thử thay đổi từ khóa tìm kiếm hoặc chọn bộ lọc kỹ năng khác.",
                  "Try changing your search terms or selecting a different skill filter."
                )}
          </p>
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSkillFilter("all");
                setScopeFilter("all");
              }}
              className="secondary mt-4 inline-flex text-xs"
            >
              {t("Đặt lại bộ lọc", "Reset filters")}
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2" role="feed" aria-label={t("Danh sách bài học", "Lesson feed")}>
          {filteredLessons.map((lesson) => (
            <article
              key={lesson.id}
              className="flex flex-col justify-between rounded-2xl border border-mint/50 bg-white p-5 shadow-xs transition-shadow hover:shadow-card focus-within:ring-2 focus-within:ring-forest/20"
              aria-labelledby={`lesson-title-${lesson.id}`}
            >
              <div>
                {/* Header tags */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {lesson.scope === "public" ? (
                      <span className="badge bg-mint text-forest font-medium">
                        <span aria-hidden="true">🌐</span>
                        {t("Công khai", "Public")}
                      </span>
                    ) : (
                      <span className="badge bg-lavender text-forest font-medium">
                        <span aria-hidden="true">🏫</span>
                        {t("Lớp học", "Class lesson")}
                      </span>
                    )}
                    {lesson.publishedVersion && (
                      <span className="badge bg-lavender/50 text-ink-muted text-[11px]">
                        v{lesson.publishedVersion}
                      </span>
                    )}
                    {lesson.status === "archived" && (
                      <span className="badge bg-[#ffedd5] text-[#9a3412] font-semibold text-[11px]">
                        {t("Đã lưu trữ", "Archived")}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-forest" title={t("Tự do chọn bài", "Choose freely")}>
                    {t("Mở tự do", "Open access")}
                  </span>
                </div>

                {/* Lesson title and description */}
                <h3
                  id={`lesson-title-${lesson.id}`}
                  className="text-lg font-bold tracking-tight text-[#191c1e] line-clamp-2"
                >
                  {lesson.title}
                </h3>
                {lesson.description && (
                  <p className="mt-2 text-sm text-ink-muted line-clamp-3 leading-6">
                    {lesson.description}
                  </p>
                )}
              </div>

              {/* Action footer */}
              <div className="mt-5 pt-4 border-t border-mint/30 flex items-center justify-between gap-3">
                <span className="text-xs text-ink-muted">
                  {lesson.status === "archived"
                    ? t("Không mở lượt mới", "No new attempts")
                    : t("Sẵn sàng học", "Ready to learn")}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveLessonId(lesson.id)}
                  className="primary text-xs py-2 px-4 font-semibold"
                  aria-label={t(`Mở bài học: ${lesson.title}`, `Open lesson: ${lesson.title}`)}
                >
                  {t("Mở bài học", "Open lesson")} <span aria-hidden="true">→</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Practice History Modal (P3-05) */}
      {showHistoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="relative max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-lavender pb-4">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-mint text-forest font-bold text-sm">
                  📜
                </span>
                <h3 id="history-modal-title" className="text-lg font-bold">
                  {t("Lịch sử luyện tập cá nhân", "Personal Practice History")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="secondary text-xs px-2.5 py-1"
                aria-label={t("Đóng", "Close")}
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {studentProgress && !progressError && (
                <div className="grid gap-3 rounded-xl bg-mint/20 p-4 text-sm sm:grid-cols-3" aria-label={t("Tiến độ của tôi", "My progress")}>
                  <div><span className="block text-xs text-ink-muted">{t("Tổng XP", "Total XP")}</span><strong>{studentProgress.totalXp === undefined ? "—" : `${studentProgress.totalXp} XP`}</strong></div>
                  <div><span className="block text-xs text-ink-muted">{t("Streak hiện tại", "Current streak")}</span><strong>{studentProgress.currentStreak} {t("ngày", "days")}</strong></div>
                  <div><span className="block text-xs text-ink-muted">{t("Hôm nay", "Today")}</span><strong>{studentProgress.hasCompletedToday ? t("Đã luyện", "Completed") : t("Cần luyện", "Practice needed")}</strong></div>
                  <p className="text-xs text-ink-muted sm:col-span-3">{studentProgress.weekProtectionUsed ? t(`Đã bảo vệ ngày ${studentProgress.weekProtectedDate} trong tuần này`, `Protected ${studentProgress.weekProtectedDate} this week`) : t("Chưa dùng ngày bảo vệ tuần này", "Weekly protection unused")}</p>
                </div>
              )}
              {progressError && <p className="text-xs text-amber-700">{t("Chưa tải được XP/streak. Mở lại lịch sử để thử lại.", "XP/streak unavailable. Reopen history to retry.")}</p>}
              {loadingHistory ? (
                <div className="py-8 text-center text-sm text-ink-muted">
                  {t("Đang tải lịch sử luyện tập…", "Loading practice history…")}
                </div>
              ) : historyError ? (
                <div className="rounded-xl bg-rose-50 p-4 text-xs text-rose-700">
                  {historyError}
                </div>
              ) : historyList.length === 0 ? (
                <div className="py-8 text-center text-sm text-ink-muted">
                  {t("Bạn chưa có lượt luyện tập nào.", "You have no practice attempts yet.")}
                </div>
              ) : (
                historyList.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-lavender p-3 transition-colors hover:border-mint"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-ink">
                          {item.lessonTitle}
                        </span>
                        <span className="badge bg-lavender/60 text-[11px]">
                          {item.activityType === "matching"
                            ? t("Ghép thẻ", "Matching")
                            : t("Trắc nghiệm", "Quiz")}
                        </span>
                        {item.scope === "class" && (
                          <span className="badge bg-mint/50 text-forest text-[11px]">
                            {t("Lớp học", "Class")}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted">
                        {item.activityTitle} · {new Date(item.createdAt).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US")}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="block font-bold text-sm text-forest">
                          {item.scoreFormatted ? `${item.scoreFormatted} / 100` : t("Chưa có điểm", "No score")}
                        </span>
                        <span className={`text-[11px] font-medium ${item.status === "completed" ? "text-emerald-700" : "text-amber-700"}`}>
                          {item.status === "completed" ? t("Đã hoàn thành", "Completed") : item.status === "abandoned" ? t("Đã bỏ dở", "Abandoned") : t("Đang làm", "In progress")}
                        </span>
                      </div>

                      {item.contentRestricted ? (
                        <span
                          className="badge bg-lavender text-ink-muted text-xs cursor-not-allowed"
                          title={t(
                            "Học liệu riêng của lớp học đã rời. Điểm số được bảo lưu an toàn nhưng không thể xem lại đề bài (BR-04).",
                            "Private material from a class you left. Score is retained safely but questions are not shown (BR-04)."
                          )}
                        >
                          🔒 {t("Lớp đã rời", "Left class")}
                        </span>
                      ) : item.status !== "abandoned" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setShowHistoryModal(false);
                            setResumeActivity({
                              attemptId: item.id,
                              activityId: item.activityId,
                              type: item.activityType,
                              lessonTitle: item.lessonTitle,
                            });
                          }}
                          className="primary text-xs py-1.5 px-3"
                        >
                          {item.status === "in_progress"
                            ? t("Tiếp tục", "Resume")
                            : t("Xem kết quả", "View result")}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
              {!loadingHistory && !historyError && historyPage < historyTotalPages && <button type="button" className="secondary w-full text-xs" onClick={() => void loadHistory(historyPage + 1)}>{t("Xem thêm lượt", "Load more attempts")}</button>}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="secondary text-xs"
              >
                {t("Đóng", "Close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// ----------------------------------------------------------------------------
// Lesson Reader View: Reading, Listening stream, Practice Overview (FR-03, BR-05)
// ----------------------------------------------------------------------------

interface LessonReaderProps {
  lessonId: string;
  onBack: () => void;
}

export function LessonReaderView({ lessonId, onBack }: LessonReaderProps) {
  const { getToken, userId } = useAuth();
  const { t, locale, profile, state: authState } = useUi();

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Toggles for reading assist
  const [showPinyin, setShowPinyin] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);

  // Active quiz practice activity (P3-03)
  const [activeQuizActivityId, setActiveQuizActivityId] = useState<string | null>(null);

  // Active matching game activity (P3-04)
  const [activeMatchingActivityId, setActiveMatchingActivityId] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const data = await fetchStudentLessonDetail(token, lessonId);
      setLesson(data);
    } catch (err: any) {
      setError(formatLessonError(err?.code || "FETCH_FAILED", err?.message, locale));
    } finally {
      setLoading(false);
    }
  }, [getToken, lessonId, locale]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse" aria-busy="true" aria-label={t("Đang tải bài học", "Loading lesson")}>
        <div className="h-10 w-32 rounded-xl bg-lavender/60" />
        <div className="rounded-2xl border border-mint/40 bg-white p-6 space-y-4">
          <div className="h-8 w-2/3 rounded-lg bg-lavender/60" />
          <div className="h-4 w-full rounded-md bg-lavender/40" />
          <div className="h-24 w-full rounded-xl bg-lavender/30" />
        </div>
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="rounded-2xl border border-[#fee2e2] bg-[#fef2f2] p-8 text-center">
        <h3 className="text-base font-bold text-[#991b1b]">
          {error || t("Không tìm thấy bài học", "Lesson not found")}
        </h3>
        <p className="mt-2 text-sm text-[#7f1d1d]">
          {t(
            "Bài học này không tồn tại hoặc bạn chưa được cấp quyền truy cập.",
            "This lesson does not exist or you do not have permission to view it."
          )}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={onBack} className="secondary text-xs">
            ← {t("Quay lại danh sách", "Back to list")}
          </button>
          <button type="button" onClick={loadDetail} className="primary text-xs">
            {t("Thử lại", "Try again")}
          </button>
        </div>
      </div>
    );
  }

  const isArchived = lesson.status === "archived";
  const version = lesson.version;
  const content = version?.content;
  const activities = lesson.activities || [];

  if (activeQuizActivityId) {
    return (
      <QuizPracticeView
        activityId={activeQuizActivityId}
        lessonTitle={lesson.title}
        onExit={() => setActiveQuizActivityId(null)}
      />
    );
  }

  if (activeMatchingActivityId) {
    return (
      <MatchingPracticeView
        activityId={activeMatchingActivityId}
        lessonTitle={lesson.title}
        onExit={() => setActiveMatchingActivityId(null)}
      />
    );
  }

  return (
    <div className="space-y-6" id="lesson-reader-root">
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="secondary inline-flex items-center gap-2 text-xs py-2 px-3 font-medium"
        >
          <span aria-hidden="true">←</span>
          {t("Quay lại danh sách bài học", "Back to lessons")}
        </button>

        <div className="flex items-center gap-2">
          {lesson.scope === "public" ? (
            <span className="badge bg-mint text-forest font-semibold">
              <span aria-hidden="true">🌐</span>
              {t("Công khai", "Public")}
            </span>
          ) : (
            <span className="badge bg-lavender text-forest font-semibold">
              <span aria-hidden="true">🏫</span>
              {t("Lớp học", "Class")}
            </span>
          )}
          {version && (
            <span className="badge bg-lavender/60 text-ink-muted">
              v{version.version}
            </span>
          )}
          {isArchived && (
            <span className="badge bg-[#ffedd5] text-[#9a3412] font-semibold">
              {t("Đã lưu trữ", "Archived")}
            </span>
          )}
        </div>
      </div>

      {/* Lesson Header Banner */}
      <section className="rounded-2xl bg-white p-6 shadow-card space-y-3">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#191c1e]">
          {lesson.title}
        </h1>
        {lesson.description && (
          <p className="text-sm text-ink-muted leading-6 max-w-3xl">
            {lesson.description}
          </p>
        )}
      </section>

      {/* Notice Banner: Archived Lesson (BR-05) */}
      {isArchived && (
        <aside
          role="status"
          className="rounded-2xl border-2 border-[#fdba74] bg-[#fff7ed] p-4 text-[#9a3412] flex items-start gap-3"
        >
          <span className="text-xl" aria-hidden="true">
            ⚠️
          </span>
          <div>
            <h4 className="font-bold text-sm">
              {t("Bài học đã lưu trữ", "Archived lesson")}
            </h4>
            <p className="mt-1 text-xs leading-5">
              {t(
                "Bài học này đã được giáo viên lưu trữ và không mở lượt luyện tập mới (BR-05). Bạn vẫn có thể xem lại bài đọc và nghe audio học liệu.",
                "This lesson has been archived by the teacher and does not allow new practice attempts (BR-05). You can still review the reading text and listen to audio."
              )}
            </p>
          </div>
        </aside>
      )}

      {/* Notice Banner: Guest notice (FR-03) */}
      {!userId && (
        <aside
          role="status"
          className="rounded-2xl border border-mint/70 bg-mint/20 p-4 text-forest flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-forest font-bold">
              💡
            </span>
            <p className="text-xs leading-5">
              {t(
                "Bạn đang học với tư cách Khách. Đăng nhập để ghi nhận tiến độ, điểm số, 10 XP mỗi lượt hoàn thành và duy trì streak học tập!",
                "You are studying as a Guest. Sign in to track progress, score, earn 10 XP per completion and keep your daily streak!"
              )}
            </p>
          </div>
          <Link href="/sign-in" className="primary text-xs py-1.5 px-3 shrink-0">
            {t("Đăng nhập", "Sign in")}
          </Link>
        </aside>
      )}

      {/* Main Content Area: Reading & Audio */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)]">
        {/* Left Column: Reading Content */}
        <section
          className="rounded-2xl bg-white p-6 shadow-card space-y-6"
          aria-labelledby="reading-section-title"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mint/30 pb-4">
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-full bg-mint text-forest font-bold text-sm" lang="zh-Hans">
                文
              </span>
              <h2 id="reading-section-title" className="text-lg font-bold tracking-tight">
                {t("Bài đọc · Hội thoại", "Reading & Dialogue")}
              </h2>
            </div>

            {/* Reading helper controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPinyin(!showPinyin)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  showPinyin ? "bg-mint text-forest" : "bg-lavender/60 text-ink-muted"
                }`}
                aria-pressed={showPinyin}
              >
                Pinyin {showPinyin ? "✓" : "✕"}
              </button>
              <button
                type="button"
                onClick={() => setShowTranslation(!showTranslation)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  showTranslation ? "bg-mint text-forest" : "bg-lavender/60 text-ink-muted"
                }`}
                aria-pressed={showTranslation}
              >
                {t("Nghĩa Việt", "Translation")} {showTranslation ? "✓" : "✕"}
              </button>
            </div>
          </div>

          {/* Reading Text Display */}
          {content?.text ? (
            <div className="space-y-6">
              {/* Hanzi Text */}
              <div className="rounded-xl bg-lavender/30 p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-forest mb-2">
                  {t("Chữ Hán (Hanzi)", "Chinese Characters")}
                </p>
                <div
                  lang="zh-Hans"
                  className="font-sans text-xl sm:text-2xl leading-relaxed text-[#191c1e] whitespace-pre-wrap selection:bg-mint/80 selection:text-forest"
                >
                  {content.text}
                </div>
              </div>

              {/* Pinyin */}
              {showPinyin && content.pinyin && (
                <div className="rounded-xl bg-mint/10 border border-mint/40 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-forest mb-1.5">
                    {t("Phiên âm (Pinyin)", "Romanization (Pinyin)")}
                  </p>
                  <p
                    lang="zh-Latn"
                    className="text-base text-[#006c49] font-medium leading-relaxed whitespace-pre-wrap"
                  >
                    {content.pinyin}
                  </p>
                </div>
              )}

              {/* Translation */}
              {showTranslation && content.translation && (
                <div className="rounded-xl bg-white border border-mint/60 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                    {t("Bản dịch tiếng Việt", "Vietnamese translation")}
                  </p>
                  <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap italic">
                    {content.translation}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-lavender/20 p-8 text-center text-ink-muted text-sm">
              {t("Bài học này chưa có nội dung văn bản đọc.", "This lesson has no reading text content.")}
            </div>
          )}

          {/* Audio Player for Lesson Content (FR-13, P0-05 Backend Stream) */}
          <div className="pt-4 border-t border-mint/30 space-y-3">
            <h3 className="text-sm font-bold text-[#191c1e] flex items-center gap-2">
              <span aria-hidden="true">🎧</span>
              {t("Phát âm thanh bài đọc", "Dialogue audio playback")}
            </h3>
            {content?.audioAssetId ? (
              <AudioPlayer
                assetId={content.audioAssetId}
                title={lesson.title}
                className="mt-2"
              />
            ) : (
              <p className="text-xs text-ink-muted italic">
                {t(
                  "Bài học này không có file ghi âm phát kèm.",
                  "This lesson has no attached audio recording."
                )}
              </p>
            )}
          </div>
        </section>

        {/* Right Column: Practice Activities Overview (FR-04, FR-05, BR-05) */}
        <section
          className="rounded-2xl bg-white p-6 shadow-card space-y-5"
          aria-labelledby="activities-overview-title"
        >
          <div className="flex items-center gap-2 border-b border-mint/30 pb-4">
            <span className="grid size-8 place-items-center rounded-full bg-lavender text-forest font-bold text-sm">
              🎯
            </span>
            <div>
              <h2 id="activities-overview-title" className="text-lg font-bold tracking-tight">
                {t("Nội dung luyện tập", "Practice activities")}
              </h2>
              <p className="text-xs text-ink-muted">
                {t(
                  `${activities.length} hoạt động trong bản xuất bản này`,
                  `${activities.length} activities in this published version`
                )}
              </p>
            </div>
          </div>

          {activities.length === 0 ? (
            <div className="rounded-xl bg-lavender/20 p-6 text-center text-sm text-ink-muted">
              {t("Chưa có hoạt động luyện tập nào.", "No practice activities available.")}
            </div>
          ) : (
            <div className="space-y-4">
              {activities.map((act, idx) => (
                <div
                  key={act.id || idx}
                  className="rounded-xl border border-mint/50 bg-[#faf8ff] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="badge bg-mint text-forest font-semibold text-xs">
                      {act.type === "quiz"
                        ? t("Trắc nghiệm", "Quiz")
                        : t("Ghép cặp", "Matching")}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {act.units?.length || 0}{" "}
                      {act.type === "quiz"
                        ? t("câu hỏi", "questions")
                        : t("cặp từ", "pairs")}
                    </span>
                  </div>

                  <h3 className="font-bold text-sm text-[#191c1e]">{act.title}</h3>
                  {act.instructions && (
                    <p className="text-xs text-ink-muted leading-5">
                      {act.instructions}
                    </p>
                  )}

                  {/* Indicators for questions */}
                  {act.type === "quiz" && act.units?.some((u) => u.requiresAudio) && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#006c49] font-medium">
                      <span aria-hidden="true">🔊</span>
                      {t("Có câu hỏi nghe phát âm", "Includes listening questions")}
                    </span>
                  )}

                  {/* Launch Quiz Practice (P3-03) */}
                  {act.type === "quiz" && !isArchived && (
                    <div className="pt-2">
                      {!userId ? (
                        <Link
                          href="/sign-in"
                          className="primary inline-flex text-xs py-2 px-3 font-semibold"
                        >
                          🔒 {t("Đăng nhập để luyện tập", "Sign in to practice")}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveQuizActivityId(act.id)}
                          className="primary inline-flex text-xs py-2 px-3 font-semibold"
                        >
                          ✍️ {t("Luyện tập trắc nghiệm", "Practice Quiz")}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Launch Matching Game (P3-04) */}
                  {act.type === "matching" && !isArchived && (
                    <div className="pt-2">
                      {!userId ? (
                        <Link
                          href="/sign-in"
                          className="primary inline-flex text-xs py-2 px-3 font-semibold"
                        >
                          🔒 {t("Đăng nhập để chơi game ghép cặp", "Sign in to play matching game")}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveMatchingActivityId(act.id)}
                          className="primary inline-flex text-xs py-2 px-3 font-semibold"
                        >
                          🧩 {t("Chơi game ghép cặp", "Play Matching Game")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Practice Action */}
          <div className="pt-4 border-t border-mint/30 space-y-3">
            {isArchived ? (
              <button
                type="button"
                disabled
                className="w-full rounded-xl bg-lavender py-3 text-center text-xs font-bold text-ink-muted cursor-not-allowed opacity-75"
              >
                {t("Bài học đã lưu trữ (Không mở lượt mới - BR-05)", "Lesson archived (No new attempts - BR-05)")}
              </button>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const firstQuiz = activities.find((a) => a.type === "quiz");
                  const firstMatching = activities.find((a) => a.type === "matching");

                  if (!firstQuiz && !firstMatching) {
                    return (
                      <button
                        type="button"
                        disabled
                        className="w-full rounded-xl bg-lavender py-3 text-center text-xs font-bold text-ink-muted cursor-not-allowed opacity-75"
                      >
                        {t("Bài học chưa có hoạt động luyện tập nào", "No practice activities in this lesson")}
                      </button>
                    );
                  }

                  if (!userId) {
                    return (
                      <Link
                        href="/sign-in"
                        className="primary w-full py-3 text-center text-xs font-bold shadow-xs block"
                      >
                        🔒 {t("Đăng nhập để bắt đầu luyện tập & chơi game", "Sign in to practice & play games")}
                      </Link>
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {firstQuiz && (
                        <button
                          type="button"
                          onClick={() => setActiveQuizActivityId(firstQuiz.id)}
                          className="primary w-full py-3 text-center text-xs font-bold shadow-xs"
                        >
                          ✍️ {t("Luyện tập trắc nghiệm", "Start Quiz Practice")}
                        </button>
                      )}
                      {firstMatching && (
                        <button
                          type="button"
                          onClick={() => setActiveMatchingActivityId(firstMatching.id)}
                          className="secondary border border-forest/30 text-forest w-full py-3 text-center text-xs font-bold shadow-xs hover:bg-mint/20"
                        >
                          🧩 {t("Chơi game ghép cặp", "Play Matching Game")}
                        </button>
                      )}
                    </div>
                  );
                })()}
                <p className="text-[11px] text-ink-muted text-center leading-4">
                  {t(
                    "Luyện tập trắc nghiệm & game ghép cặp tự chấm thang điểm 100, phản hồi tức thì và không giới hạn lượt thử (BR-01, FR-04, FR-05).",
                    "Quiz practice & matching game with 100-point scale, instant feedback, and no retry limits (BR-01, FR-04, FR-05)."
                  )}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
