import { requestApiData, requestApiResponse } from "../api-response";

export type ChatRole = "student" | "teacher" | "admin";
export type ChatContext = { page: string; lessonId?: string; attemptId?: string; unitId?: string; tabId?: string };
export type ChatInput = { requestId: string; message: string; context: ChatContext; previousId?: string; operation?: "retry" | "regenerate" };
type Reference = { title: string; href?: string };
export type ChatItem = { id: string; input: ChatInput; createdAt: string; retryAfter?: string;
  feedback?: string; creditCharged?: boolean;
  state: "VALIDATING" | "QUEUED" | "THINKING" | "CANCELLING" | "COMPLETED" | "FAILED" | "CANCELLED";
  reply?: { text: string; code?: string; action?: Reference; sources?: Reference[]; generated?: boolean };
};
export type Entitlement = { paid: boolean; remaining: number; trialGranted: boolean; paidCreditFrozen?: boolean; period: string;
  credits: { granted: number; used: number; bonus: number; reserved: number; frozen: number; total: number; remaining: number; available: number; resetsAt: string | null };
  plan: { id: "free" | "student_plus" | "teacher_pro" | "paid"; name: string; expiresAt: string | null };
  upgrade: { name: string; limit: number } | null };
type ChatState = { role: ChatRole; entitlement: Entitlement; retentionDays: number; history: ChatItem[] };
export type ChatUpdate = { request: ChatItem; entitlement?: Entitlement };
export type Token = () => Promise<string | null>;

export const chatPending = (item?: ChatItem) => !!item && ["VALIDATING", "QUEUED", "THINKING", "CANCELLING"].includes(item.state);

export const loadChat = (token: Token, signal?: AbortSignal) => requestApiData<ChatState>(token, "/chat?initialize=1", { signal });
export const submitChat = (token: Token, input: ChatInput) =>
  requestApiData<ChatUpdate>(token, "/chat/requests", { method: "POST", body: JSON.stringify(input) });
export const getChatRequest = (token: Token, id: string, signal?: AbortSignal) =>
  requestApiData<ChatUpdate>(token, `/chat/requests/${id}`, { signal });
export const reportChatReply = (token: Token, id: string, reason: string) =>
  requestApiData<void>(token, `/chat/requests/${id}/feedback`, { method: "PUT", body: JSON.stringify({ reason }) });

export async function watchChat(token: Token, id: string, signal: AbortSignal, receive: (update: ChatUpdate) => void) {
  const response = await requestApiResponse(`/chat/requests/${id}/events`, await token(),
    { signal: AbortSignal.any([signal, AbortSignal.timeout(38_000)]) });
  if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson")) throw new Error("Chat stream unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      buffered += decoder.decode(value, { stream: true });
      if (buffered.length > 32_000) throw new Error("Chat stream data exceeded the limit");
      const events = buffered.split("\n");
      buffered = events.pop()!;
      for (const line of events) {
        const data = JSON.parse(line) as Partial<ChatUpdate>;
        if (data.request?.id !== id) continue;
        receive(data as ChatUpdate);
        if (!chatPending(data.request)) return true;
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
