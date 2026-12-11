"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { useUi } from "../ui-provider";
import { AppIcon } from "../ui/app-icon";
import type { Modal } from "../ui/modal";
import { TEACHER_NAVIGATION, teacherScreens, teacherSection } from "../workspace-navigation";

export function useTeacherRoute() {
  const path = usePathname();
  const query = useSearchParams();
  const [, , module, record = "", screen = ""] = path.split("/");
  const section = teacherSection(module || query.get("tab"));
  function href(tail = "", changes: Record<string, string> = {}) {
    const params = new URLSearchParams(query);
    params.delete("tab");
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    return `/teacher/${section}${tail ? "/" + tail : ""}${params.size ? "?" + params : ""}`;
  }
  function go(tail = "", changes: Record<string, string> = {}, replace = false) {
    const url = href(tail, changes);
    if (url === location.pathname + location.search) return;
    if (!replace && !canLeaveTeacherPage()) return;
    const position = Number(history.state?.teacherPosition ?? 0);
    if (replace) history.replaceState({ teacherPosition: position }, "", url);
    else history.pushState({ teacherPosition: position + 1 }, "", url);
    if (location.pathname !== path) window.scrollTo(0, 0);
  }
  return { section, record, screen, query, href, go };
}

type LeaveCheck = () => boolean;
const guards = new Set<LeaveCheck>();
export function canLeaveTeacherPage() {
  return Array.from(guards).every(check => check());
}

export function useTeacherLeaveGuard(dirty: boolean, busy = false) {
  const { t } = useUi();
  useEffect(() => {
    if (!dirty && !busy) return;
    const check = () => {
      if (busy) return false;
      return window.confirm(t("Rời trang và bỏ thay đổi chưa lưu?", "Leave and discard unsaved changes?"));
    };
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const previous = location.href;
    const position = Number(history.state?.teacherPosition ?? 0);
    const navigation = (window as Window & { navigation?: EventTarget & { currentEntry?: { index: number } } }).navigation;
    const entryIndex = navigation?.currentEntry?.index;
    const traverse = (event: PopStateEvent) => {
      if (location.href === previous || check()) return;
      event.stopImmediatePropagation();
      const currentIndex = navigation?.currentEntry?.index;
      const delta = entryIndex !== undefined && currentIndex !== undefined
        ? entryIndex - currentIndex : position - Number(event.state?.teacherPosition ?? 0);
      if (delta) history.go(delta);
      else history.pushState({ teacherPosition: position }, "", previous);
    };
    const navigate = (event: Event) => {
      const transition = event as Event & { navigationType?: string };
      if (transition.navigationType === "traverse" && event.cancelable && !check()) event.preventDefault();
    };
    guards.add(check);
    if (navigation) navigation.addEventListener("navigate", navigate);
    else window.addEventListener("popstate", traverse, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      guards.delete(check);
      navigation?.removeEventListener("navigate", navigate);
      window.removeEventListener("popstate", traverse, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty, busy, t]);
}

export function TeacherBreadcrumb({ name }: { name?: string }) {
  const { t } = useUi();
  const route = useTeacherRoute();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHost(document.getElementById("teacher-breadcrumb")); }, []);
  const module = TEACHER_NAVIGATION.find(item => item.id === route.section)!;
  const step = teacherScreens[(route.screen || route.record) as keyof typeof teacherScreens];
  const items: { title: string; href?: string }[] = [
    { title: t("Trang chủ", "Home"), href: "/" },
    { title: t("Không gian giáo viên", "Teacher workspace"), href: "/teacher" },
    { title: t(module.vi, module.en), href: route.href() },
  ];
  if (route.screen && name) {
    const main = { lessons: "details", challenges: "edit", "open-activities": "manage", classes: "members", audio: "" }[route.section];
    items.push({ title: name, href: route.screen === "grade" ? "/teacher/classes/" + encodeURIComponent(route.query.get("class") || "") + "/members" : route.href(route.record === "new" ? "new" : route.record + "/" + main) });
  }
  if (step) items.push({ title: route.record === "new" && route.section === "lessons" && !route.screen ? t("Tạo bài học mới", "New lesson") : t(step[0], step[1]) });
  return host && createPortal(<nav className="teacher-crumb" aria-label={t("Đường dẫn", "Breadcrumb")}><ol>
    {items.map((item, index) => <li key={index}>
      {index === items.length - 1 ? <span aria-current="page">{item.title}</span> : item.href ? <Link href={item.href}>{item.title}</Link> : item.title}
    </li>)}
  </ol></nav>, host);
}

export function TeacherScreen({ open, title, subtitle, closeLabel, onOpenChange, children, footer, hideClose }: ComponentProps<typeof Modal> & { hideClose?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (open) heading.current?.focus({ preventScroll: true }); }, [open]);
  if (!open) return null;
  return <section className="teacher-screen" aria-label={title}>
    <div className="teacher-screen-heading"><div><h2 tabIndex={-1} ref={heading}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {!hideClose && <button className="secondary" type="button" onClick={() => onOpenChange(false)} aria-label={closeLabel}><AppIcon name="back" size={18}/>{closeLabel}</button>}
    </div>
    {children}{footer && <div className="teacher-screen-footer">{footer}</div>}
  </section>;
}
