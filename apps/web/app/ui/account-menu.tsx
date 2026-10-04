"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { SignOutButton, useUser } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useUi } from "../ui-provider";
import { NavigationIcon } from "./navigation-icon";
import { BgmDropdownCard } from "../bgm-player";

export function AccountMenu() {
  const { profile, t } = useUi();
  const { user } = useUser();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);
  const initialFocus = useRef(0);
  const menuId = useId();
  const reduced = useReducedMotion();

  useEffect(() => { setOpen(false); }, [pathname, profile?.clerkUserId]);
  useEffect(() => {
    if (!open) return;
    items.current[initialFocus.current]?.focus({ preventScroll: true });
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

  if (!profile) return <Link className="account-signin" href="/sign-in">{t("Đăng nhập", "Sign in")} <span aria-hidden="true">↗</span></Link>;
  const name = profile.displayName || user?.fullName || t("Học viên", "Learner");
  const closeAndFocus = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeAndFocus(); return; }
    if (event.key === "Tab") { window.setTimeout(() => setOpen(false), 0); return; }
    const index = items.current.findIndex(item => item === document.activeElement);
    const count = 4;
    const next = event.key === "ArrowDown" ? (index + 1) % count : event.key === "ArrowUp" ? (index + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (next !== null) { event.preventDefault(); items.current[next]?.focus({ preventScroll: true }); }
  };
  return <div className="account-menu-anchor" ref={wrapper}>
    <motion.button ref={trigger} type="button" className="account-avatar" aria-label={t("Mở tài khoản", "Open account")} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
      whileHover={reduced ? undefined : { scale: 1.04 }} whileTap={reduced ? undefined : { scale: 0.96 }} transition={{ duration: 0.14 }}
      onClick={() => { initialFocus.current = 0; setOpen(previous => !previous); }}
      onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); initialFocus.current = event.key === "ArrowUp" ? 3 : 0;
          if (open) items.current[initialFocus.current]?.focus({ preventScroll: true }); else setOpen(true);
        } else if (event.key === "Escape" && open) closeAndFocus();
      }}>
      {user?.imageUrl ? <img src={user.imageUrl} alt="" /> : <span>{name[0]?.toUpperCase() || "K"}</span>}
    </motion.button>
    {open && <motion.div id={menuId} role="menu" aria-label={t("Tài khoản", "Account")} className="account-dropdown" onKeyDown={onMenuKey}
      initial={reduced ? false : { opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: reduced ? 0 : 0.16, ease: "easeOut" }}>
      <BgmDropdownCard />
      <Link href="/profile" role="menuitem" tabIndex={-1} ref={node => { items.current[0] = node; }} className="account-dropdown-item" onClick={() => setOpen(false)}><NavigationIcon name="profile" /><span>{t("Trang cá nhân", "Profile")}</span></Link>
      <Link href="/about" role="menuitem" tabIndex={-1} ref={node => { items.current[1] = node; }} className="account-dropdown-item" onClick={() => setOpen(false)}><NavigationIcon name="info" /><span>{t("Về KaZhen", "About")}</span></Link>
      <Link href="/upgrade-plans" role="menuitem" tabIndex={-1} ref={node => { items.current[2] = node; }} className="account-dropdown-item account-dropdown-upgrade" onClick={() => setOpen(false)}><NavigationIcon name="sparkles" /><span>Upgrade plans</span></Link>
      <div className="account-dropdown-divider" role="separator" />
      <SignOutButton redirectUrl="/"><button type="button" role="menuitem" tabIndex={-1} ref={node => { items.current[3] = node; }} className="account-dropdown-item account-dropdown-signout" onClick={() => setOpen(false)}><NavigationIcon name="logout" /><span>{t("Đăng xuất", "Sign out")}</span></button></SignOutButton>
    </motion.div>}
  </div>;
}
