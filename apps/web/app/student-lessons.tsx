"use client";

import { AppIcon } from "./ui/app-icon";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { NavigationIcon } from "./ui/navigation-icon";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioPlayer } from "./audio-player";
import { fetchStudentProgress, listPracticeAttempts, type PracticeAttemptSummary, type StudentProgress } from "./practice-api";
import { practiceHref } from "./practice-route";
import {
  fetchAvailableLessons,
  fetchStudentLessonDetail,
  formatLessonError,
  type Activity,
  type Lesson,
  type LessonDetail,
} from "./lessons-api";
import { Modal } from "./ui/modal";
import { LoadingState } from "./ui/loading-state";
import { useUi } from "./ui-provider";
import { FeaturedLessonSlider } from "./featured-lesson-slider";

interface StudentLessonsProps {
  initialClassId?: string | null;
  onSelectLesson?: (lessonId: string) => void;
  onReaderChange?: (open: boolean) => void;
}

export function StudentLessonsSection({ initialClassId, onReaderChange }: StudentLessonsProps) {
  const { getToken, userId } = useAuth();
  const { t, locale, profile, state: authState } = useUi();

  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lessonRequest = useRef(0);

  useEffect(() => {
    lessonRequest.current += 1;
    setLessons([]);
    setScopeFilter("all");
  }, [userId]);

  // Filters
  const [skillFilter, setSkillFilter] = useState<"all" | "vocab" | "listening" | "reading">("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "public" | "class">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Reader state
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  useEffect(() => { onReaderChange?.(Boolean(activeLessonId)); }, [activeLessonId, onReaderChange]);

  // History and resume state (P3-05)
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyList, setHistoryList] = useState<PracticeAttemptSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [studentProgress, setStudentProgress] = useState<StudentProgress | null>(null);
  const [progressError, setProgressError] = useState(false);

  const router = useRouter();

  useEffect(() => {
    const lessonId = new URLSearchParams(window.location.search).get("lessonId");
    if (lessonId) {
      router.replace(`/lessons/${encodeURIComponent(lessonId)}`);
    }
  }, [router]);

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
    const request = ++lessonRequest.current;
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const data = await fetchAvailableLessons(token, initialClassId || undefined);
      if (request === lessonRequest.current) setLessons(data);
    } catch (err: any) {
      if (request === lessonRequest.current) setError(formatLessonError(err?.code || "FETCH_FAILED", err?.message, locale));
    } finally {
      if (request === lessonRequest.current) setLoading(false);
    }
  }, [getToken, initialClassId, locale, userId]);

  useEffect(() => {
    if (authState === "ready") void loadLessons();
  }, [authState, loadLessons]);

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

  // Pagination state & calculations
  const LESSONS_PER_PAGE = 6;
  const [currentPage, setCurrentPage] = useState(1);
  const lessonListRef = useRef<HTMLDivElement>(null);

  // Reset to first page when search query or filters change
  useEffect(() => {
    setCurrentPage(1);
    if (lessonListRef.current) lessonListRef.current.scrollTop = 0;
  }, [skillFilter, scopeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLessons.length / LESSONS_PER_PAGE));
  const visiblePage = Math.min(currentPage, totalPages);
  const startIndex = (visiblePage - 1) * LESSONS_PER_PAGE;
  const pageNumbers = Array.from(new Set([1, totalPages, visiblePage - 1, visiblePage, visiblePage + 1])).filter(page => page >= 1 && page <= totalPages).sort((a, b) => a - b);
  const selectPage = (page: number) => {
    setCurrentPage(page);
    if (lessonListRef.current) lessonListRef.current.scrollTop = 0;
  };
  const paginatedLessons = filteredLessons.slice(startIndex, startIndex + LESSONS_PER_PAGE);

  // If viewing a lesson reader
  if (activeLessonId) {
    return (
      <LessonReaderView
        lessonId={activeLessonId}
        onBack={() => {
          setActiveLessonId(null);
          const url = new URL(window.location.href);
          if (url.searchParams.has("lessonId")) {
            url.searchParams.delete("lessonId");
            window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
          }
        }}
      />
    );
  }


  return (
    <div className="space-y-6" id="student-lessons-container">
      <FeaturedLessonSlider />

      <div id="lessons" className="lesson-library-heading scroll-mt-6">
        <h2 id="lessons-title">{t("Chọn bài học", "Choose a lesson")}</h2>
        <div className="lesson-library-controls">
          <button type="button" className="library-icon-button library-search-toggle" onClick={() => setSearchOpen(value => !value)} aria-expanded={searchOpen} aria-controls="lesson-search" aria-label={t("Tìm bài học", "Search lessons")}><NavigationIcon name="search" /></button>
          <button type="button" className="library-icon-button" onClick={() => setFiltersOpen(value => !value)} aria-expanded={filtersOpen} aria-controls="lesson-filters" aria-label={t("Bộ lọc bài học", "Lesson filters")}><NavigationIcon name="filter" /></button>
          {userId && <button type="button" className="library-icon-button" onClick={() => { setShowHistoryModal(true); void loadHistory(1); }} aria-label={t("Lịch sử luyện tập", "Practice history")}><AppIcon name="scroll" size={22} /></button>}
        </div>
        <div id="lesson-search" className={`lesson-search${searchOpen ? " is-open" : ""}`}>
          <NavigationIcon name="search" />
          <input type="search" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder={t("Tìm bài học…", "Find a lesson…")} aria-label={t("Tìm kiếm bài học", "Search lessons")} />
        </div>
      </div>
      {filtersOpen && <div id="lesson-filters" className="lesson-filter-panel">
        <label>{t("Kỹ năng", "Skills")}<select value={skillFilter} onChange={event => setSkillFilter(event.target.value as typeof skillFilter)}>{skillTabs.map(tab => <option key={tab.key} value={tab.key}>{t(tab.vi, tab.en)}</option>)}</select></label>
        <label>{t("Phạm vi", "Scope")}<select value={scopeFilter} onChange={event => setScopeFilter(event.target.value as typeof scopeFilter)}><option value="all">{t("Tất cả", "All")}</option><option value="public">{t("Công khai", "Public")}</option>{userId && <option value="class">{t("Lớp học của tôi", "My classes")}</option>}</select></label>
        <button type="button" className="secondary" onClick={() => { setSearchQuery(""); setScopeFilter("all"); setSkillFilter("all"); }}>{t("Đặt lại", "Reset")}</button>
      </div>}

      <section className="lesson-list-box" aria-label={t("Danh sách và phân trang bài học", "Lesson feed and pagination")} aria-busy={loading}>
        <div className="lesson-list-content" ref={lessonListRef} tabIndex={0} role="region" aria-label={t("Danh sách bài học", "Lesson feed")}>
          {loading ? (
            <LoadingState scope="cards" label={t("Đang tải danh sách bài học…", "Loading lesson feed…")} />
          ) : error ? (
            <div className="rounded-2xl border border-[#fee2e2] bg-[#fef2f2] p-6 text-center shadow-xs">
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
            <div className="lesson-list-empty rounded-2xl bg-white p-8 text-center">
              <span aria-hidden="true" className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-mint/40 text-forest">
                <AppIcon name="book" size={32} />
              </span>
              <h3 className="font-bold text-base sm:text-lg text-ink">
                {lessons.length === 0
                  ? t("Chưa có bài học nào được xuất bản", "No lessons published yet")
                  : t("Không tìm thấy bài học phù hợp", "No matching lessons found")}
              </h3>
              <p className="mt-2 text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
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
            <div className="lesson-feed" role="list" aria-label={t("Danh sách bài học", "Lesson feed")}>
              {paginatedLessons.map(lesson => <div key={lesson.id} role="listitem" className="content-card lesson-card" aria-labelledby={`lesson-title-${lesson.id}`}>
                <div className="content-card-header">
                  <span className="badge bg-lavender text-ink-muted">{t("Bài học", "Lesson")}</span>
                  <span className="content-card-meta">v{lesson.publishedVersion ?? lesson.currentVersion}</span>
                </div>
                <div className="content-card-body">
                  <h3 id={`lesson-title-${lesson.id}`} className="content-card-title"><Link href={`/lessons/${lesson.id}`}>{lesson.title}</Link></h3>
                  {lesson.description && <p className="content-card-description line-clamp-2">{lesson.description}</p>}
                  {lesson.status === "archived" && <p className="content-card-meta mt-3">{t("Đã lưu trữ · không mở lượt mới", "Archived · no new attempts")}</p>}
                </div>
                <div className="content-card-footer">
                  <span className="content-card-meta inline-flex items-center gap-1.5"><AppIcon name={lesson.scope === "public" ? "globe" : "lock"} size={16} />{lesson.scope === "public" ? t("Công khai", "Public") : t("Trong lớp", "Class lesson")}</span>
                  <Link href={`/lessons/${lesson.id}`} className="primary lesson-open" aria-label={t(`Mở bài học: ${lesson.title}`, `Open lesson: ${lesson.title}`)}><span>{t("Mở bài", "Open lesson")}</span><NavigationIcon name="arrow" /></Link>
                </div>
              </div>)}
            </div>
          )}
        </div>
        <nav aria-label={t("Phân trang bài học", "Lessons pagination")} className="lesson-pagination">
          <p className="lesson-pagination-summary">
            {loading ? t("Đang tải bài học…", "Loading lessons…") : error ? t("Không tải được danh sách", "Lesson feed unavailable") : filteredLessons.length === 0 ? t("0 bài học", "0 lessons") : t(
              `Hiển thị ${startIndex + 1}–${Math.min(startIndex + LESSONS_PER_PAGE, filteredLessons.length)} trong ${filteredLessons.length} bài học`,
              `Showing ${startIndex + 1}–${Math.min(startIndex + LESSONS_PER_PAGE, filteredLessons.length)} of ${filteredLessons.length} lessons`
            )}
          </p>
          <div className="lesson-pagination-controls">
            <button type="button" className="secondary" disabled={loading || Boolean(error) || visiblePage === 1} onClick={() => selectPage(visiblePage - 1)} aria-label={t("Trang trước", "Previous page")}>‹ {t("Trước", "Prev")}</button>
            <div className="lesson-page-numbers">
              {pageNumbers.map((page, index) => <span key={page} className="lesson-page-slot">
                {index > 0 && page - pageNumbers[index - 1] > 1 && <span className="lesson-page-ellipsis" aria-hidden="true">…</span>}
                <button type="button" disabled={loading || Boolean(error) || filteredLessons.length === 0} aria-label={t(`Trang ${page}`, `Page ${page}`)} aria-current={visiblePage === page ? "page" : undefined} onClick={() => selectPage(page)} className="lesson-page-button">{page}</button>
              </span>)}
            </div>
            <button type="button" className="secondary" disabled={loading || Boolean(error) || visiblePage === totalPages} onClick={() => selectPage(visiblePage + 1)} aria-label={t("Trang tiếp", "Next page")}>{t("Sau", "Next")} ›</button>
          </div>
        </nav>
      </section>

      {!userId && authState === "ready" && <div className="guest-learning-note"><p>{t("Bạn có thể đọc và nghe các bài công khai. Đăng nhập để tham gia lớp và lưu kết quả luyện tập.", "Read and listen to public lessons. Sign in to join a class and save your practice results.")}</p><Link href="/sign-in">{t("Đăng nhập", "Sign in")} ↗</Link></div>}

      {/* Practice History Modal (P3-05) */}
<Modal open={showHistoryModal} onOpenChange={setShowHistoryModal} title={t("Lịch sử luyện tập cá nhân", "Personal practice history")} closeLabel={t("Đóng", "Close")}>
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
                <LoadingState label={t("Đang tải lịch sử luyện tập…", "Loading practice history…")} />
              ) : historyError ? (
                <div className="rounded-xl bg-rose-50 p-4 text-xs text-rose-700">
                  {historyError}
                </div>
              ) : historyList.length === 0 ? (
                <div className="py-8 text-center text-sm text-ink-muted">
                  {t("Bạn chưa có lượt luyện tập nào.", "You have no practice attempts yet.")}
                </div>
              ) : (
                <div className="max-h-[50vh] overflow-y-auto space-y-2.5 pr-1">
                  {historyList.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-lavender p-3 transition-colors hover:border-mint"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/lessons/${item.lessonId}`}
                            onClick={() => setShowHistoryModal(false)}
                            className="font-semibold text-sm text-ink hover:text-forest hover:underline"
                          >
                            {item.lessonTitle}
                          </Link>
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
                            <AppIcon name="lock" size={20} /> {t("Lớp đã rời", "Left class")}
                          </span>
                        ) : item.status !== "abandoned" ? (
                          <Link
                            href={practiceHref(item.activityId, item.lessonId, item.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="primary text-xs py-1.5 px-3"
                          >
                            {item.status === "in_progress"
                              ? t("Tiếp tục", "Resume")
                              : t("Xem kết quả", "View result")} →
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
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

      </Modal>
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

  if (loading) return <LoadingState label={t("Đang tải bài học…", "Loading lesson…")} scope="page" />;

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
              <span aria-hidden="true"><AppIcon name="globe" size={20} /></span>
              {t("Công khai", "Public")}
            </span>
          ) : (
            <span className="badge bg-lavender text-forest font-semibold">
              <span aria-hidden="true"><AppIcon name="academy" size={20} /></span>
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
            <AppIcon name="archive" size={28} />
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
              <AppIcon name="idea" size={28} />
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
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-xl bg-forest text-white font-bold text-sm" lang="zh-Hans">
                文
              </span>
              <h2 id="reading-section-title" className="text-lg font-bold tracking-tight text-ink">
                {t("Bài đọc · Hội thoại", "Reading & Dialogue")}
              </h2>
            </div>

            {/* Reading helper controls */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPinyin(!showPinyin)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all inline-flex items-center gap-1.5 active:scale-[0.98] ${
                  showPinyin ? "bg-mint/80 text-forest shadow-xs font-bold" : "bg-lavender/50 text-ink-muted hover:text-forest"
                }`}
                aria-pressed={showPinyin}
              >
                <span>Pinyin</span>
                <AppIcon name={showPinyin ? "check" : "close"} size={16} />
              </button>
              <button
                type="button"
                onClick={() => setShowTranslation(!showTranslation)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all inline-flex items-center gap-1.5 active:scale-[0.98] ${
                  showTranslation ? "bg-mint/80 text-forest shadow-xs font-bold" : "bg-lavender/50 text-ink-muted hover:text-forest"
                }`}
                aria-pressed={showTranslation}
              >
                <span>{t("Nghĩa Việt", "Translation")}</span>
                <AppIcon name={showTranslation ? "check" : "close"} size={16} />
              </button>
            </div>
          </div>

          {/* Reading Text Display */}
          {content?.text ? (
            <div className="space-y-5">
              {/* Hanzi Text */}
              <div className="rounded-2xl bg-canvas border border-line/80 p-5 sm:p-6">
                <p className="text-[11px] font-bold uppercase tracking-wider text-forest mb-2.5">
                  {t("Chữ Hán (Hanzi)", "Chinese Characters")}
                </p>
                <div
                  lang="zh-Hans"
                  className="reader-copy text-xl sm:text-2xl leading-loose text-ink whitespace-pre-wrap selection:bg-mint/80 selection:text-forest"
                >
                  {content.text}
                </div>
              </div>

              {/* Pinyin */}
              {showPinyin && content.pinyin && (
                <div className="rounded-2xl bg-mint/15 border border-forest/20 p-4 sm:p-5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-forest mb-1.5">
                    {t("Phiên âm (Pinyin)", "Romanization (Pinyin)")}
                  </p>
                  <p
                    lang="zh-Latn"
                    className="reader-copy text-base text-forest font-medium leading-relaxed whitespace-pre-wrap"
                  >
                    {content.pinyin}
                  </p>
                </div>
              )}

              {/* Translation */}
              {showTranslation && content.translation && (
                <div className="rounded-2xl bg-white border border-line p-4 sm:p-5 shadow-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-1.5">
                    {t("Bản dịch tiếng Việt", "Vietnamese translation")}
                  </p>
                  <p className="reader-copy text-sm text-ink leading-relaxed whitespace-pre-wrap">
                    {content.translation}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-canvas border border-line/80 p-8 text-center text-ink-muted text-sm">
              {t("Bài học này chưa có nội dung văn bản đọc.", "This lesson has no reading text content.")}
            </div>
          )}

          {/* Audio Player for Lesson Content (FR-13, P0-05 Backend Stream) */}
          <div className="pt-4 border-t border-line/60 space-y-3">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <span aria-hidden="true" className="text-forest"><AppIcon name="headphones" size={18} /></span>
              {t("Phát âm thanh bài đọc", "Dialogue audio playback")}
            </h3>
            {content?.audioAssetId ? (
              <div className="rounded-2xl bg-canvas border border-line/80 p-4">
                <AudioPlayer
                  assetId={content.audioAssetId}
                  title={lesson.title}
                  className="w-full"
                />
              </div>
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
          <div className="flex items-center gap-2.5 border-b border-line/60 pb-4">
            <span className="grid size-8 place-items-center rounded-xl bg-lavender text-forest font-bold text-sm">
              <AppIcon name="target" size={20} />
            </span>
            <div>
              <h2 id="activities-overview-title" className="text-lg font-bold tracking-tight text-ink">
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
            <div className="rounded-2xl bg-canvas border border-line/80 p-6 text-center text-sm text-ink-muted">
              {t("Chưa có hoạt động luyện tập nào.", "No practice activities available.")}
            </div>
          ) : (
            <div className="space-y-4">
              {activities.map((act, idx) => (
                <div
                  key={act.id || idx}
                  className="content-card space-y-3"
                >
                  <div className="content-card-header">
                    <span className="badge bg-lavender text-forest font-semibold text-xs">
                      <AppIcon name={act.type === "quiz" ? "target" : "puzzle"} size={16} />
                      {act.type === "quiz"
                        ? t("Trắc nghiệm", "Quiz")
                        : t("Ghép cặp", "Matching")}
                    </span>
                    <span className="text-xs font-medium text-ink-muted">
                      {act.units?.length || 0}{" "}
                      {act.type === "quiz"
                        ? t("câu hỏi", "questions")
                        : t("cặp từ", "pairs")}
                    </span>
                  </div>

                  <h3 className="content-card-title">{act.title}</h3>
                  {act.instructions && (
                    <p className="content-card-description line-clamp-2">
                      {act.instructions}
                    </p>
                  )}

                  {/* Indicators for questions */}
                  {act.type === "quiz" && act.units?.some((u) => u.requiresAudio) && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-forest font-medium">
                      <span aria-hidden="true"><AppIcon name="speaker" size={16} /></span>
                      {t("Có câu hỏi nghe phát âm", "Includes listening questions")}
                    </span>
                  )}

                  {/* Launch Quiz Practice (P3-03) */}
                  {act.type === "quiz" && !isArchived && (
                    <div className="content-card-footer content-card-actions">
                      {!userId ? (
                        <Link
                          href="/sign-in"
                          className="primary inline-flex text-xs py-2 px-3.5 font-semibold w-full justify-center active:scale-[0.98]"
                        >
                          <AppIcon name="lock" size={16} /> {t("Đăng nhập để luyện tập", "Sign in to practice")}
                        </Link>
                      ) : (
                        <Link
                          href={practiceHref(act.id, lesson.id)}
                          className="primary inline-flex text-xs py-2 px-3.5 font-semibold w-full justify-center active:scale-[0.98]"
                        >
                          {t("Luyện tập trắc nghiệm", "Practice Quiz")}
                        </Link>
                      )}
                    </div>
                  )}

                  {/* Launch Matching Game (P3-04) */}
                  {act.type === "matching" && !isArchived && (
                    <div className="content-card-footer content-card-actions">
                      {!userId ? (
                        <Link
                          href="/sign-in"
                          className="primary inline-flex text-xs py-2 px-3.5 font-semibold w-full justify-center active:scale-[0.98]"
                        >
                          <AppIcon name="lock" size={16} /> {t("Đăng nhập để chơi game ghép cặp", "Sign in to play matching game")}
                        </Link>
                      ) : (
                        <Link
                          href={practiceHref(act.id, lesson.id)}
                          className="primary inline-flex text-xs py-2 px-3.5 font-semibold w-full justify-center active:scale-[0.98]"
                        >
                          <AppIcon name="puzzle" size={16} /> {t("Chơi game ghép cặp", "Play Matching Game")}
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Practice status; launch actions live in each activity card. */}
          <div className="pt-4 border-t border-line/60 space-y-3">
            {isArchived && <p className="text-xs text-ink-muted">
              {t("Bài học đã lưu trữ. Không thể bắt đầu lượt luyện tập mới.", "This lesson is archived. New practice attempts are unavailable.")}
            </p>}
            <p className="text-[11px] text-ink-muted text-center leading-4">
              {t(
                "Luyện tập trắc nghiệm và ghép cặp được chấm theo thang điểm 100, có phản hồi tức thì và có thể luyện lại.",
                "Quiz and matching practice use a 100-point scale, with instant feedback and repeat practice."
              )}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
