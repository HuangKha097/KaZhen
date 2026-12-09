"use client";

import { Bell, BookOpen, CircleUserRound, Gift, Settings, WalletCards } from "lucide-react";

const icons = { GENERAL: Bell, LEARNING: BookOpen, ACCOUNT: CircleUserRound, PROMOTION: Gift, SYSTEM: Settings, BILLING: WalletCards };
export type NotificationType = keyof typeof icons;
export type NotificationPriority = "NORMAL" | "IMPORTANT" | "URGENT";
export type NotificationItemData = {
  id: string; title: string; message: string; titleEn?: string; messageEn?: string;
  type: NotificationType; priority: NotificationPriority; publishedAt: string; readAt: string | null; actionUrl?: string | null;
};

export function NotificationItem({ item, locale, onRead, disabled }: {
  item: Omit<NotificationItemData, "id">; locale: "vi" | "en"; onRead?: () => void; disabled?: boolean;
}) {
  const Icon = icons[item.type];
  const unread = !item.readAt;
  const important = item.priority !== "NORMAL";
  const content = <>
    <span className="mt-0.5 shrink-0 text-forest"><Icon size={18} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1 wrap-break-word">
      <span className="block font-bold">{locale === "en" ? item.titleEn || item.title : item.title}</span>
      <span className="mt-1 block whitespace-pre-line text-xs leading-relaxed text-ink-muted">{locale === "en" ? item.messageEn || item.message : item.message}</span>
      <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
        <time dateTime={item.publishedAt}>{new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(item.publishedAt))}</time>
        {important && <span className="font-bold text-forest">{item.priority === "URGENT" ? (locale === "vi" ? "Khẩn" : "Urgent") : (locale === "vi" ? "Quan trọng" : "Important")}</span>}
      </span>
    </span>
    {unread && <span className="header-notification-dot mt-1.5"><span className="sr-only">{locale === "vi" ? "Chưa đọc" : "Unread"}</span></span>}
  </>;
  return onRead
    ? <button type="button" data-unread={unread} disabled={disabled} className="header-notification-item flex w-full gap-2.5 text-left" onClick={onRead}>{content}</button>
    : <div data-unread={unread} className="header-notification-item flex gap-2.5">{content}</div>;
}
