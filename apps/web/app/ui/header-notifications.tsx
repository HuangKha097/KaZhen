"use client";

import { useAuth } from "@clerk/nextjs";
import { Bell } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { requestApiResponse } from "../api-response";
import { useUi } from "../ui-provider";
import { NotificationItem, type NotificationItemData } from "./notification-item";

export function HeaderNotifications() {
  const { t, locale } = useUi();
  const { getToken } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<NotificationItemData[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [mutating, setMutating] = useState(false);
  const locked = useRef(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    const token = await getToken();
    if (!token) throw new Error("Session required");
    const response = await requestApiResponse(path, token, { ...options, cache: "no-store" });
    if (!response.ok) throw new Error("Notification request failed");
    return response.json();
  }, [getToken]);

  const refresh = () => { setPage(1); setAttempt(value => value + 1); };
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    void request("/notifications/unread-count", { signal }).then(result => {
      if (!controller.signal.aborted && !locked.current) setUnread(result.data.count);
    }).catch(() => { /* Open the dropdown to retry and show the list error. */ });
    return () => controller.abort();
  }, [request, pathname, open, attempt]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    setLoading(true);
    setError(false);
    if (page === 1) setItems([]);
    void request(`/notifications?filter=${filter}&page=${page}&limit=10`, { signal }).then(result => {
      if (controller.signal.aborted) return;
      setItems(previous => page === 1 ? result.data : [...previous, ...result.data]);
      setMore(page < result.meta.totalPages);
    }).catch(() => { if (!controller.signal.aborted) setError(true); }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [request, open, page, filter, attempt, pathname]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [open]);

  async function read(item?: NotificationItemData) {
    if (locked.current) return;
    locked.current = true;
    setMutating(true);
    setError(false);
    try {
      if (!item || !item.readAt) {
        const result = await request(item ? `/notifications/${encodeURIComponent(item.id)}/read` : "/notifications/read-all", {
          method: "PATCH", body: "{}", signal: AbortSignal.timeout(10000),
        });
        setUnread(result.data.count);
        refresh();
      }
      if (item?.actionUrl?.startsWith("/") && !item.actionUrl.startsWith("//")) {
        setOpen(false);
        router.push(item.actionUrl);
      }
    } catch {
      setError(true);
    } finally {
      locked.current = false;
      setMutating(false);
    }
  }

  return <div ref={anchor} className="header-notifications" onKeyDown={event => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
  }}>
    <button ref={trigger} type="button" className="header-notification-trigger" aria-expanded={open} aria-controls={open ? panelId : undefined}
      aria-label={unread ? t(`Thông báo, ${unread} tin chưa đọc`, `Notifications, ${unread} unread`) : t("Thông báo", "Notifications")}
      onClick={() => { if (!open) setPage(1); setOpen(!open); }}>
      <Bell size={20} aria-hidden="true" />
      {unread > 0 && <span className="header-notification-badge" aria-hidden="true" />}
    </button>
    {open && <section id={panelId} aria-labelledby={`${panelId}-title`} className="header-notification-panel">
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <div>
          <h2 id={`${panelId}-title`} className="font-extrabold">{t("Thông báo", "Notifications")}</h2>
          <p className="text-xs text-ink-muted">{t("Thông báo trong 7 ngày gần nhất", "Notifications from the past 7 days")}</p>
        </div>
        <button type="button" className="header-notification-read" aria-disabled={!unread || mutating}
          onClick={() => { if (unread) void read(); }}>{t("Đọc tất cả", "Mark all as read")}</button>
      </div>
      <div className="flex gap-2" role="group" aria-label={t("Lọc thông báo", "Filter notifications")}>
        {(["all", "unread"] as const).map(value => <button key={value} type="button" aria-pressed={filter === value}
          className="rounded-lg px-2.5 py-2 text-xs font-bold aria-pressed:bg-peach" onClick={() => { setPage(1); setFilter(value); }}>
          {value === "all" ? t("Tất cả", "All") : t("Chưa đọc", "Unread")}
        </button>)}
      </div>
      {error && <p role="alert" className="py-2 text-xs text-rose-800">{t("Không thể cập nhật thông báo.", "Could not update notifications.")} <button className="underline" onClick={refresh}>{t("Thử lại", "Retry")}</button></p>}
      {loading && !items.length && <p role="status" className="py-3 text-sm">{t("Đang tải…", "Loading…")}</p>}
      {!loading && !items.length && !error && <p className="py-3 text-sm text-ink-muted">{filter === "unread" ? t("Không có thông báo chưa đọc.", "No unread notifications.") : t("Bạn chưa có thông báo.", "No notifications yet.")}</p>}
      <ul className="mt-2 space-y-1.5">
        {items.map(item => <li key={item.id}><NotificationItem item={item} locale={locale} disabled={mutating} onRead={() => void read(item)} /></li>)}
      </ul>
      {more && !error && <button type="button" className="secondary mt-2 w-full text-xs" disabled={loading} onClick={() => setPage(value => value + 1)}>
        {loading ? t("Đang tải…", "Loading…") : t("Xem thêm", "Load more")}
      </button>}
    </section>}
  </div>;
}
