"use client";

import { useEffect, useState } from "react";
import type { EffectiveSubscriptionSummary, PaidPlanId } from "../../billing-api";
import { adminGetData, type AdminMutateFn, type TokenGetter } from "../admin-api";
import { formatShortDateTime } from "../admin-metrics";
import type { AdminUserDetail } from "../admin-types";
import type { MutationDialogRequest } from "./admin-modals";

interface UserBilling {
  effectiveSubscription: EffectiveSubscriptionSummary;
  promotionRedemptions: { id: string; planId: PaidPlanId; redeemedAt: string }[];
  promotions: {
    id: string; planId: PaidPlanId; grantedBy: string; reason: string; startedAt: string; expiresAt: string;
    status: "active" | "expired" | "revoked" | "converted";
    revokedAt: string | null; revokedBy: string | null; revokeReason: string | null;
  }[];
  hadPromotion: boolean;
}

export function UserPromotions({ user, locale, canManage, getToken, mutate, openMutation, onSuccess }: {
  user: AdminUserDetail; locale: "vi" | "en"; canManage: boolean; getToken: TokenGetter;
  mutate: AdminMutateFn; openMutation: (request: MutationDialogRequest) => void; onSuccess: (message: string) => void;
}) {
  const t = (vi: string, en: string) => locale === "vi" ? vi : en;
  const [billing, setBilling] = useState<UserBilling | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [duration, setDuration] = useState("30");
  const [customDays, setCustomDays] = useState("");
  const [confirmRepeat, setConfirmRepeat] = useState(false);
  const path = `/admin/users/${encodeURIComponent(user.clerkUserId)}`;
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setBilling(null);
    void adminGetData<UserBilling>(getToken, `${path}/billing`, controller.signal).then(data => {
      if (!controller.signal.aborted) setBilling(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [getToken, path, version]);

  const planId = user.role === "teacher" ? "teacher_pro" : "student_plus";
  const planName = (plan: PaidPlanId) => plan === "teacher_pro" ? "Teacher Pro" : "Student Plus";
  const days = Number(duration === "custom" ? customDays : duration);
  const validDays = Number.isInteger(days) && days >= 1 && days <= 365;
  const repeat = billing?.hadPromotion;
  const current = billing?.effectiveSubscription;
  const canGrant = canManage && billing && current?.status !== "active" && user.status === "active";
  const date = (value: string) => formatShortDateTime(value, locale);
  const statusText = { active: t("Đang sử dụng", "Active"), expired: t("Đã hết hạn", "Expired"), revoked: t("Đã thu hồi", "Revoked"), converted: t("Đã chuyển sang gói trả phí", "Converted to paid") };

  function grant() {
    if (!canGrant || !validDays || (repeat && !confirmRepeat)) return;
    const now = Date.now();
    openMutation({
      title: t("Xác nhận cấp ưu đãi", "Confirm promotion"), actionLabel: t("Cấp ưu đãi", "Grant promotion"), stepUpLabel: "L2",
      summaryPairs: [
        { label: t("Tài khoản", "Account"), value: user.displayName || user.clerkUserId },
        { label: t("Gói hiện tại", "Current plan"), value: current?.planName ?? "Free" },
        { label: t("Gói ưu đãi", "Promotion plan"), value: planName(planId) },
        { label: t("Thời hạn", "Duration"), value: t(`${days} ngày`, `${days} days`) },
        { label: t("Bắt đầu dự kiến", "Estimated start"), value: date(new Date(now).toISOString()) },
        { label: t("Hết hạn dự kiến", "Estimated expiry"), value: date(new Date(now + days * 86400000).toISOString()) },
      ],
      onSubmit: async (reason, operationKey) => {
        await mutate(`${path}/promotions`, "POST", { planId, durationDays: days, confirmRepeat, reason, operationKey });
        setConfirmRepeat(false);
        setVersion(value => value + 1);
        onSuccess(t("Đã cấp ưu đãi.", "Promotion granted."));
      },
    });
  }

  function revoke(id: string, plan: PaidPlanId) {
    openMutation({
      title: t("Thu hồi ưu đãi", "Revoke promotion"), actionLabel: t("Thu hồi", "Revoke"), tone: "danger", stepUpLabel: "L2",
      summaryPairs: [{ label: t("Gói ưu đãi", "Promotion plan"), value: planName(plan) }],
      onSubmit: async (reason, operationKey) => {
        await mutate(`${path}/promotions/${encodeURIComponent(id)}/revoke`, "POST", { reason, operationKey });
        setVersion(value => value + 1);
        onSuccess(t("Đã thu hồi ưu đãi.", "Promotion revoked."));
      },
    });
  }

  return <section className="space-y-3 rounded-xl border p-3.5" style={{ borderColor: "var(--adm-line)" }}>
    <h3 className="font-semibold">{t("Gói dịch vụ và ưu đãi", "Plan and promotions")}</h3>
    {failed ? <p role="alert">{t("Không tải được ưu đãi.", "Could not load promotions.")} <button className="adm-btn-ghost" onClick={() => setVersion(value => value + 1)}>{t("Thử lại", "Retry")}</button></p>
      : !billing ? <p role="status">{t("Đang tải…", "Loading…")}</p> : <>
        <p className="text-sm">{t("Gói hiện tại", "Current plan")} · <strong>{current?.planName}</strong>
          {current?.expiresAt && <> · {t("đến", "until")} {date(current.expiresAt)}</>}</p>
        {canManage && current?.paid && <p className="text-sm">{t("Gói trả phí còn hiệu lực. Có thể cấp ưu đãi sau khi gói hết hạn.", "The paid plan is active. A promotion can be granted once it expires.")}</p>}
        {canGrant && <div className="grid gap-2 text-sm">
          <p>{t("Gói phù hợp", "Eligible plan")} · <strong>{planName(planId)}</strong></p>
          <label>{t("Thời hạn", "Duration")}
            <select className="adm-input mt-1" value={duration} onChange={event => setDuration(event.target.value)}>
              {[7, 15, 30, 90].map(n => <option value={n} key={n}>{t(`${n} ngày`, `${n} days`)}</option>)}
              <option value="custom">{t("Tùy chỉnh", "Custom")}</option>
            </select>
          </label>
          {duration === "custom" && <label>{t("Số ngày (1–365)", "Days (1–365)")}
            <input className="adm-input mt-1" type="number" min={1} max={365} step={1} value={customDays} onChange={event => setCustomDays(event.target.value)} />
          </label>}
          {repeat && <label><input type="checkbox" checked={confirmRepeat} onChange={event => setConfirmRepeat(event.target.checked)} /> {t("Xác nhận cấp lại ưu đãi", "Confirm a repeat grant")}</label>}
          <button className="adm-btn-primary w-fit" disabled={!validDays || Boolean(repeat && !confirmRepeat)} onClick={grant}>{t("Cấp ưu đãi", "Grant promotion")}</button>
        </div>}
        <h4 className="text-sm font-semibold">{t("Lịch sử ưu đãi", "Promotion history")}</h4>
        {!billing.promotions.length && !billing.promotionRedemptions.length && <p className="text-sm">{t("Chưa nhận ưu đãi.", "No promotions yet.")}</p>}
        <ul className="space-y-2">
          {billing.promotions.map(entry => <li className="space-y-1 rounded-lg border p-2 text-sm break-words" key={entry.id} style={{ borderColor: "var(--adm-line)" }}>
            <p><strong>{planName(entry.planId)}</strong> · {statusText[entry.status]}</p>
            <p>{date(entry.startedAt)} – {date(entry.expiresAt)}</p>
            <p>{t("Người cấp", "Granted by")} · {entry.grantedBy}</p>
            <p>{entry.reason}</p>
            {entry.revokedAt && <p>{t("Thu hồi", "Revoked")} · {date(entry.revokedAt)} · {entry.revokedBy} · {entry.revokeReason}</p>}
            {canManage && entry.status === "active" && <button className="adm-btn-danger" onClick={() => revoke(entry.id, entry.planId)}>{t("Thu hồi", "Revoke")}</button>}
          </li>)}
          {billing.promotionRedemptions.map(entry => <li className="text-sm" key={entry.id}>{planName(entry.planId)} · {t("Ưu đãi cũ", "Previous offer")} · {date(entry.redeemedAt)}</li>)}
        </ul>
      </>}
  </section>;
}
