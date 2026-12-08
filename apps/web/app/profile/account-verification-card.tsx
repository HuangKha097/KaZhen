"use client";

import { useAuth, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  bindVerifiedPhone,
  checkPhoneOtpRateLimit,
  fetchBillingSummary,
  reportPhoneOtpFailure,
  updateValidatedFullName,
  type BillingApiError,
  type BillingSummary,
} from "../billing-api";
import { useUi } from "../ui-provider";
import { AppIcon } from "../ui/app-icon";

export function AccountVerificationCard() {
  const { t, retry: refreshProfile } = useUi();
  const { getToken, userId } = useAuth();
  const { user } = useUser();

  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Full name form state
  const [fullNameInput, setFullNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState("");
  const [nameSuccess, setNameSuccess] = useState("");

  // Phone OTP verification state
  const [phoneInput, setPhoneInput] = useState("");
  const [normalizedPhone, setNormalizedPhone] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [phoneError, setPhoneError] = useState("");
  const [phoneSuccess, setPhoneSuccess] = useState("");

  const activePhoneResourceRef = useRef<any>(null);
  const submitLockRef = useRef(false);

  const loadSummary = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setLoadError("");
    try {
      const token = await getToken();
      if (!token) return;
      const data = await fetchBillingSummary(token);
      setSummary(data);
      setFullNameInput(prev => prev || data.verification.fullName || "");
    } catch {
      setLoadError(t("Không thể tải trạng thái xác minh tài khoản.", "Could not load account verification status."));
    } finally {
      setLoading(false);
    }
  }, [getToken, t, userId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleSaveFullName(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || savingName) return;
    setNameError("");
    setNameSuccess("");
    const trimmed = fullNameInput.trim();
    if (!trimmed) {
      setNameError(t("Vui lòng cập nhật họ và tên hợp lệ trong hồ sơ.", "Please enter a valid full name."));
      return;
    }

    submitLockRef.current = true;
    setSavingName(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const updated = await updateValidatedFullName(token, trimmed);
      setFullNameInput(updated.fullName);
      setNameSuccess(t("Đã lưu họ và tên hợp lệ.", "Valid full name saved."));
      await loadSummary();
      refreshProfile();
    } catch (err: any) {
      const apiErr = err as BillingApiError;
      setNameError(
        apiErr?.message ||
          t("Vui lòng cập nhật họ và tên hợp lệ trong hồ sơ.", "Please enter a valid full name."),
      );
    } finally {
      setSavingName(false);
      submitLockRef.current = false;
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || sendingOtp || cooldown > 0) return;
    setPhoneError("");
    setPhoneSuccess("");

    if (!phoneInput.trim()) {
      setPhoneError(t("Vui lòng nhập số điện thoại của bạn.", "Please enter your phone number."));
      return;
    }
    if (!user) {
      setPhoneError(t("Phiên đăng nhập chưa sẵn sàng. Vui lòng thử lại.", "Session is not ready. Please try again."));
      return;
    }

    submitLockRef.current = true;
    setSendingOtp(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");

      // 1. Server-side E.164 validation & rate limiting (cooldown / 24h cap / lockout)
      const check = await checkPhoneOtpRateLimit(token, phoneInput.trim());
      const e164 = check.normalizedPhoneE164;
      setNormalizedPhone(e164);

      // 2. Check if Clerk already has this phone number verified for the current user
      await user.reload();
      const existingClerkPhone = user.phoneNumbers?.find(
        item => item.phoneNumber === e164,
      );
      if (existingClerkPhone?.verification?.status === "verified") {
        const bound = await bindVerifiedPhone(token, e164);
        setPhoneSuccess(bound.message || t("Xác minh số điện thoại thành công!", "Phone verification succeeded!"));
        setOtpSent(false);
        setOtpInput("");
        await loadSummary();
        return;
      }

      // 3. Create or reuse unverified Clerk phone number & dispatch real SMS OTP via Clerk
      const phoneResource = existingClerkPhone ?? (await user.createPhoneNumber({ phoneNumber: e164 }));
      activePhoneResourceRef.current = phoneResource;
      await phoneResource.prepareVerification();
      setOtpSent(true);
      setCooldown(check.cooldownSeconds || 60);
    } catch (err: any) {
      const clerkCode = err?.errors?.[0]?.code;
      const clerkMsg = err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message;
      if (err?.code === "OTP_COOLDOWN" || err?.code === "OTP_RATE_LIMITED") {
        setPhoneError(t("Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.", "Too many verification codes requested. Please try again later."));
        if (typeof err?.retryAfterSeconds === "number" && err.retryAfterSeconds > 0) {
          setCooldown(Math.min(err.retryAfterSeconds, 1800));
        }
      } else if (err?.code === "PHONE_LOCKED") {
        setPhoneError(t("Để thay đổi số điện thoại đã xác minh, vui lòng liên hệ quản trị viên.", "To change a verified phone number, please contact an administrator."));
      } else if (clerkCode === "form_identifier_exists") {
        setPhoneError(t("Số điện thoại này không thể liên kết. Vui lòng kiểm tra lại hoặc liên hệ quản trị viên.", "This phone number cannot be linked. Please check again or contact an administrator."));
      } else if (clerkCode === "not_allowed_access" || clerkCode === "feature_not_enabled" || /phone_number/i.test(clerkMsg || "")) {
        setPhoneError(
          t(
            "Dịch vụ gửi mã SMS OTP hiện chưa được bật trên hệ thống xác thực Clerk. Vui lòng liên hệ quản trị viên.",
            "SMS OTP verification is not currently enabled on the Clerk authentication instance. Please contact an administrator.",
          ),
        );
      } else if (err?.message && !clerkMsg) {
        setPhoneError(err.message);
      } else {
        setPhoneError(
          clerkMsg ||
            t("Không thể gửi mã xác minh lúc này. Vui lòng thử lại sau.", "Could not send a verification code right now. Please try again later."),
        );
      }
    } finally {
      setSendingOtp(false);
      submitLockRef.current = false;
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || verifyingOtp) return;
    setPhoneError("");
    setPhoneSuccess("");

    const code = otpInput.trim();
    if (!/^\d{4,8}$/.test(code)) {
      setPhoneError(t("Mã xác minh không hợp lệ hoặc đã hết hạn.", "Verification code is invalid or expired."));
      return;
    }

    submitLockRef.current = true;
    setVerifyingOtp(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("AUTH_REQUIRED");
      const targetPhone = normalizedPhone || phoneInput.trim();

      let phoneResource = activePhoneResourceRef.current;
      if (!phoneResource && user) {
        await user.reload();
        phoneResource = user.phoneNumbers?.find(item => item.phoneNumber === targetPhone);
      }
      if (!phoneResource) {
        setPhoneError(t("Mã xác minh không hợp lệ hoặc đã hết hạn.", "Verification code is invalid or expired."));
        return;
      }

      try {
        await phoneResource.attemptVerification({ code });
      } catch {
        // Record failed attempt server-side for 5-strike / 30-min lockout without sending the OTP code
        try {
          await reportPhoneOtpFailure(token, targetPhone);
          setPhoneError(t("Mã xác minh không hợp lệ hoặc đã hết hạn.", "Verification code is invalid or expired."));
        } catch (rateErr: any) {
          setPhoneError(
            rateErr?.message ||
              t("Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.", "Too many attempts. Please try again later."),
          );
        }
        return;
      }

      // Bind verified phone server-side (backend re-verifies with Clerk Backend API directly)
      const bound = await bindVerifiedPhone(token, targetPhone);
      setPhoneSuccess(bound.message || t("Xác minh số điện thoại thành công!", "Phone verification succeeded!"));
      setOtpSent(false);
      setOtpInput("");
      setPhoneInput("");
      await loadSummary();
    } catch (err: any) {
      const apiErr = err as BillingApiError;
      setPhoneError(
        apiErr?.message ||
          t("Số điện thoại này không thể liên kết. Vui lòng kiểm tra lại hoặc liên hệ quản trị viên.", "This phone number cannot be linked."),
      );
    } finally {
      setVerifyingOtp(false);
      submitLockRef.current = false;
    }
  }

  const verification = summary?.verification;
  const welcomeOffer = summary?.welcomeOffer;

  return (
    <section
      id="account-verification"
      aria-labelledby="account-verification-title"
      className="surface space-y-4 p-4 sm:p-5 scroll-mt-24"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="account-verification-title" className="text-lg font-black text-ink">
            {t("Xác minh tài khoản & Ưu đãi chào mừng", "Account Verification & Welcome Offer")}
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {t(
              "Hoàn tất họ tên, email và số điện thoại xác minh OTP để kiểm tra điều kiện nhận ưu đãi lần đầu.",
              "Complete your full name, verified email, and OTP-verified phone number to unlock Welcome Offer eligibility.",
            )}
          </p>
        </div>
        {welcomeOffer && (
          <span
            className={
              "badge text-xs font-bold " +
              (welcomeOffer.eligible
                ? "bg-emerald-100 text-emerald-900"
                : welcomeOffer.alreadyUsed
                  ? "bg-canvas text-ink-muted border border-line"
                  : "bg-amber-100 text-amber-900")
            }
          >
            {welcomeOffer.eligible
              ? t("Đủ điều kiện ưu đãi", "Welcome Offer eligible")
              : welcomeOffer.alreadyUsed
                ? t("Đã sử dụng ưu đãi", "Offer already used")
                : t("Chưa đủ điều kiện", "Verification required")}
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-ink-muted">{t("Đang kiểm tra trạng thái xác minh…", "Checking verification status…")}</p>
      ) : loadError ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-800">
          <span>{loadError}</span>
          <button type="button" className="secondary text-xs" onClick={() => void loadSummary()}>
            {t("Thử lại", "Retry")}
          </button>
        </div>
      ) : verification ? (
        <div className="space-y-4">
          {/* Status checklist */}
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-canvas/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                {t("Họ và tên", "Full name")}
              </p>
              <p className={"mt-1 text-xs font-extrabold " + (verification.fullNameValid ? "text-emerald-800" : "text-amber-800")}>
                {verification.fullNameValid ? t("Hợp lệ", "Valid") : t("Cần cập nhật", "Action needed")}
              </p>
              {verification.fullName && (
                <p className="mt-0.5 truncate text-xs text-ink-muted">{verification.fullName}</p>
              )}
            </div>

            <div className="rounded-xl border border-line bg-canvas/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                {t("Email", "Email")}
              </p>
              <p className={"mt-1 text-xs font-extrabold " + (verification.emailVerified ? "text-emerald-800" : "text-amber-800")}>
                {verification.emailVerified ? t("Đã xác minh", "Verified") : t("Chưa xác minh", "Not verified")}
              </p>
              {verification.emailMasked && (
                <p className="mt-0.5 truncate text-xs text-ink-muted">{verification.emailMasked}</p>
              )}
            </div>

            <div className="rounded-xl border border-line bg-canvas/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                {t("Số điện thoại", "Phone number")}
              </p>
              <p
                className={
                  "mt-1 text-xs font-extrabold " +
                  (verification.phoneBound && !verification.phoneMismatch
                    ? "text-emerald-800"
                    : verification.phoneMismatch
                      ? "text-rose-800"
                      : "text-amber-800")
                }
              >
                {verification.phoneMismatch
                  ? t("Không khớp hồ sơ", "Profile mismatch")
                  : verification.phoneBound
                    ? t("Đã xác minh & khóa", "Verified & locked")
                    : t("Chưa xác minh", "Not verified")}
              </p>
              {verification.phoneMasked && (
                <p className="mt-0.5 truncate text-xs font-mono text-ink-muted">{verification.phoneMasked}</p>
              )}
            </div>
          </div>

          {/* Full Name form */}
          <form onSubmit={handleSaveFullName} noValidate className="space-y-2 rounded-xl border border-line bg-white p-3.5">
            <label htmlFor="verification-full-name" className="block text-xs font-bold text-ink">
              {t("Họ và tên hiển thị trên hồ sơ", "Full name on profile")}
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="verification-full-name"
                type="text"
                value={fullNameInput}
                onChange={e => setFullNameInput(e.target.value)}
                placeholder={t("VD: Nguyễn Văn An", "e.g. Nguyen Van An")}
                maxLength={100}
                disabled={savingName}
                className="min-h-10 flex-1 min-w-[200px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink focus:border-forest focus:bg-white focus:outline-none"
              />
              <button type="submit" disabled={savingName} className="secondary min-h-10 px-4 text-xs font-bold">
                {savingName ? t("Đang lưu…", "Saving…") : t("Lưu họ tên", "Save name")}
              </button>
            </div>
            {nameError && <p role="alert" className="text-xs font-medium text-rose-700">{nameError}</p>}
            {nameSuccess && <p role="status" className="text-xs font-medium text-emerald-700">{nameSuccess}</p>}
          </form>

          {/* Phone Verification & Lock Section */}
          <div className="space-y-3 rounded-xl border border-line bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">
                {t("Xác minh số điện thoại bằng mã OTP", "Phone verification via SMS OTP")}
              </p>
              {verification.phoneBound && (
                <span className="font-mono text-xs font-bold text-forest">{verification.phoneMasked}</span>
              )}
            </div>

            {verification.phoneBound ? (
              <div className="space-y-2">
                <p
                  role={verification.phoneMismatch ? "alert" : "status"}
                  className={
                    "rounded-xl p-3 text-xs leading-relaxed " +
                    (verification.phoneMismatch
                      ? "border border-rose-200 bg-rose-50 text-rose-900"
                      : "border border-emerald-200 bg-emerald-50 text-emerald-900")
                  }
                >
                  {t(
                    "Số điện thoại đã được xác minh và liên kết với tài khoản của bạn. Nếu cần thay đổi, vui lòng liên hệ quản trị viên để được hỗ trợ.",
                    "Your phone number is verified and linked to your account. If you need to change it, please contact an administrator for assistance.",
                  )}
                </p>
                <p className="text-xs text-ink-muted">
                  {t("Hỗ trợ quản trị viên:", "Admin support:")}{" "}
                  <a
                    href={`mailto:${verification.supportContactEmail}`}
                    className="font-semibold text-forest underline"
                  >
                    {verification.supportContactEmail}
                  </a>
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <form onSubmit={handleSendOtp} noValidate className="flex flex-wrap gap-2">
                  <label htmlFor="verification-phone-input" className="sr-only">
                    {t("Số điện thoại", "Phone number")}
                  </label>
                  <input
                    id="verification-phone-input"
                    type="tel"
                    inputMode="tel"
                    value={phoneInput}
                    onChange={e => setPhoneInput(e.target.value)}
                    placeholder={t("VD: 0912345678 hoặc +84912345678", "e.g. 0912345678 or +84912345678")}
                    maxLength={24}
                    disabled={sendingOtp || verifyingOtp}
                    className="min-h-10 flex-1 min-w-[200px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink focus:border-forest focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingOtp || verifyingOtp || cooldown > 0}
                    className="primary min-h-10 px-4 text-xs font-bold"
                  >
                    {sendingOtp
                      ? t("Đang gửi…", "Sending…")
                      : cooldown > 0
                        ? t(`Gửi lại (${cooldown}s)`, `Resend (${cooldown}s)`)
                        : otpSent
                          ? t("Gửi lại mã OTP", "Resend OTP")
                          : t("Gửi mã OTP", "Send OTP")}
                  </button>
                </form>

                {otpSent && (
                  <form onSubmit={handleVerifyOtp} noValidate className="flex flex-wrap gap-2 border-t border-line pt-3">
                    <label htmlFor="verification-otp-input" className="sr-only">
                      {t("Mã OTP", "OTP code")}
                    </label>
                    <input
                      id="verification-otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otpInput}
                      onChange={e => setOtpInput(e.target.value.replace(/\D+/g, "").slice(0, 8))}
                      placeholder={t("Nhập mã OTP gồm 6 chữ số", "Enter 6-digit OTP code")}
                      disabled={verifyingOtp}
                      className="min-h-10 flex-1 min-w-[180px] rounded-xl border border-line bg-canvas px-3 text-sm font-mono tracking-widest text-ink focus:border-forest focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={verifyingOtp}
                      className="primary min-h-10 px-4 text-xs font-bold"
                    >
                      {verifyingOtp ? t("Đang xác minh…", "Verifying…") : t("Xác nhận mã OTP", "Verify OTP")}
                    </button>
                  </form>
                )}

                {phoneError && (
                  <p role="alert" className="rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-800">
                    {phoneError}
                  </p>
                )}
                {phoneSuccess && (
                  <p role="status" className="rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">
                    {phoneSuccess}
                  </p>
                )}
              </div>
            )}
          </div>

          {welcomeOffer && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas/80 px-3.5 py-2.5 text-xs">
              <span className="text-ink-muted">{welcomeOffer.message}</span>
              <Link href="/upgrade-plans" className="inline-flex items-center gap-1 font-bold text-forest hover:underline">
                {t("Xem bảng giá gói", "View pricing plans")} <AppIcon name="next" size={14} />
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
