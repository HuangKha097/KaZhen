"use client";

import * as Dialog from "@radix-ui/react-dialog";

import { CheckCircle2, Copy, KeyRound, ShieldAlert, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  adminReads,
  triggerBlobDownload,
  type AdminApiError,
  type AdminExportFn,
  type AdminMutateFn,
  type IntentDraftRequest,
  type TokenGetter,
} from "../admin-api";
import { durationMinSec, makeOperationKey } from "../admin-metrics";
import type { AdminActionIntent } from "../admin-types";
import { StatusChip } from "./admin-primitives";

export interface MutationDialogRequest {
  title: string;
  actionLabel: string;
  tone?: "primary" | "danger";
  stepUpLabel?: "L2" | "L3";
  summaryPairs?: { label: string; value: string }[];
  extraContent?: ReactNode;
  onSubmit: (reason: string, operationKey: string) => Promise<void>;
}

/** L2/L3 Mutation Reason Dialog: enforces 10..500 char reason + stable idempotent operationKey. */
export function MutationDialog({
  request,
  onClose,
  locale,
}: {
  request: MutationDialogRequest | null;
  onClose: () => void;
  locale: "vi" | "en";
}) {
  const [reason, setReason] = useState("");
  const [opKey, setOpKey] = useState(() => makeOperationKey("mut"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!request) return;
    setReason("");
    setOpKey(makeOperationKey("mut"));
    setError("");
    setBusy(false);
  }, [request]);



  if (!request) return null;
  const trimmed = reason.trim();
  const validReason = trimmed.length >= 10 && trimmed.length <= 500;

  async function submit() {
    if (!request || !validReason || busy) return;
    setBusy(true);
    setError("");
    try {
      await request.onSubmit(trimmed, opKey);
      onClose();
    } catch (cause) {
      const err = cause as AdminApiError;
      setError(err?.message || (locale === "vi" ? "Thao tác thất bại. Kiểm tra lại và thử lại." : "Action failed. Retry."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={Boolean(request)} onOpenChange={next => { if (!next && !busy) onClose(); }}>
      <Dialog.Overlay className="adm-modal-backdrop">
      <Dialog.Content className="adm-modal-card" aria-describedby={undefined} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onPointerDownOutside={event => event.preventDefault()}>
        <header
          className="flex items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--adm-line)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound size={16} strokeWidth={1.5} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
            <Dialog.Title className="break-words text-[15px] font-semibold">{request.title}</Dialog.Title>
            {request.stepUpLabel && <StatusChip tone="accent" label={request.stepUpLabel} />}
          </div>
          <button type="button" className="adm-btn-ghost" disabled={busy} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {request.summaryPairs && request.summaryPairs.length > 0 && (
            <dl
              className="grid grid-cols-2 gap-2 rounded-xl border p-3 text-[13px]"
              style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}
            >
              {request.summaryPairs.map(pair => (
                <div key={pair.label} className="min-w-0">
                  <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>
                    {pair.label}
                  </dt>
                  <dd className="adm-tnum truncate font-medium">{pair.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {request.extraContent}

          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium" style={{ color: "var(--adm-ink-2)" }}>
                {locale === "vi" ? "Lý do kiểm toán (10–500 ký tự)" : "Audit reason (10–500 chars)"}
              </span>
              <span
                className="adm-tnum"
                style={{ color: validReason ? "var(--adm-up)" : "var(--adm-muted)" }}
              >
                {trimmed.length}/500
              </span>
            </div>
            <textarea
              className="adm-textarea"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={e => {
                setReason(e.target.value);
                setOpKey(makeOperationKey("mut"));
              }}
              placeholder={
                locale === "vi"
                  ? "Mô tả ngắn gọn căn cứ xử lý để ghi vào nhật ký kiểm toán…"
                  : "Short audit basis recorded to the immutable audit log…"
              }
            />
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-2.5 text-[13px]"
              style={{
                borderColor: "color-mix(in srgb, var(--adm-down) 35%, transparent)",
                background: "color-mix(in srgb, var(--adm-down) 8%, transparent)",
                color: "var(--adm-down)",
              }}
            >
              {error}
            </div>
          )}
        </div>

        <footer
          className="flex items-center justify-end gap-2 border-t px-5 py-3.5"
          style={{ borderColor: "var(--adm-line)" }}
        >
          <button type="button" className="adm-btn-ghost" disabled={busy} onClick={onClose}>
            {locale === "vi" ? "Hủy" : "Cancel"}
          </button>
          <button
            type="button"
            className={request.tone === "danger" ? "adm-btn-danger" : "adm-btn-primary"}
            disabled={!validReason || busy}
            onClick={() => void submit()}
          >
            {busy ? (locale === "vi" ? "Đang xác thực…" : "Verifying…") : request.actionLabel}
          </button>
        </footer>
      </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  );
}

/**
 * L3 Action Intent 2-Step Modal:
 * 1) POST /admin/action-intents (L3 step-up) -> canonical payload + payloadHash + 5m TTL.
 * 2) If requiredApprovals === 1 (grant_admin_role 4-eyes): displays intent ID for second admin approval + Refresh button.
 * 3) POST /admin/action-intents/:id/confirm (or /admin/audit-events/exports for .xlsx stream).
 */
export function ActionIntentDialog({
  draft,
  getToken,
  mutate,
  exportExcel,
  onClose,
  onToast,
  locale,
}: {
  draft: IntentDraftRequest | null;
  getToken: TokenGetter;
  mutate: AdminMutateFn;
  exportExcel: AdminExportFn;
  onClose: () => void;
  onToast: (msg: string) => void;
  locale: "vi" | "en";
}) {
  const [reason, setReason] = useState("");
  const [createOpKey, setCreateOpKey] = useState(() => makeOperationKey("intent_c"));
  const [confirmOpKey, setConfirmOpKey] = useState(() => makeOperationKey("intent_x"));
  const [intent, setIntent] = useState<AdminActionIntent | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setReason("");
    setCreateOpKey(makeOperationKey("intent_c"));
    setConfirmOpKey(makeOperationKey("intent_x"));
    setIntent(null);
    setError("");
    setBusy(false);
    setCopied(false);
  }, [draft]);

  useEffect(() => {
    if (!intent) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [intent]);

  if (!draft) return null;
  const trimmed = reason.trim();
  const validReason = trimmed.length >= 10 && trimmed.length <= 500;
  const ttlMs = intent ? Math.max(0, new Date(intent.expiresAt).getTime() - nowMs) : 0;
  const isExpired = Boolean(intent && (intent.status === "expired" || ttlMs === 0));
  const needsSecondApprover = Boolean(intent && intent.requiredApprovals > 0 && intent.status === "pending");

  async function createIntent() {
    if (!draft || !validReason || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await mutate<AdminActionIntent>("/admin/action-intents", "POST", {
        action: draft.action,
        payload: draft.payload,
        reason: trimmed,
        operationKey: createOpKey,
      });
      setIntent(created);
      setNowMs(Date.now());
    } catch (cause) {
      const err = cause as AdminApiError;
      if (err?.code === "APPROVER_UNAVAILABLE") {
        setError(
          locale === "vi"
            ? "Cần tối thiểu 2 quản trị viên có quyền admin.admins.manage để thực hiện luật 4 mắt. Hãy chạy CLI admin:bootstrap --second-approver trước."
            : "Two-person rule requires a second active admin with admin.admins.manage. Run CLI admin:bootstrap --second-approver first.",
        );
      } else {
        setError(err?.message || (locale === "vi" ? "Không tạo được Action Intent." : "Could not create intent."));
      }
    } finally {
      setBusy(false);
    }
  }

  async function refreshIntent() {
    if (!intent || busy) return;
    setBusy(true);
    setError("");
    try {
      const latest = await adminReads.intent(getToken, intent.id);
      setIntent(latest);
      setNowMs(Date.now());
    } catch (cause) {
      setError((cause as AdminApiError)?.message || (locale === "vi" ? "Không tải lại được trạng thái." : "Refresh failed."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmIntent() {
    if (!draft || !intent || !validReason || busy || isExpired) return;
    setBusy(true);
    setError("");
    try {
      if (draft.excelExport) {
        const file = await exportExcel({
          intentId: intent.id,
          payloadHash: intent.payloadHash,
          from: draft.excelExport.from,
          to: draft.excelExport.to,
          ...(draft.excelExport.filters && Object.keys(draft.excelExport.filters).length > 0
            ? { filters: draft.excelExport.filters }
            : {}),
          reason: trimmed,
          operationKey: confirmOpKey,
        });
        triggerBlobDownload(file.blob, file.filename);
        onToast(locale === "vi" ? `Đã tải xuống ${file.filename}` : `Downloaded ${file.filename}`);
        draft.onComplete?.(file);
        onClose();
        return;
      }

      const result = await mutate(`/admin/action-intents/${encodeURIComponent(intent.id)}/confirm`, "POST", {
        payloadHash: intent.payloadHash,
        reason: trimmed,
        operationKey: confirmOpKey,
      });
      onToast(locale === "vi" ? "Đã thực thi Action Intent L3." : "L3 Action Intent executed.");
      draft.onComplete?.(result);
      onClose();
    } catch (cause) {
      const err = cause as AdminApiError;
      setError(err?.message || (locale === "vi" ? "Xác nhận thất bại." : "Confirmation failed."));
    } finally {
      setBusy(false);
    }
  }

  async function cancelIntent() {
    if (!intent || busy) return;
    setBusy(true);
    setError("");
    try {
      await mutate(`/admin/action-intents/${encodeURIComponent(intent.id)}/cancel`, "POST", {
        reason: trimmed.length >= 10 ? trimmed : "Cancelled by admin actor before execution",
        operationKey: makeOperationKey("intent_cancel"),
      });
      onToast(locale === "vi" ? "Đã hủy Action Intent." : "Action Intent cancelled.");
      onClose();
    } catch (cause) {
      setError((cause as AdminApiError)?.message || "Cancel failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={Boolean(draft)} onOpenChange={next => { if (!next && !busy) onClose(); }}>
      <Dialog.Overlay className="adm-modal-backdrop">
      <Dialog.Content className="adm-modal-card" aria-describedby={undefined} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onPointerDownOutside={event => event.preventDefault()}>
        <header
          className="flex items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--adm-line)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert size={16} strokeWidth={1.5} style={{ color: "var(--adm-warn)" }} aria-hidden="true" />
            <Dialog.Title className="break-words text-[15px] font-semibold">{draft.title}</Dialog.Title>
            <StatusChip tone="warn" label="L3 Intent" />
          </div>
          <button type="button" className="adm-btn-ghost" disabled={busy} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <dl
            className="grid grid-cols-2 gap-2.5 rounded-xl border p-3 text-[13px]"
            style={{ borderColor: "var(--adm-line)", background: "var(--adm-soft)" }}
          >
            {draft.summaryPairs.map(pair => (
              <div key={pair.label} className="min-w-0">
                <dt className="text-[11px]" style={{ color: "var(--adm-muted)" }}>
                  {pair.label}
                </dt>
                <dd className="adm-tnum truncate font-medium">{pair.value}</dd>
              </div>
            ))}
          </dl>

          {!intent ? (
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium" style={{ color: "var(--adm-ink-2)" }}>
                  {locale === "vi" ? "Bước 1 · Lý do kiểm toán (10–500 ký tự)" : "Step 1 · Audit reason (10–500 chars)"}
                </span>
                <span className="adm-tnum" style={{ color: validReason ? "var(--adm-up)" : "var(--adm-muted)" }}>
                  {trimmed.length}/500
                </span>
              </div>
              <textarea
                className="adm-textarea"
                rows={3}
                maxLength={500}
                value={reason}
                onChange={e => {
                  setReason(e.target.value);
                  setCreateOpKey(makeOperationKey("intent_c"));
                }}
              />
            </label>
          ) : (
            <div className="space-y-3">
              <div
                className="rounded-xl border p-3.5 space-y-2 text-[12px]"
                style={{ borderColor: "var(--adm-line)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--adm-muted)" }}>Intent ID</span>
                  <div className="flex items-center gap-1.5">
                    <code className="adm-tnum font-mono text-[12px]">{intent.id}</code>
                    <button
                      type="button"
                      className="adm-btn-ghost"
                      style={{ height: 26, padding: "0 8px", fontSize: 11 }}
                      onClick={() => {
                        void navigator.clipboard?.writeText(intent.id);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                    >
                      <Copy size={12} /> {copied ? "OK" : locale === "vi" ? "Chép" : "Copy"}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--adm-muted)" }}>SHA-256</span>
                  <code className="adm-tnum font-mono text-[11px]" data-tip={intent.payloadHash}>
                    {intent.payloadHash.slice(0, 20)}…
                  </code>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--adm-muted)" }}>{locale === "vi" ? "Trạng thái" : "Status"}</span>
                  <StatusChip
                    tone={
                      isExpired
                        ? "down"
                        : intent.status === "approved"
                          ? "ok"
                          : "warn"
                    }
                    label={
                      isExpired
                        ? locale === "vi"
                          ? "Hết hạn"
                          : "Expired"
                        : intent.status === "approved"
                          ? locale === "vi"
                            ? `Sẵn sàng · ${durationMinSec(ttlMs)}`
                            : `Ready · ${durationMinSec(ttlMs)}`
                          : locale === "vi"
                            ? `Chờ duyệt 4 mắt · ${durationMinSec(ttlMs)}`
                            : `Awaiting 2nd admin · ${durationMinSec(ttlMs)}`
                    }
                  />
                </div>
              </div>

              {needsSecondApprover && (
                <div
                  className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-[12px]"
                  style={{
                    borderColor: "color-mix(in srgb, var(--adm-warn) 38%, transparent)",
                    background: "color-mix(in srgb, var(--adm-warn) 10%, transparent)",
                  }}
                >
                  <span>
                    {locale === "vi"
                      ? "Gửi Intent ID cho quản trị viên thứ 2 phê duyệt (L3), sau đó bấm Kiểm tra."
                      : "Share Intent ID with a second admin to approve (L3), then Refresh."}
                  </span>
                  <button
                    type="button"
                    className="adm-btn-ghost shrink-0"
                    disabled={busy}
                    onClick={() => void refreshIntent()}
                  >
                    {locale === "vi" ? "Kiểm tra" : "Refresh"}
                  </button>
                </div>
              )}

              {intent.status === "approved" && !isExpired && (
                <div className="flex items-center gap-2 text-[12px]" style={{ color: "var(--adm-up)" }}>
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>
                    {locale === "vi"
                      ? "Bước 2 · Bấm Xác nhận thực thi để áp dụng thay đổi (dùng 1 lần)."
                      : "Step 2 · Confirm to execute this single-use intent."}
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-2.5 text-[13px]"
              style={{
                borderColor: "color-mix(in srgb, var(--adm-down) 35%, transparent)",
                background: "color-mix(in srgb, var(--adm-down) 8%, transparent)",
                color: "var(--adm-down)",
              }}
            >
              {error}
            </div>
          )}
        </div>

        <footer
          className="flex items-center justify-between gap-2 border-t px-5 py-3.5"
          style={{ borderColor: "var(--adm-line)" }}
        >
          <div>
            {intent && ["pending", "approved"].includes(intent.status) && !isExpired && (
              <button type="button" className="adm-btn-ghost" disabled={busy} onClick={() => void cancelIntent()}>
                {locale === "vi" ? "Hủy Intent" : "Cancel intent"}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="adm-btn-ghost" disabled={busy} onClick={onClose}>
              {locale === "vi" ? "Đóng" : "Close"}
            </button>
            {!intent ? (
              <button
                type="button"
                className="adm-btn-primary"
                disabled={!validReason || busy}
                onClick={() => void createIntent()}
              >
                {busy
                  ? locale === "vi"
                    ? "Đang tạo…"
                    : "Creating…"
                  : locale === "vi"
                    ? "Tạo Intent (L3)"
                    : "Create Intent (L3)"}
              </button>
            ) : (
              <button
                type="button"
                className="adm-btn-primary"
                disabled={busy || isExpired || intent.status !== "approved"}
                onClick={() => void confirmIntent()}
              >
                {busy
                  ? locale === "vi"
                    ? "Đang thực thi…"
                    : "Executing…"
                  : draft.excelExport
                    ? locale === "vi"
                      ? "Xác nhận & Tải .xlsx"
                      : "Confirm & Download .xlsx"
                    : locale === "vi"
                      ? "Xác nhận thực thi"
                      : "Confirm execution"}
              </button>
            )}
          </div>
        </footer>
      </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  );
}
