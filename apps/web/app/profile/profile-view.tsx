"use client";

import { UserProfile } from "@clerk/nextjs";
import { Shell } from "../learning-shell";
import { useUi } from "../ui-provider";
import { LoadingState } from "../ui/loading-state";

export function ProfileView() {
  const { t, profile, state, retry } = useUi();
  return <Shell><h1 className="text-2xl font-bold">{t("Hồ sơ của bạn", "Your profile")}</h1>
    <section aria-label={t("Hồ sơ ứng dụng", "Application profile")} className="rounded-2xl bg-white p-6 shadow-card">
      {state === "error" ? <div role="alert"><p>{t("Không thể tải hồ sơ. Kiểm tra kết nối rồi thử lại.", "Unable to load profile. Check your connection and try again.")}</p><button className="primary mt-4" onClick={retry}>{t("Thử lại", "Try again")}</button></div> : state === "loading" ? <LoadingState label={t("Đang tải hồ sơ…", "Loading profile…")} /> : <p>{profile?.displayName || t("Tài khoản của bạn", "Your account")}</p>}
    </section>
    <p className="text-sm text-ink-muted">{t("Quản lý mật khẩu và liên kết Google trong phần bảo mật tài khoản bên dưới.", "Manage your password and linked Google account in the account settings below.")}</p>
    <div className="max-w-full overflow-x-auto"><UserProfile routing="path" path="/profile" /></div>
  </Shell>;
}
