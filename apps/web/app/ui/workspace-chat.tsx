"use client";
import { ChatMarkdown } from "./chat-markdown";

import { useSession } from "@clerk/nextjs";
import { BarChart3, BookOpen, ChevronRight, Copy, FileText, GraduationCap, Info, Send, Sparkles, Square, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { requestApiData, type ApiError } from "../api-response";
import { useUi } from "../ui-provider";
import { chatPending, getChatRequest, loadChat, reportChatReply, submitChat, watchChat, type ChatContext, type ChatInput, type ChatItem, type ChatRole, type ChatUpdate, type Token } from "./chat-api";
import "./workspace-chat.css";

const botIdle = "/images/chat/bot-01.webp";
const botActive = "/images/chat/bot-02.webp";
const maxLength = 2_000;
const feedbackReasons = [
  ["misunderstood", "Hiểu sai câu hỏi", "Misunderstood the question"],
  ["incorrect", "Trả lời sai", "Incorrect answer"],
  ["lost_context", "Mất ngữ cảnh", "Lost context"],
  ["unhelpful", "Chưa hữu ích", "Not helpful"],
  ["wrong_guidance", "Hướng dẫn sai tính năng", "Incorrect product guidance"],
  ["answer_disclosure", "Tiết lộ đáp án", "Disclosed an answer"],
] as const;
const requestOrder: Record<ChatItem["state"], number> = {
  VALIDATING: 0, QUEUED: 1, THINKING: 2, CANCELLING: 3, COMPLETED: 4, FAILED: 4, CANCELLED: 4,
};
const suggestions = {
  student: [
    ["Giải thích ngữ pháp", "Explain grammar", BookOpen],
    ["Giải thích bài tập", "Explain the exercise", FileText],
    ["Tìm bài học phù hợp", "Find a lesson", GraduationCap],
    ["Xem tiến độ học tập", "Show learning progress", BarChart3],
  ],
  teacher: [
    ["Hướng dẫn tạo bài học", "Create a lesson", BookOpen],
    ["Hướng dẫn soạn bài bằng AI từ PDF", "Create a lesson from a PDF", Sparkles],
    ["Hướng dẫn quản lý bài tập", "Manage exercises", FileText],
    ["Hướng dẫn chấm điểm", "Grade student work", BarChart3],
  ],
  admin: [["Hướng dẫn xét duyệt hồ sơ", "Review teacher applications", FileText]],
} as const;

export function WorkspaceChat() {
  const { isLoaded, session } = useSession();
  const getToken = useCallback(async () => session?.getToken() ?? null, [session]);
  return <ChatPanel key={session?.id ?? "guest"} getToken={getToken} authenticated={!!session} authReady={isLoaded} />;
}

function ChatPanel({ getToken, authenticated, authReady }: { getToken: Token; authenticated: boolean; authReady: boolean }) {
  const { t, profile, entitlement, updateTutorCredits } = useUi();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [items, setItems] = useState<ChatItem[]>([]);
  const [role, setRole] = useState<ChatRole | null>(null);
  const [retention, setRetention] = useState<number>();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [clock, setClock] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const usage = authenticated && !sessionExpired ? entitlement : null;
  const [copied, setCopied] = useState("");
  const [uncertain, setUncertain] = useState<ChatInput>();
  const pending = items.findLast(chatPending);
  const owner = useRef(true);
  const openState = useRef(false);
  const running = useRef<string | null>(null);
  const tabId = useRef<string>(null);
  const received = useRef(new Map<string, ChatItem["state"]>());
  const lock = useRef(false);
  const composing = useRef(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const greeting = t("Tôi có thể giúp gì cho bạn?", "How can I help you?");
  const blocked = loading || submitting || !!pending || clock < cooldown;
  const pendingId = pending?.id;
  const latest = items.at(-1);
  const retryAt = latest?.retryAfter ? Date.parse(latest.retryAfter) : 0;
  const lessonRoute = /^\/lessons\/([0-9a-f]{24})$/i.exec(pathname);
  const validId = (value: string | null) => value && /^[0-9a-f]{24}$/i.test(value) ? value : undefined;
  const attemptId = pathname === "/practice" ? validId(params.get("attemptId")) : undefined;
  const context: ChatContext = lessonRoute ? { page: "lesson", lessonId: lessonRoute[1] }
    : pathname === "/practice" ? { page: "practice", lessonId: validId(params.get("lessonId")), attemptId }
    : pathname.startsWith("/classes") && (params.get("tab") === "challenge" || params.has("activityId")) ? { page: "assessment" }
    : { page: pathname.startsWith("/classes") ? "classes" : pathname.startsWith("/profile") ? "profile"
      : pathname.startsWith("/teacher") ? "teacher" : pathname.startsWith("/admin") ? "admin"
        : pathname === "/upgrade-plans" ? "plans" : "home" };

  const expireSession = useCallback(() => {
    running.current = null;
    received.current.clear();
    setItems([]);
    setDraft("");
    setRole(null);
    setUncertain(undefined);
    setNotice(t("Phiên đã hết hạn. Hãy đăng nhập lại để tiếp tục.", "Your session expired. Sign in again to continue."));
    setSessionExpired(true);
  }, [t]);

  useEffect(() => {
    owner.current = true;
    return () => { owner.current = false; };
  }, []);

  useEffect(() => {
    if (!open || !authenticated || sessionExpired) return;
    const controller = new AbortController();
    setLoading(true);
    setNotice("");
    void loadChat(getToken, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then(data => {
      if (controller.signal.aborted) return;
      running.current = data.history.findLast(chatPending)?.id ?? null;
      received.current = new Map(data.history.map(item => [item.id, item.state]));
      setItems(data.history);
      setRole(data.role);
      updateTutorCredits(data.entitlement);
      setRetention(data.retentionDays);
    }).catch((error: ApiError) => {
      if (!controller.signal.aborted) {
        if (error.statusCode === 401) return expireSession();
        setItems([]);
        setRole(null);
        setNotice(t("Chưa tải được cuộc trò chuyện.", "Could not load the conversation."));
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [authenticated, expireSession, getToken, open, refresh, profile?.role, profile?.canReviewTeachers, sessionExpired, t, updateTutorCredits]);

  function receive({ request, entitlement }: ChatUpdate) {
    const previous = received.current.get(request.id);
    if (previous && (requestOrder[previous] === 4 || requestOrder[request.state] < requestOrder[previous])) return;
    received.current.set(request.id, request.state);
    if (running.current === request.id || running.current === null) running.current = chatPending(request) ? request.id : null;
    setItems(current => current.some(item => item.id === request.id)
      ? current.map(item => item.id === request.id ? request : item) : [...current, request]);
    if (entitlement) updateTutorCredits(entitlement);
  }

  useEffect(() => {
    if (!open || !pendingId || !authenticated || loading) return;
    const controller = new AbortController();
    void (async () => {
      for (let attempt = 0; attempt < 7 && !controller.signal.aborted; attempt++) {
        try {
          if (await watchChat(getToken, pendingId, controller.signal, update => {
            if (!controller.signal.aborted) receive(update);
          })) return;
        } catch {
          if (controller.signal.aborted) return;
        }
        if (controller.signal.aborted) return;
        try {
          const update = await getChatRequest(getToken, pendingId,
            AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]));
          if (controller.signal.aborted) return;
          receive(update);
          if (!chatPending(update.request)) return;
        } catch (error) {
          if (controller.signal.aborted) return;
          if ((error as ApiError).statusCode === 401) return expireSession();
          if ([403, 404].includes((error as ApiError).statusCode)) {
            running.current = null;
            setItems(current => current.filter(item => item.id !== pendingId));
            setNotice(t("Yêu cầu này không còn truy cập được.", "This request is no longer available."));
            return;
          }
          setNotice(t("Kết nối bị gián đoạn. Đang kiểm tra lại yêu cầu…", "Connection interrupted. Checking the request…"));
        }
        await new Promise(resolve => setTimeout(resolve, 1_200));
      }
      if (!controller.signal.aborted) setNotice(t("Chưa kết nối lại được. Bấm Tải lại để kiểm tra.", "Could not reconnect. Refresh to check the request."));
    })();
    return () => controller.abort();
  }, [open, pendingId, authenticated, loading, expireSession, getToken, t]);

  useEffect(() => {
    setClock(Date.now());
    if (Math.max(cooldown, retryAt) <= Date.now()) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now >= Math.max(cooldown, retryAt)) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [cooldown, retryAt]);

  useEffect(() => { if (open) closeButton.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => { if (open && thread.current) thread.current.scrollTop = thread.current.scrollHeight; }, [items, open, loading]);

  function close() {
    openState.current = false;
    setOpen(false);
    launcher.current?.focus({ preventScroll: true });
  }

  function openChat() {
    openState.current = true;
    setItems([]);
    setRole(null);
    setLoading(authenticated && !sessionExpired);
    setRefresh(value => value + 1);
    setOpen(true);
  }

  async function send(message: string, options?: { old: ChatItem; operation: "retry" | "regenerate" } | { recover: ChatInput }) {
    const value = message.trim();
    if (!authenticated || lock.current || running.current || blocked || !role || !value || value.length > maxLength) return;
    lock.current = true;
    setSubmitting(true);
    setNotice("");
    setUncertain(undefined);
    // Read the frame at send time so skipping, resuming or changing a question cannot leave stale IDs.
    const frame = context.page === "practice" && document.querySelector<HTMLElement>("[data-tutor-attempt]");
    if (!tabId.current) {
      tabId.current = crypto.randomUUID();
      try {
        const key = "kazhen.chat.tab";
        const stored = sessionStorage.getItem(key);
        if (stored && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(stored)) tabId.current = stored;
        else sessionStorage.setItem(key, tabId.current);
      } catch { /* The request still has a tab ID when browser storage is unavailable. */ }
    }
    const activeContext = { ...context, tabId: tabId.current,
      ...(frame ? { attemptId: frame.dataset.tutorAttempt, unitId: frame.dataset.tutorUnit } : {}) };
    const payload = options && "recover" in options ? options.recover : { requestId: crypto.randomUUID(), message: value,
      context: options?.old.input.context ?? activeContext, ...(options ? { previousId: options.old.id, operation: options.operation } : {}) };
    const fromComposer = !options && value === draft.trim();
    if (fromComposer) setDraft("");
    try {
      let update;
      if (options && "recover" in options) {
        try { update = await getChatRequest(getToken, payload.requestId); }
        catch (error) { if ((error as ApiError).statusCode !== 404) throw error; }
      }
      update ??= await submitChat(getToken, payload);
      if (owner.current) receive(update);
    } catch (error) {
      if (!owner.current) return;
      const apiError = error as ApiError;
      if (apiError.statusCode === 401) return expireSession();
      if (apiError.statusCode === 429) setCooldown(Date.now() + (apiError.retryAfterSeconds ?? 2) * 1_000);
      if (!apiError.statusCode || apiError.statusCode >= 500) {
        setUncertain(payload);
        setNotice(t("Chưa xác nhận được tin nhắn. Bấm Khôi phục để kiểm tra trước khi gửi lại.", "Message not confirmed. Recover it before submitting again."));
      } else {
        if (fromComposer) setDraft(current => current || message);
        setNotice(apiError.message || t("Chưa gửi được tin nhắn.", "Could not send the message."));
        if (apiError.code === "CHAT_ACTIVE_REQUEST") setRefresh(value => value + 1);
      }
    } finally {
      lock.current = false;
      if (owner.current) setSubmitting(false);
    }
  }

  async function stop() {
    if (!pending || pending.state === "CANCELLING" || lock.current) return;
    lock.current = true;
    try {
      await requestApiData(getToken, `/chat/requests/${pending.id}`, { method: "DELETE" });
      if (owner.current) receive(await getChatRequest(getToken, pending.id));
    } catch (error) {
      if (owner.current) {
        if ((error as ApiError).statusCode === 401) return expireSession();
        setNotice(t("Chưa xác nhận được yêu cầu dừng.", "Could not confirm the stop request."));
      }
    } finally { lock.current = false; }
  }

  async function clearHistory() {
    if (blocked || lock.current || !window.confirm(t("Xóa toàn bộ lịch sử trò chuyện?", "Delete your chat history?"))) return;
    lock.current = true;
    setSubmitting(true);
    try {
      await requestApiData(getToken, "/chat", { method: "DELETE" });
      if (owner.current) { received.current.clear(); setItems([]); setNotice(""); setUncertain(undefined); }
    } catch (error) {
      if (owner.current) {
        if ((error as ApiError).statusCode === 401) return expireSession();
        setNotice(t("Chưa xóa được lịch sử.", "Could not delete chat history."));
      }
    } finally { lock.current = false; if (owner.current) setSubmitting(false); }
  }

  const statusText = pending?.state === "QUEUED" ? t("KaZhen đang chờ đến lượt…", "Waiting in the queue…")
    : pending?.state === "THINKING" ? t("KaZhen đang tìm câu trả lời…", "KaZhen is thinking…")
    : pending?.state === "CANCELLING" ? t("Đang dừng yêu cầu…", "Stopping the request…")
    : submitting || pending ? t("Đang kiểm tra tin nhắn…", "Checking the message…") : "";
  const visibleRole = role ?? profile?.role ?? "student";
  const remaining = usage?.credits?.available ?? usage?.remaining;
  const useText = remaining === undefined ? t("AI Tutor", "AI Tutor")
    : usage?.paidCreditFrozen ? t(`Credit trả phí tạm khóa · ${remaining} lượt độc lập`, `Paid credits held · ${remaining} independent turns`)
    : usage?.paid ? t(`AI Tutor · còn ${remaining} lượt`, `AI Tutor · ${remaining} left`)
      : !usage?.trialGranted && !remaining ? t("AI Tutor · xác minh email", "AI Tutor · verify email")
        : t(`AI Tutor: còn ${remaining} lượt trải nghiệm`, `AI Tutor: ${remaining} trial turns left`);

  return <div className="workspace-chat" onKeyDown={event => {
    if (open && event.key === "Escape" && !composing.current) { event.stopPropagation(); close(); }
  }}>
    <button ref={launcher} type="button" className="chat-launcher" aria-expanded={open}
      aria-controls={open ? panelId : undefined} aria-label={open ? t("Thu nhỏ chat KaZhen AI", "Minimize KaZhen AI chat") : t("Mở chat KaZhen AI", "Open KaZhen AI chat")}
      onClick={() => openState.current ? close() : openChat()}>
      <Image src={botIdle} alt="" width={72} height={72} unoptimized loading="eager" />
      <Image src={botActive} alt="" width={72} height={72} unoptimized loading="eager" className="chat-launcher-active" />
    </button>
    {!open && <div className="chat-hint" aria-hidden="true">
      <span className="chat-greeting-dots"><i /><i /><i /></span>
      <span className="chat-greeting-text">{Array.from(greeting).map((letter, index) =>
        <span key={index} style={{ animationDelay: `calc(var(--chat-thinking-time) + ${index * 32}ms)` }}>{letter}</span>)}</span>
    </div>}
    {open && <section id={panelId} className="chat-panel" aria-labelledby={`${panelId}-title`}>
      <header className="chat-panel-header">
        <Image src={botIdle} alt="" width={58} height={58} unoptimized />
        <div className="chat-brand">
          <h2 id={`${panelId}-title`}>KaZhen AI</h2>
          <p>{t("Trợ lý học tiếng Trung của bạn", "Your Chinese learning assistant")}</p>
        </div>
        {authenticated && <span className="chat-quota" title={useText}><Sparkles size={16} />{useText}</span>}
        <button ref={closeButton} type="button" className="chat-icon-button" aria-label={t("Đóng khung chat", "Close chat panel")} onClick={close}><X size={22} /></button>
      </header>
      {retention && <p className="chat-retention"><Info size={17} /> <span>{t("Tin nhắn sẽ được xóa sau", "Messages are deleted after")} <strong>{retention} {t("ngày", "days")}</strong>.</span></p>}
      {authenticated && ["lesson", "practice", "assessment"].includes(context.page) && <p className="chat-context">
        {context.page === "lesson" ? t("Ngữ cảnh: bài học đang mở", "Context: current lesson")
          : context.page === "assessment" ? t("Chế độ làm bài · Chỉ hỗ trợ sử dụng KaZhen", "Assessment mode · App support only")
            : t("Ngữ cảnh: bài luyện tập", "Context: practice")}
      </p>}
      <div className="chat-panel-thread" ref={thread} aria-label={t("Tin nhắn", "Messages")}>
        {!items.length && <>
          <div className="chat-day">{t("Hôm nay", "Today")}</div>
          <div className="chat-intro">
            <Image src={botIdle} alt="" width={40} height={40} unoptimized />
            <div className="chat-bubble"><strong>{t("Chào bạn! 👋", "Hi there! 👋")}</strong><p>{t("Mình là KaZhen, trợ lý AI đồng hành cùng bạn học tiếng Trung và sử dụng KaZhen.\nBạn cần mình hỗ trợ gì hôm nay?", "I’m KaZhen, your AI companion for learning Chinese and getting around KaZhen.\nHow can I help today?")}</p></div>
          </div>
          {authenticated && role && <div className="chat-suggestions">
            <p>{t("Bạn có thể thử hỏi", "You can ask")}</p>
            {suggestions[visibleRole].map(([vi, en, Icon]) => <button key={vi} type="button" disabled={blocked} onClick={() => void send(t(vi, en))}>
              <Icon size={21} /><span>{t(vi, en)}</span><ChevronRight size={16} />
            </button>)}
          </div>}
          {authReady && (!authenticated || sessionExpired) && <Link className="chat-link" href="/sign-in">{t("Đăng nhập để nhắn tin", "Sign in to chat")}</Link>}
          {loading && <p role="status" className="chat-status">{t("Đang tải cuộc trò chuyện…", "Loading the conversation…")}</p>}
        </>}
        {items.map(item => <article className="chat-exchange" key={item.id}>
          <div className="chat-bubble chat-user-message">{item.input.message}</div>
          {item.reply && <div className="chat-bubble chat-bot-message">
            <ChatMarkdown text={item.reply.text} />
            {item.reply.action?.href && <Link className="chat-link" href={item.reply.action.href} onClick={close}>{item.reply.action.title}<ChevronRight size={15} /></Link>}
            {item.reply.code === "PLAN_REQUIRED" && usage?.upgrade && <p className="chat-upgrade"><strong>{usage.upgrade.name}</strong> · {t(`${usage.upgrade.limit} lượt AI Tutor mỗi tháng`, `${usage.upgrade.limit} AI Tutor turns per month`)}</p>}
            {!!item.reply.sources?.length && <ul className="chat-sources">{item.reply.sources.map(source => <li key={source.title}>{source.href
              ? <Link href={source.href} onClick={source.href.startsWith("/") ? close : undefined}>{source.title}</Link> : source.title}</li>)}</ul>}
            {item.creditCharged && <p className="chat-status">{t("Đã dùng 1 lượt AI Tutor", "Used 1 AI Tutor turn")}</p>}
            {item.state === "COMPLETED" && <button className="chat-small-action" type="button" onClick={() => {
              void navigator.clipboard.writeText(item.reply!.text)
                .then(() => setCopied(item.id)).catch(() => setNotice(t("Chưa sao chép được.", "Could not copy the answer.")));
            }}><Copy size={15} />{copied === item.id ? t("Đã sao chép", "Copied") : t("Sao chép", "Copy")}</button>}
            {item.state === "COMPLETED" && authenticated && !sessionExpired && <select className="chat-small-action"
              value={item.feedback ?? ""} aria-label={t("Gửi phản hồi về câu trả lời", "Report this answer")}
              onChange={event => {
                const reason = event.currentTarget.value;
                void reportChatReply(getToken, item.id, reason).then(() => {
                  if (owner.current) setItems(rows => rows.map(row => row.id === item.id ? { ...row, feedback: reason } : row));
                }).catch(() => setNotice(t("Chưa gửi được phản hồi.", "Could not send feedback.")));
              }}>
              <option value="" disabled>{t("Gửi phản hồi", "Report answer")}</option>
              {feedbackReasons.map(([reason, vi, en]) => <option key={reason} value={reason}>{t(vi, en)}</option>)}
            </select>}
            {item === latest && item.reply.generated && <button className="chat-small-action" type="button" disabled={blocked} onClick={() => void send(item.input.message, { old: item, operation: "regenerate" })}>{t("Tạo lại", "Regenerate")}</button>}
            {item === latest && item.state === "FAILED" && item.retryAfter && <button className="chat-small-action" type="button" disabled={blocked || clock < retryAt}
              onClick={() => void send(item.input.message, { old: item, operation: "retry" })}>
              {t("Thử lại", "Retry")}{clock < retryAt ? ` (${Math.ceil((retryAt - clock) / 1_000)}s)` : ""}
            </button>}
          </div>}
          {item.state === "CANCELLED" && <p className="chat-status">{t("Đã dừng yêu cầu.", "Request stopped.")}</p>}
        </article>)}
        {statusText && <p role="status" className="chat-status">{statusText}</p>}
      </div>
      <footer className="chat-panel-footer">
        {role && (context.page === "practice" || context.page === "lesson") && <button className="chat-small-action" type="button" disabled={blocked}
          onClick={() => void send(context.page === "practice" ? t("Gợi ý câu này", "Give me a hint for this question") : t("Tóm tắt bài này", "Summarize this lesson"))}>
          {context.page === "practice" ? t("Gợi ý câu này", "Get a hint for this question") : t("Tóm tắt bài này", "Summarize this lesson")}
        </button>}
        {notice && <p className="chat-notice" role="status">{notice}{" "}{!sessionExpired && (uncertain
          ? <button type="button" disabled={blocked} onClick={() => void send(uncertain.message, { recover: uncertain })}>{t("Khôi phục", "Recover")}</button>
          : <button type="button" disabled={submitting} onClick={() => setRefresh(value => value + 1)}>{t("Tải lại", "Refresh")}</button>)}</p>}
        {usage && !usage.paidCreditFrozen && !usage.paid && usage.trialGranted && remaining === 2 && usage.upgrade && <Link className="chat-small-action" href="/upgrade-plans">{t(`Xem ${usage.upgrade.name} và hạn mức theo tháng`, `Explore ${usage.upgrade.name} and its monthly allowance`)}</Link>}
        {usage && !usage.paidCreditFrozen && !usage.paid && usage.trialGranted && remaining === 1 && <p className="chat-status">{t("Bạn còn lượt trải nghiệm cuối cùng.", "You have one trial turn remaining.")}</p>}
        {usage?.paidCreditFrozen && <p className="chat-status" role="status">{t("Credit trả phí liên quan đến yêu cầu hoàn tiền đang được tạm khóa trong thời gian xét duyệt.", "Paid credits related to your refund request are held during review.")}</p>}
        {authenticated && !sessionExpired && <form className="chat-composer" onSubmit={event => { event.preventDefault(); if (!composing.current) void send(draft); }}>
          <textarea rows={1} maxLength={maxLength} value={draft} aria-label={t("Tin nhắn", "Message")}
            placeholder={t("Nhập tin nhắn…", "Type a message…")} onChange={event => setDraft(event.target.value)}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || composing.current || event.keyCode === 229) return;
              event.preventDefault();
              if (!event.repeat) void send(draft);
            }} />
          {pending && pending.state !== "CANCELLING" ? <button className="chat-send" type="button" onClick={() => void stop()} aria-label={t("Dừng yêu cầu", "Stop request")}><Square size={16} /></button>
            : <button className="chat-send" type="submit" disabled={blocked || !draft.trim() || !role}
              aria-label={t("Gửi tin nhắn", "Send message")}><Send size={21} /></button>}
        </form>}
        {items.length > 0 && <button type="button" className="chat-small-action chat-clear" disabled={blocked} onClick={() => void clearHistory()}>{t("Xóa lịch sử", "Clear history")}</button>}
      </footer>
    </section>}
  </div>;
}
