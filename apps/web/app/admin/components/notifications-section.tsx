"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { NotificationItem, type NotificationPriority, type NotificationType } from "../../ui/notification-item";
import { adminGetData, adminGetPaged, adminReads } from "../admin-api";
import { formatShortDateTime, makeOperationKey } from "../admin-metrics";
import type { PagedResponse } from "../admin-types";
import { PaginationBar, SkeletonRows, SlideOverDrawer, StatusChip } from "./admin-primitives";
import type { SectionSharedProps } from "./sections-core";

const base = "/admin/notifications";
const types = {
  GENERAL: ["Thông báo chung", "General"], PROMOTION: ["Ưu đãi", "Promotion"], BILLING: ["Thanh toán", "Billing"],
  LEARNING: ["Học tập", "Learning"], SYSTEM: ["Hệ thống", "System"], ACCOUNT: ["Tài khoản", "Account"],
} as const;
const audiences = {
  ALL: ["Toàn hệ thống", "Everyone"], STUDENTS: ["Học viên", "Students"], TEACHERS: ["Giáo viên", "Teachers"],
  STUDENT_FREE: ["Học viên Free", "Free Students"], STUDENT_PLUS: ["Student Plus", "Student Plus"],
  TEACHER_FREE: ["Giáo viên Free", "Free Teachers"], TEACHER_PRO: ["Teacher Pro", "Teacher Pro"],
  SPECIFIC_USERS: ["Tài khoản cụ thể", "Selected accounts"],
} as const;
const states = { PUBLISHED: ["Đã gửi", "Sent"], DRAFT: ["Bản nháp", "Draft"], REVOKED: ["Đã thu hồi", "Revoked"], QUEUED: ["Đang chờ xử lý", "Queued"] } as const;
const priorities = { NORMAL: ["Bình thường", "Normal"], IMPORTANT: ["Quan trọng", "Important"], URGENT: ["Khẩn", "Urgent"] } as const;
type Audience = keyof typeof audiences;
type Selected = { id: string; displayName?: string; emailMasked?: string | null };
type Draft = { title: string; message: string; type: NotificationType; priority: NotificationPriority; audience: Audience; actionUrl: string; recipients: Selected[] };
type Row = Omit<Draft, "message" | "recipients" | "actionUrl"> & {
  id: string; source: "ADMIN" | "SYSTEM"; status: keyof typeof states; revision: number; recipientCount: number;
  readCount: number; createdBy?: string; createdAt: string; publishedAt?: string; revokedBy?: string; revokedAt?: string;
};
type Detail = Row & { message: string; actionUrl?: string; userIds?: string[]; selectedUsers?: Selected[]; revokeReason?: string; lastError?: string };
type Stats = { drafts: number; sent: number; delivered: number; readRate: number };
const emptyDraft: Draft = { title: "", message: "", type: "GENERAL", priority: "NORMAL", audience: "ALL", actionUrl: "", recipients: [] };
const audiencePayload = (draft: Draft) => ({ audience: draft.audience, userIds: draft.audience === "SPECIFIC_USERS" ? draft.recipients.map(user => user.id) : [] });

export function NotificationsSection({ locale, getToken, mutate, openMutation, onToast, hasPerm }: SectionSharedProps) {
  const vi = locale === "vi";
  const t = (a: string, b: string) => vi ? a : b;
  const label = (names: readonly [string, string]) => names[vi ? 0 : 1];
  const canManage = hasPerm("admin.ops.manage");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PagedResponse<Row> | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [reload, setReload] = useState(0);
  const [listError, setListError] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [editor, setEditor] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [userQuery, setUserQuery] = useState("");
  const [matches, setMatches] = useState<Selected[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [estimate, setEstimate] = useState<number | null>(null);
  const operationKey = useRef("");
  const detailRequest = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true);
    setListError(false);
    const timer = setTimeout(() => {
      setListError(false);
      const params = new URLSearchParams({ page: String(page), limit: "20" });
      for (const [key, value] of Object.entries({ status, type, source, query: query.trim() })) if (value) params.set(key, value);
      void Promise.all([
        adminGetPaged<Row>(getToken, `${base}?${params}`, controller.signal),
        adminGetData<Stats>(getToken, `${base}/stats`, controller.signal),
      ]).then(([result, totals]) => {
        if (!controller.signal.aborted) { setRows(result); setStats(totals); }
      }).catch(() => { if (!controller.signal.aborted) setListError(true); })
        .finally(() => { if (!controller.signal.aborted) setListLoading(false); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [getToken, page, status, type, source, query, reload]);

  const specific = editor?.audience === "SPECIFIC_USERS";
  useEffect(() => {
    setMatches([]);
    setSearchFailed(false);
    if (!specific || userQuery.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void adminReads.users(getToken, { query: userQuery.trim(), status: "active", page: 1, limit: 8 }, controller.signal).then(result => {
        if (!controller.signal.aborted) setMatches(result.data.flatMap(user => user.id ? [{ id: user.id, displayName: user.displayName || user.clerkUserId, emailMasked: user.emailMasked }] : []));
      }).catch(() => { if (!controller.signal.aborted) setSearchFailed(true); });
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [getToken, specific, userQuery]);

  function edit(item?: Detail) {
    setError(""); setEstimate(null); setUserQuery("");
    operationKey.current = makeOperationKey("notification");
    setEditing(item ?? null);
    setEditor(item ? { ...item, actionUrl: item.actionUrl ?? "", recipients: (item.userIds ?? []).map(id => item.selectedUsers?.find(user => user.id === id) ?? { id }) } : emptyDraft);
  }
  function change(patch: Partial<Draft>) {
    operationKey.current = makeOperationKey("notification");
    setEstimate(null);
    setEditor(previous => previous ? { ...previous, ...patch } : previous);
  }
  async function show(id: string) {
    const request = ++detailRequest.current;
    setError("");
    try {
      const result = await adminGetData<Detail>(getToken, `${base}/${id}`);
      if (detailRequest.current === request) setDetail(result);
    } catch { if (detailRequest.current === request) setError(t("Không tải được chi tiết.", "Could not load notification details.")); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editor || busy) return;
    const { title, message, type, priority, actionUrl } = editor;
    const path = actionUrl.trim();
    if (path && (!path.startsWith("/") || path.startsWith("//") || /[\\%\s]/.test(path))) {
      setError(t("Đường dẫn phải là trang nội bộ KaZhen.", "Enter an internal KaZhen path.")); return;
    }
    setBusy(true); setError("");
    try {
      const payload = { title: title.trim(), message: message.trim(), type, priority, ...audiencePayload(editor), actionUrl: path || null };
      const result = editing
        ? await mutate<{ id: string }>(`${base}/${editing.id}`, "PATCH", { ...payload, expectedRevision: editing.revision })
        : await mutate<{ id: string }>(base, "POST", { ...payload, operationKey: operationKey.current });
      setEditor(null); setReload(value => value + 1);
      onToast(t("Đã lưu bản nháp.", "Draft saved."));
      await show(result.id);
    } catch (cause) { setError((cause as Error).message || t("Không thể lưu.", "Could not save.")); }
    finally { setBusy(false); }
  }
  async function preview(input: Pick<Draft, "audience" | "recipients">) {
    return mutate<{ count: number }>(`${base}/preview-recipients`, "POST", audiencePayload(input as Draft));
  }
  async function confirm(item: Detail, action: "publish" | "revoke" | "delete") {
    setBusy(true); setError("");
    try {
      const count = action === "publish" ? (await preview({ audience: item.audience, recipients: (item.userIds ?? []).map(id => ({ id })) })).count : null;
      if (count === 0) { setError(t("Không có người nhận hợp lệ.", "There are no eligible recipients.")); return; }
      const title = action === "publish" ? t("Gửi thông báo", "Send notification") : action === "revoke" ? t("Thu hồi thông báo", "Revoke notification") : t("Xóa bản nháp", "Delete draft");
      openMutation({ title, actionLabel: title, tone: action === "publish" ? "primary" : "danger", stepUpLabel: "L2",
        summaryPairs: [{ label: t("Tiêu đề", "Title"), value: item.title }, ...(count === null ? [] : [{ label: label(audiences[item.audience]), value: t(`Dự kiến ${count} người`, `Estimated ${count} recipients`) }])],
        extraContent: count !== null && item.audience === "ALL" ? <p role="alert">{t("Thông báo sẽ gửi đến toàn bộ tài khoản đang hoạt động.", "This sends to every active account.")}</p> : undefined,
        onSubmit: async (reason, key) => {
          await mutate(action === "delete" ? `${base}/${item.id}` : `${base}/${item.id}/${action}`, action === "delete" ? "DELETE" : "POST", { reason, operationKey: key, expectedRevision: item.revision });
          setDetail(null); setReload(value => value + 1);
          onToast(action === "publish" ? t("Đã phân phối thông báo.", "Notification delivered.") : t("Đã lưu thay đổi.", "Change saved."));
        },
      });
    } catch (cause) { setError((cause as Error).message || t("Không thể kiểm tra người nhận.", "Could not check recipients.")); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-bold">{t("Quản lý thông báo", "Manage notifications")}</h1>
        <p className="text-sm text-ink-muted">{t("Tạo, gửi và theo dõi thông báo đến người dùng KaZhen.", "Create, send and track notifications for KaZhen users.")}</p></div>
      {canManage && <button className="adm-btn-primary" onClick={() => edit()}>{t("Tạo thông báo", "New notification")}</button>}
    </header>
    {stats && <div className="grid grid-cols-2 gap-2 md:grid-cols-4" aria-label={t("Thống kê gửi trong 90 ngày", "90-day delivery stats")}>
      {[[t("Đã gửi · 90 ngày", "Sent · 90 days"), stats.sent], [t("Bản nháp", "Drafts"), stats.drafts], [t("Lượt phân phối", "Deliveries"), stats.delivered], [t("Tỷ lệ đọc", "Read rate"), `${(stats.readRate * 100).toFixed(1)}%`]].map(([name, value]) =>
        <div key={name} className="rounded-xl border border-line p-3"><p className="text-xs text-ink-muted">{name}</p><p className="text-xl font-semibold tabular-nums">{value}</p></div>)}
    </div>}
    <div className="flex flex-wrap gap-2">
      <div className="adm-segmented" aria-label={t("Trạng thái", "Status")}>{["", "PUBLISHED", "DRAFT", "REVOKED"].map(value =>
        <button key={value} className="adm-segmented-item" aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); }}>{value ? label(states[value as keyof typeof states]) : t("Tất cả", "All")}</button>)}</div>
      <input className="adm-input max-w-60" type="search" aria-label={t("Tìm tiêu đề", "Search titles")} placeholder={t("Tìm tiêu đề", "Search titles")} maxLength={120} value={query} onChange={event => { setPage(1); setQuery(event.target.value); }} />
      <select className="adm-input max-w-44" aria-label={t("Loại", "Type")} value={type} onChange={event => { setPage(1); setType(event.target.value); }}><option value="">{t("Mọi loại", "All types")}</option>{Object.entries(types).map(([key, names]) => <option key={key} value={key}>{label(names)}</option>)}</select>
      <select className="adm-input max-w-44" aria-label={t("Nguồn gửi", "Source")} value={source} onChange={event => { setPage(1); setSource(event.target.value); }}><option value="">{t("Mọi nguồn", "All sources")}</option><option value="ADMIN">Admin</option><option value="SYSTEM">{t("Hệ thống", "System")}</option></select>
    </div>
    {error && !detail && !editor && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {listError ? <p role="alert">{t("Không tải được thông báo.", "Could not load notifications.")} <button className="adm-btn-ghost" onClick={() => setReload(value => value + 1)}>{t("Thử lại", "Retry")}</button></p>
      : listLoading || !rows ? <SkeletonRows rows={5} /> : !rows.data.length ? <p>{t("Chưa có thông báo phù hợp.", "No matching notifications.")}</p> : <>
        <div className="overflow-x-auto"><table className="adm-table w-full text-left text-sm">
          <thead><tr>{[t("Tiêu đề", "Title"), t("Loại", "Type"), t("Đối tượng", "Audience"), t("Nguồn", "Source"), t("Trạng thái", "Status"), t("Nhận", "Delivered"), t("Đọc", "Read"), t("Người tạo", "Creator"), t("Ngày gửi", "Sent at"), t("Thao tác", "Action")].map(text => <th key={text}>{text}</th>)}</tr></thead>
          <tbody>{rows.data.map(row => <tr key={row.id}><td className="min-w-40 font-semibold">{row.title}</td><td>{label(types[row.type])}</td><td>{label(audiences[row.audience])}</td><td>{row.source === "ADMIN" ? "Admin" : t("Hệ thống", "System")}</td><td><StatusChip label={label(states[row.status])} tone={row.status === "PUBLISHED" ? "ok" : "muted"} /></td><td>{row.recipientCount}</td><td>{row.readCount}</td><td>{row.createdBy ?? "—"}</td><td>{formatShortDateTime(row.publishedAt, locale)}</td><td><button className="adm-btn-ghost" onClick={() => void show(row.id)}>{t("Chi tiết", "Details")}</button></td></tr>)}</tbody>
        </table></div>
        <PaginationBar {...rows.meta} onPage={setPage} locale={locale} />
      </>}
    <SlideOverDrawer open={Boolean(detail || editor)} title={editor ? (editing ? t("Sửa bản nháp", "Edit draft") : t("Tạo thông báo", "New notification")) : detail?.title ?? ""}
      onClose={() => { if (!busy) { detailRequest.current++; setDetail(null); setEditor(null); setError(""); } }}>
      {error && <p role="alert" className="mb-3 text-sm text-rose-800">{error}</p>}
      {editor ? <form className="space-y-3 text-sm" onSubmit={save}>
        <label className="block">{t("Tiêu đề", "Title")}<input className="adm-input mt-1" required maxLength={120} value={editor.title} onChange={event => change({ title: event.target.value })} /></label>
        <label className="block">{t("Nội dung", "Message")}<textarea className="adm-textarea mt-1" required maxLength={1000} rows={4} value={editor.message} onChange={event => change({ message: event.target.value })} /></label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label>{t("Loại", "Type")}<select className="adm-input mt-1" value={editor.type} onChange={event => change({ type: event.target.value as NotificationType })}>{Object.entries(types).map(([key, names]) => <option key={key} value={key}>{label(names)}</option>)}</select></label>
          <label>{t("Ưu tiên", "Priority")}<select className="adm-input mt-1" value={editor.priority} onChange={event => change({ priority: event.target.value as NotificationPriority })}>{Object.entries(priorities).map(([key, names]) => <option key={key} value={key}>{label(names)}</option>)}</select></label>
        </div>
        <label className="block">{t("Đối tượng nhận", "Audience")}<select className="adm-input mt-1" value={editor.audience} onChange={event => change({ audience: event.target.value as Audience })}>{Object.entries(audiences).map(([key, names]) => <option key={key} value={key}>{label(names)}</option>)}</select></label>
        {specific && <div className="space-y-2">
          <input type="search" className="adm-input" aria-label={t("Tìm tài khoản", "Find accounts")} placeholder={t("Tên, email hoặc ID", "Name, email or ID")} maxLength={128} value={userQuery} onChange={event => setUserQuery(event.target.value)} />
          {searchFailed && <p role="alert">{t("Không thể tìm người dùng.", "Could not search accounts.")}</p>}
          <ul>{matches.filter(user => !editor.recipients.some(selected => selected.id === user.id)).map(user => <li key={user.id}>
            <button type="button" className="adm-btn-ghost" disabled={editor.recipients.length >= 100} onClick={() => change({ recipients: [...editor.recipients, user] })}>+ {user.displayName || user.id} {user.emailMasked}</button>
          </li>)}</ul>
          <ul className="flex flex-wrap gap-1">{editor.recipients.map(user => <li key={user.id}><button type="button" className="adm-btn-ghost" onClick={() => change({ recipients: editor.recipients.filter(entry => entry.id !== user.id) })}>{user.displayName || user.id} ×</button></li>)}</ul>
        </div>}
        <label className="block">{t("Đường dẫn nội bộ (tùy chọn)", "Internal link (optional)")}<input className="adm-input mt-1" placeholder="/profile?tab=payments" maxLength={300} value={editor.actionUrl} onChange={event => change({ actionUrl: event.target.value })} /></label>
        <p className="font-semibold">{t("Xem trước", "Preview")}</p>
        <NotificationItem locale={locale} item={{ ...editor, publishedAt: new Date().toISOString(), readAt: null }} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="adm-btn-ghost" disabled={busy} onClick={async () => {
            setBusy(true); setError("");
            try { setEstimate((await preview(editor)).count); }
            catch { setError(t("Không thể kiểm tra người nhận.", "Could not check recipients.")); }
            finally { setBusy(false); }
          }}>{t("Đếm người nhận", "Preview recipients")}</button>
          {estimate !== null && <span role="status">{t(`Dự kiến ${estimate} người`, `Estimated ${estimate} recipients`)}</span>}
        </div>
        <button className="adm-btn-primary" disabled={busy || !editor.title.trim() || !editor.message.trim()}>{t("Lưu bản nháp", "Save draft")}</button>
      </form> : detail && <div className="space-y-3 text-sm">
        <NotificationItem locale={locale} item={{ ...detail, readAt: null, publishedAt: detail.publishedAt ?? detail.createdAt }} />
        <p>{label(states[detail.status])} · {label(audiences[detail.audience])} · {detail.createdBy ?? t("Hệ thống", "System")}</p>
        <p>{t("Đã đọc", "Read")} {detail.readCount}/{detail.recipientCount}{detail.recipientCount > 0 && ` (${(detail.readCount / detail.recipientCount * 100).toFixed(1)}%)`}</p>
        {detail.actionUrl && <p className="break-all">{detail.actionUrl}</p>}
        {detail.revokedAt && <p>{t("Thu hồi", "Revoked")} · {detail.revokedBy} · {formatShortDateTime(detail.revokedAt, locale)} · {detail.revokeReason}</p>}
        {detail.status === "QUEUED" && detail.lastError && <p role="status">{t("Phân phối chưa thành công. Hệ thống sẽ thử lại.", "Delivery failed. The system will retry.")}</p>}
        {canManage && detail.source === "ADMIN" && <div className="flex flex-wrap gap-2">
          {detail.status === "DRAFT" && <><button className="adm-btn-primary" disabled={busy} onClick={() => void confirm(detail, "publish")}>{t("Gửi", "Send")}</button><button className="adm-btn-ghost" disabled={busy} onClick={() => edit(detail)}>{t("Sửa", "Edit")}</button><button className="adm-btn-danger" disabled={busy} onClick={() => void confirm(detail, "delete")}>{t("Xóa bản nháp", "Delete draft")}</button></>}
          {detail.status === "PUBLISHED" && <button className="adm-btn-danger" disabled={busy} onClick={() => void confirm(detail, "revoke")}>{t("Thu hồi", "Revoke")}</button>}
        </div>}
      </div>}
    </SlideOverDrawer>
  </section>;
}
