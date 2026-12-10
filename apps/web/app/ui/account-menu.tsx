"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { SignOutButton, useAuth, useReverification, useUser } from "@clerk/nextjs";
import { isReverificationCancelledError } from "@clerk/nextjs/errors";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { markAdminEntryVerified, toClerkReverificationHint } from "../admin/admin-metrics";
import { useUi } from "../ui-provider";
import { AppIcon } from "./app-icon";
import { NavigationIcon } from "./navigation-icon";
import { SkeletonBlock } from "./loading-state";

const languages = [
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "English" },
] as const;

export function AccountMenu() {
  const { profile, entitlement, pdfCredits, state, t, locale, setLocale, saving, saveError } = useUi();
  const { getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [open, setOpen] = useState(false);
  const [verifyingAdmin, setVerifyingAdmin] = useState(false);
  const adminChallengeIssued = useRef(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);
  const menuId = useId();
  const reduced = useReducedMotion();

  // Require a fresh Clerk second-factor authentication code before opening /admin.
  const verifyAdminEntry = useReverification(
    useCallback(async () => {
      if (!adminChallengeIssued.current) {
        adminChallengeIssued.current = true;
        return toClerkReverificationHint({ level: "second_factor", afterMinutes: 1 });
      }
      await getToken({ skipCache: true });
      return { ok: true as const };
    }, [getToken]),
  );

  const openAdminConsole = async () => {
    if (verifyingAdmin) return;
    setOpen(false);
    setVerifyingAdmin(true);
    adminChallengeIssued.current = false;
    try {
      await verifyAdminEntry();
      markAdminEntryVerified();
      router.push("/admin");
    } catch (err) {
      if (!isReverificationCancelledError(err)) {
        // Stay on current page if reverification fails or 2FA is not configured.
      }
    } finally {
      setVerifyingAdmin(false);
    }
  };

  function getItems() {
    return Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ?? []);
  }

  function focusEdge(last: boolean) {
    const items = getItems();
    items[last ? items.length - 1 : 0]?.focus({ preventScroll: true });
  }

  useEffect(() => { setOpen(false); }, [pathname, search, profile?.clerkUserId]);
  useEffect(() => {
    if (!open) return;
    focusEdge(focusLast.current);
    const outside = (event: Event) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  if (state === "loading") return <SkeletonBlock className="size-11 shrink-0 rounded-full" />;

  const blocked = saving || state !== "ready";
  const label = profile ? t("Tài khoản", "Account") : t("Ngôn ngữ", "Language");
  const name = profile?.displayName || user?.fullName || t("Học viên", "Learner");
  const closeAndFocus = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAndFocus();
      return;
    }
    if (event.key === "Tab") {
      window.setTimeout(() => setOpen(false), 0);
      return;
    }
    const items = getItems();
    const index = items.findIndex(item => item === document.activeElement);
    const last = items.length - 1;
    const next = event.key === "ArrowDown" ? (index + 1) % items.length
      : event.key === "ArrowUp" ? (index <= 0 ? last : index - 1)
      : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next !== null) {
      event.preventDefault();
      items[next]?.focus({ preventScroll: true });
    }
  };

  return <>
    {!profile && <Link className="account-signin" href="/sign-in">{t("Đăng nhập", "Sign in")} <AppIcon name="external" size={16} /></Link>}
    <div className="account-menu-anchor" ref={wrapper}>
      <motion.button ref={trigger} type="button" className={profile ? "account-avatar" : "account-language-trigger"}
        data-avatar-plan={profile ? entitlement?.plan?.id : undefined}
        aria-label={profile ? t("Mở tài khoản", "Open account") : label} aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? menuId : undefined} whileHover={reduced ? undefined : { scale: 1.04 }}
        whileTap={reduced ? undefined : { scale: 0.96 }} transition={{ duration: 0.14 }}
        onClick={() => { focusLast.current = false; setOpen(previous => !previous); }}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            focusLast.current = event.key === "ArrowUp";
            if (open) focusEdge(focusLast.current); else setOpen(true);
          } else if (event.key === "Escape" && open) closeAndFocus();
        }}>
        {profile
          ? user?.imageUrl ? <img src={user.imageUrl} alt="" /> : <span>{name[0]?.toUpperCase() || "K"}</span>
          : <AppIcon name="globe" size={20} />}
      </motion.button>
      {open && <motion.div ref={menu} id={menuId} role="menu" aria-label={label} className="account-dropdown"
        onKeyDown={onMenuKey} initial={reduced ? false : { opacity: 0, y: -4, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: reduced ? 0 : 0.16, ease: "easeOut" }}>
        {profile && <>
          <Link href="/profile" role="menuitem" tabIndex={-1} className="account-dropdown-item" onClick={() => setOpen(false)}><NavigationIcon name="profile" /><span>{t("Trang cá nhân", "Profile")}
            {entitlement?.credits && <small className="mt-0.5 block text-ink-muted">{t(`AI Tutor · ${entitlement.credits.available} lượt`, `AI Tutor · ${entitlement.credits.available} turns`)}
              {pdfCredits?.enabled && pdfCredits.configured && <span className="block">{t("Credit soạn bài PDF", "PDF generation credits")} · {(pdfCredits.available / 1000).toLocaleString(locale)}</span>}
            </small>}</span></Link>
          {(profile.hasAdminAccess || profile.canReviewTeachers) && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={verifyingAdmin}
              className="account-dropdown-item"
              onClick={() => void openAdminConsole()}
            >
              <NavigationIcon name="shield" />
              <span>{t("Quản trị hệ thống", "Admin Console")}</span>
            </button>
          )}
          <Link href="/about" role="menuitem" tabIndex={-1} className="account-dropdown-item" onClick={() => setOpen(false)}><NavigationIcon name="info" /><span>{t("Về KaZhen", "About")}</span></Link>
          <Link href="/upgrade-plans" role="menuitem" tabIndex={-1} className="account-dropdown-item account-dropdown-upgrade" onClick={() => setOpen(false)}><NavigationIcon name="sparkles" /><span>{t("Gói nâng cấp", "Upgrade plans")}</span></Link>
          <div className="account-dropdown-divider" role="separator" />
        </>}
        <div role="group" aria-label={t("Ngôn ngữ giao diện", "Interface language")} aria-busy={saving}>
          <span className="account-dropdown-heading" aria-hidden="true"><AppIcon name="globe" size={16} />{t("Ngôn ngữ", "Language")}</span>
          {languages.map(({ value, label }) => (
            <button key={value} type="button" role="menuitemradio" aria-checked={locale === value} aria-disabled={blocked}
              tabIndex={-1} className="account-dropdown-item account-language-option"
              onClick={() => { if (!blocked && locale !== value) void setLocale(value); }}>
              <span lang={value}>{label}</span>
              {locale === value && <AppIcon name="check" size={18} />}
            </button>
          ))}
          {saving && <p role="status" className="account-language-notice">{t("Đang lưu…", "Saving…")}</p>}
          {saveError && <p role="alert" className="account-language-notice text-red-800">{t("Chưa lưu được. Hãy chọn lại.", "Could not save. Select again to retry.")}</p>}
        </div>
        {profile && <>
          <div className="account-dropdown-divider" role="separator" />
          <SignOutButton redirectUrl="/"><button type="button" role="menuitem" tabIndex={-1} className="account-dropdown-item account-dropdown-signout" onClick={() => setOpen(false)}><NavigationIcon name="logout" /><span>{t("Đăng xuất", "Sign out")}</span></button></SignOutButton>
        </>}
      </motion.div>}
    </div>
  </>;
}
