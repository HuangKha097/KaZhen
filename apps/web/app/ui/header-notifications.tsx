"use client";

import { Bell } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useUi } from "../ui-provider";

export function HeaderNotifications() {
  const { t } = useUi();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(true);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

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

  return <div ref={anchor} className="header-notifications" onKeyDown={event => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
  }}>
    <button ref={trigger} type="button" className="header-notification-trigger" aria-expanded={open}
      aria-controls={open ? panelId : undefined} aria-label={unread
        ? t("Thông báo, có tin chưa đọc", "Notifications, unread")
        : t("Thông báo", "Notifications")}
      onClick={() => setOpen(previous => !previous)}>
      <Bell size={20} aria-hidden="true" />
      {unread && <span className="header-notification-badge" aria-hidden="true" />}
    </button>
    {open && <section id={panelId} aria-labelledby={`${panelId}-title`} className="header-notification-panel">
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <div>
          <h2 id={`${panelId}-title`} className="font-extrabold">{t("Thông báo", "Notifications")}</h2>
          <p className="text-xs text-ink-muted">{t("Thông báo trong 7 ngày gần nhất", "Notifications from the past 7 days")}</p>
        </div>
        <button type="button" className="header-notification-read" aria-disabled={!unread}
          onClick={() => { if (unread) setUnread(false); }}>
          {unread ? t("Đọc tất cả", "Mark all as read") : t("Đã đọc tất cả", "All read")}
        </button>
      </div>
      <ul className="mt-3">
        <li className="header-notification-item" data-unread={unread}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">{t("Nhắc ôn bài", "Study reminder")}</p>
            {unread && <span className="header-notification-dot"><span className="sr-only">{t("Chưa đọc", "Unread")}</span></span>}
          </div>
          <p className="mt-1 text-xs text-ink-muted">{t("Dành vài phút để ôn lại từ vựng đã học.", "Take a few minutes to review the words you’ve learned.")}</p>
          <p className="mt-2 text-xs text-ink-muted">{t("Thông báo mẫu", "Sample notification")}</p>
        </li>
      </ul>
      <span className="sr-only" role="status">{!unread && t("Đã đọc tất cả thông báo.", "All notifications marked as read.")}</span>
    </section>}
  </div>;
}
