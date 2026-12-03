"use client";

import Image from "next/image";
import { Send, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useUi } from "../ui-provider";
import "./workspace-chat.css";

const botIdle = "/images/chat/bot-01.webp";
const botActive = "/images/chat/bot-02.webp";

export function WorkspaceChat() {
  const { t } = useUi();
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const greeting = t("Tôi có thể giúp gì cho bạn?", "How can I help you?");
  const thinking = <span className="chat-greeting-dots" aria-hidden="true"><i /><i /><i /></span>;

  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true });
  }, [open]);

  function close() {
    setOpen(false);
    launcher.current?.focus({ preventScroll: true });
  }

  return <div className="workspace-chat" onKeyDown={event => {
    if (open && event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  }}>
    <button ref={launcher} type="button" className="chat-launcher" aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-label={open ? t("Đóng chat KaZhen AI", "Close KaZhen AI chat") : t("Mở chat KaZhen AI", "Open KaZhen AI chat")}
      onClick={() => setOpen(!open)}>
      <Image src={botIdle} alt="" width={72} height={72} unoptimized loading="eager" />
      <Image src={botActive} alt="" width={72} height={72} unoptimized loading="eager" className="chat-launcher-active" />
    </button>
    {!open && <div className="chat-hint" aria-hidden="true">
      {thinking}
      <span className="chat-greeting-text">
        {Array.from(greeting).map((letter, index) => (
          <span key={index} style={{ animationDelay: `calc(var(--chat-thinking-time) + ${index * 32}ms)` }}>{letter}</span>
        ))}
      </span>
    </div>}
    {open && <section id={panelId} className="chat-panel" aria-labelledby={`${panelId}-title`}>
      <header className="chat-panel-header">
        <Image src={botIdle} alt="" width={42} height={42} unoptimized />
        <h2 id={`${panelId}-title`}>KaZhen AI</h2>
        <button ref={closeButton} type="button" className="chat-panel-close" aria-label={t("Đóng khung chat", "Close chat panel")} onClick={close}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="chat-panel-thread"><p>{thinking}<span className="chat-greeting-text">{greeting}</span></p></div>
      <div className="chat-panel-footer">
        <div className="chat-composer">
          <input type="text" placeholder={t("Nhập tin nhắn…", "Type a message…")}
            aria-label={t("Tin nhắn", "Message")} aria-describedby={`${panelId}-status`} />
          <button className="primary" type="button" disabled aria-label={t("Gửi tin nhắn", "Send message")}>
            <Send size={17} aria-hidden="true" />
          </button>
        </div>
        <p id={`${panelId}-status`}>{t("Tính năng gửi tin nhắn chưa mở.", "Message sending is unavailable in this preview.")}</p>
      </div>
    </section>}
  </div>;
}
