"use client";

import { useAuth } from "@clerk/nextjs";
import { useState, type FormEvent } from "react";
import { requestApiResponse } from "../api-response";
import { useUi } from "../ui-provider";

export function ProfileContactCard() {
  const { profile, t, retry } = useUi();
  const { getToken } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  if (!profile) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Session required");
      const response = await requestApiResponse("/me", token, {
        method: "PATCH",
        body: JSON.stringify({
          ...(name !== null ? { displayName: name.trim() } : {}),
          ...(phone !== null ? { phoneNumber: phone.trim() || null } : {}),
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(true);
        setMessage(body.error?.code === "INVALID_PHONE_NUMBER"
          ? t("Số điện thoại chưa đúng định dạng.", "Enter a valid phone number.")
          : t("Không thể lưu hồ sơ. Thử lại sau.", "Could not save your profile. Try again."));
        return;
      }
      setName(null);
      setPhone(null);
      setMessage(t("Đã lưu thông tin.", "Profile saved."));
      retry();
    } catch {
      setError(true);
      setMessage(t("Không thể lưu hồ sơ. Thử lại sau.", "Could not save your profile. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="surface space-y-3 p-4 sm:p-5" aria-labelledby="contact-heading">
    <h2 id="contact-heading" className="text-lg font-black">{t("Thông tin cá nhân", "Personal information")}</h2>
    <form onSubmit={save} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm font-bold">
          {t("Họ và tên", "Full name")}
          <input autoComplete="name" value={name ?? profile.displayName} onChange={event => setName(event.target.value)} maxLength={100} disabled={busy}
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2.5 font-normal" />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-bold">
          {t("Số điện thoại (tùy chọn)", "Phone number (optional)")}
          <input type="tel" autoComplete="tel" value={phone ?? profile.phoneNumber ?? ""} onChange={event => setPhone(event.target.value)} maxLength={32} disabled={busy}
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2.5 font-normal" placeholder="+84" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="secondary" disabled={busy || (name === null && phone === null)}>
          {busy ? t("Đang lưu…", "Saving…") : t("Lưu thông tin", "Save information")}
        </button>
        {message && <p role={error ? "alert" : "status"} className={error ? "text-sm text-rose-800" : "text-sm text-emerald-800"}>{message}</p>}
      </div>
    </form>
  </section>;
}
