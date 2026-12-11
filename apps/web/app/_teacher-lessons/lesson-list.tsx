"use client";

import { Archive, BookOpen, Check, FileText, LayoutGrid, Pencil, Plus, Search, Sparkles } from "lucide-react";
import type { TeacherClass } from "../classes-api";
import type { Lesson } from "../lessons-api";
import { useTeacherRoute } from "../teacher/workspace-route";
import { useUi } from "../ui-provider";
import { AppIcon } from "../ui/app-icon";
import { ListPagination } from "../ui/list-pagination";
import { LoadingState } from "../ui/loading-state";

const statuses = [
  { key: "all", vi: "Tất cả", en: "All", Icon: LayoutGrid },
  { key: "published", vi: "Đã xuất bản", en: "Published", Icon: Check },
  { key: "draft", vi: "Bản nháp", en: "Draft", Icon: Pencil },
  { key: "archived", vi: "Đã lưu trữ", en: "Archived", Icon: Archive },
] as const;

export function StatusBadge({ status }: { status: Lesson["status"] }) {
  const { t } = useUi();
  const { vi, en, Icon } = statuses.find(item => item.key === status)!;
  return <span className="teacher-status" data-status={status}><Icon size={15} aria-hidden/>{t(vi, en)}</span>;
}

export function LessonList({ lessons, classes, loading, error, retry, create, archive }: {
  lessons: Lesson[]; classes: TeacherClass[]; loading: boolean; error: string;
  retry: () => void; create: (pdf: boolean) => void; archive: (id: string) => void;
}) {
  const { t, locale } = useUi();
  const { query, go } = useTeacherRoute();
  const search = query.get("q") || "";
  const scope = query.get("scope") || "";
  const status = statuses.find(item => item.key === query.get("status"))?.key || "all";
  const sort = query.get("sort") || "recent";
  const size = [6, 12, 24].includes(Number(query.get("size"))) ? Number(query.get("size")) : 6;
  const filter = (key: string, value: string) => go("", { page: "", [key]: value }, true);
  const normalized = search.trim().toLocaleLowerCase(locale);
  const date = (lesson: Lesson) => Date.parse(lesson.updatedAt || lesson.createdAt || "") || 0;
  const filtered = lessons.filter(lesson => (status === "all" || status === lesson.status)
    && (!scope || scope === lesson.classId || (scope === "public" && lesson.scope === "public"))
    && lesson.title.toLocaleLowerCase(locale).includes(normalized))
    .sort((a, b) => sort === "title" ? a.title.localeCompare(b.title, locale) : sort === "oldest" ? date(a) - date(b) : date(b) - date(a));
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(query.get("page"))) || 1));
  const start = (page - 1) * size;
  return <div className="teacher-library">
    <div className="teacher-counts" role="group" aria-label={t("Trạng thái bài học", "Lesson status")}>
      {statuses.map(({ key, vi, en, Icon }) => <button key={key} data-status={key} aria-pressed={status === key} onClick={() => filter("status", key)}>
        <Icon size={17} aria-hidden/>{t(vi, en)} <strong>{loading || error ? "—" : key === "all" ? lessons.length : lessons.filter(l => l.status === key).length}</strong>
      </button>)}
    </div>
    <section className="teacher-compose">
      <div className="teacher-compose-icon"><Sparkles size={24} aria-hidden/></div>
      <div><h2>{t("Soạn bài Nghe & Đọc", "Create a listening & reading lesson")}</h2><p>{t("Thêm âm thanh hoặc bài đọc, soạn câu hỏi rồi xuất bản cho lớp học.", "Add audio or a reading passage, write questions, then publish to your class.")}</p></div>
      <div className="teacher-actions"><button className="primary" onClick={() => create(false)}><Plus size={18}/>{t("Tạo bài học mới", "New lesson")}</button>
        <button className="secondary" onClick={() => create(true)}><FileText size={18}/>{t("Tạo bài ôn từ PDF", "Create from PDF")}</button></div>
    </section>
    <h2 className="teacher-section-title">{t("Danh sách bài học", "Lesson library")}</h2>
    <div className="teacher-filters">
      <label className="teacher-search"><Search size={18}/><input aria-label={t("Tìm tên bài học", "Search lessons")} type="search" value={search} onChange={e => filter("q", e.target.value)} placeholder={t("Tìm kiếm theo tên bài học…", "Search by lesson title…")}/></label>
      <select aria-label={t("Lớp học", "Class")} value={scope} onChange={e => filter("scope", e.target.value)}>
        <option value="">{t("Lớp học · Tất cả lớp", "Class · All classes")}</option><option value="public">{t("Công khai", "Public")}</option>
        {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label={t("Trạng thái", "Status")} value={status} onChange={e => filter("status", e.target.value)}>
        {statuses.map(item => <option key={item.key} value={item.key}>{t("Trạng thái · ", "Status · ")}{t(item.vi, item.en)}</option>)}</select>
      <select aria-label={t("Sắp xếp", "Sort")} value={sort} onChange={e => filter("sort", e.target.value)}>
        <option value="recent">{t("Mới nhất", "Newest first")}</option><option value="oldest">{t("Cũ nhất", "Oldest first")}</option><option value="title">{t("Tên bài A–Z", "Title A–Z")}</option></select>
    </div>
    {loading ? <LoadingState label={t("Đang tải bài học…", "Loading lessons…")}/> : error ? <div role="alert" className="teacher-empty">{error}<button className="secondary" onClick={retry}>{t("Thử lại", "Retry")}</button></div> : !filtered.length ?
      <div className="teacher-empty"><BookOpen size={32}/><h3>{lessons.length ? t("Không tìm thấy bài học", "No matching lessons") : t("Chưa có bài học", "No lessons yet")}</h3>
        {lessons.length > 0 && <button className="secondary" onClick={() => go("", { q: "", scope: "", status: "", page: "" }, true)}>{t("Xóa bộ lọc", "Clear filters")}</button>}</div> :
      <><div className="teacher-lesson-grid">{filtered.slice(start, start + size).map(item => <article className="content-card teacher-lesson-card" key={item.id}>
        <div className="content-card-header"><StatusBadge status={item.status}/><span className="teacher-version">v{item.currentVersion}</span></div>
        <h3>{item.title}</h3><p className="teacher-scope"><AppIcon size={15} name={item.scope === "public" ? "globe" : "lock"}/>
          {item.scope === "public" ? t("Công khai", "Public") : classes.find(c => c.id === item.classId)?.name || t("Lớp riêng", "Private class")}</p>
        {item.description && <p className="teacher-description line-clamp-2">{item.description}</p>}
        {date(item) > 0 && <p className="teacher-date">{t("Cập nhật ", "Updated ")}{new Intl.DateTimeFormat(locale, {dateStyle:"short"}).format(date(item))}</p>}
        <div className="teacher-actions"><button className={item.status === "draft" ? "secondary" : "primary"} onClick={() => go(item.id + "/details")}><AppIcon name={item.status === "draft" ? "edit" : "book"} size={16}/>{item.status === "draft" ? t("Chỉnh sửa", "Edit") : t("Xem & Quản lý", "Manage")}</button>
          {!(item.scope === "class" && item.publishedVersion != null) && <button className="secondary" onClick={() => go(item.id + "/preview")}><AppIcon name="eye" size={16}/>{t("Xem trước", "Preview")}</button>}
          {item.scope === "class" && item.publishedVersion != null && <button className="secondary" onClick={() => go(item.id + "/results")}>{t("Kết quả lớp", "Class results")}</button>}
          {item.status === "published" && <button className="secondary teacher-icon-action" aria-label={t("Lưu trữ bài học", "Archive lesson")} title={t("Lưu trữ bài học", "Archive lesson")} onClick={() => archive(item.id)}><Archive size={16}/></button>}
        </div></article>)}</div>
        <div className="teacher-pagination"><ListPagination page={page} totalPages={pages} onPageChange={n => filter("page", String(n))} label={t("Phân trang bài học", "Lesson pages")} summary={t(`Hiển thị ${start + 1}–${Math.min(start + size, filtered.length)} trong ${filtered.length} bài học`, `Showing ${start + 1}–${Math.min(start + size, filtered.length)} of ${filtered.length} lessons`)}/>
          <select aria-label={t("Số bài mỗi trang", "Lessons per page")} value={size} onChange={e => filter("size", e.target.value)}>{[6,12,24].map(n => <option key={n} value={n}>{n} {t("bài / trang", "per page")}</option>)}</select></div></>}
  </div>;
}
