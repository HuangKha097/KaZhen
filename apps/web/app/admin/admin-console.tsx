"use client";

/**
 * KaZhen Admin Console (/admin)
 * Design choices (dashboard-design skill):
 * - Layout: Status board (Overview) + List & Detail (operational tables + slide-over drawers).
 * - Palette: Warm neutral & KaZhen orange dashboard-design Light/Dark token system (admin.css), matched to the provided design direction.
 * - Deviations: Secondary account breakdown uses a compact SVG donut ring alongside the segmented share bar per provided design; zero fabricated sparklines or mock activity items.
 */

import { useAuth, useReverification, useUser } from "@clerk/nextjs";
import { isReverificationCancelledError } from "@clerk/nextjs/errors";
import {
  Activity,
  BookOpen,
  Cpu,
  CreditCard,
  FileCheck2,
  GraduationCap,
  HardDrive,
  Home,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Search,
  Settings,
  Shield,
  Sun,
  User,
  UserCog,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./admin.css";
import {
  adminDownloadAuditExcel,
  adminFetchEnvelope,
  adminReads,
  type AdminApiError,
  type AdminExportFn,
  type AdminMutateFn,
  type IntentDraftRequest,
} from "./admin-api";
import {
  consumeAdminEntryVerified,
  durationMinSec,
  markAdminEntryVerified,
  toClerkReverificationHint,
} from "./admin-metrics";
import type { AdminMe, AdminPermission, AdminSectionId } from "./admin-types";
import { NotificationsSection } from "./components/notifications-section";
import { RefundsSection } from "./components/refunds-section";
import { Bell } from "lucide-react";
import { ActionIntentDialog, MutationDialog, type MutationDialogRequest } from "./components/admin-modals";
import { AdminTooltipHost, StatusChip } from "./components/admin-primitives";
import {
  ClassesSection,
  LessonsSection,
  OverviewSection,
  TeacherAppsSection,
  UsersSection,
} from "./components/sections-core";
import {
  AdminsSection,
  AiSection,
  AuditSection,
  MediaSection,
  OpsSection,
  PaymentsSection,
  SecuritySection,
  SettingsSection,
} from "./components/sections-ops";
import { useUi } from "../ui-provider";
import { BrandMark } from "../ui/navigation-icon";
import { NotFoundView } from "../ui/not-found-view";

interface NavDef {
  id: AdminSectionId;
  vi: string;
  en: string;
  perm: AdminPermission;
  icon: ReactNode;
}

interface NavGroupDef {
  id: string;
  labelVi?: string;
  labelEn?: string;
  items: NavDef[];
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    id: "primary",
    items: [
      { id: "overview", vi: "Tổng quan", en: "Overview", perm: "admin.overview.read", icon: <Home size={16} strokeWidth={1.5} /> },
    ],
  },
  {
    id: "people",
    labelVi: "Quản lý người dùng & lớp",
    labelEn: "Users & classes",
    items: [
      { id: "users", vi: "Người dùng", en: "Users", perm: "admin.users.read", icon: <Users size={16} strokeWidth={1.4} /> },
      { id: "teacher-applications", vi: "Hồ sơ GV", en: "Teacher apps", perm: "admin.teacher_reviews.read", icon: <FileCheck2 size={16} strokeWidth={1.4} /> },
      { id: "classes", vi: "Lớp học", en: "Classes", perm: "admin.classes.read", icon: <GraduationCap size={16} strokeWidth={1.4} /> },
    ],
  },
  {
    id: "content",
    labelVi: "Học liệu & nội dung",
    labelEn: "Content & AI",
    items: [
      { id: "lessons", vi: "Bài công khai", en: "Public lessons", perm: "admin.content.read", icon: <BookOpen size={16} strokeWidth={1.4} /> },
      { id: "media", vi: "Media & Lưu trữ", en: "Media & Storage", perm: "admin.media.read", icon: <HardDrive size={16} strokeWidth={1.4} /> },
      { id: "ai", vi: "AI Tutor", en: "AI Tutor", perm: "admin.ai.read", icon: <Cpu size={16} strokeWidth={1.4} /> },
    ],
  },
  {
    id: "ops",
    labelVi: "Vận hành & an toàn",
    labelEn: "Operations & safety",
    items: [
      { id: "payments", vi: "Thanh toán", en: "Payments", perm: "admin.ops.read", icon: <CreditCard size={16} strokeWidth={1.4} /> },
      { id: "refunds", vi: "Quản lý hoàn tiền", en: "Refunds", perm: "admin.ops.read", icon: <CreditCard size={16} strokeWidth={1.4} /> },
      { id: "notifications", vi: "Thông báo", en: "Notifications", perm: "admin.ops.read", icon: <Bell size={16} strokeWidth={1.4} /> },
      { id: "ops", vi: "Vận hành", en: "Operations", perm: "admin.ops.read", icon: <Activity size={16} strokeWidth={1.4} /> },
      { id: "security", vi: "An ninh", en: "Security", perm: "admin.security.read", icon: <Shield size={16} strokeWidth={1.4} /> },
      { id: "audit", vi: "Kiểm toán", en: "Audit log", perm: "admin.audit.read", icon: <ScrollText size={16} strokeWidth={1.4} /> },
      { id: "admins", vi: "Quản trị viên", en: "Admins", perm: "admin.admins.read", icon: <UserCog size={16} strokeWidth={1.4} /> },
      { id: "settings", vi: "Cấu hình", en: "Settings", perm: "admin.system.config", icon: <Settings size={16} strokeWidth={1.4} /> },
    ],
  },
];

export function AdminConsole() {
  const { getToken, isLoaded, userId } = useAuth();
  const { user } = useUser();
  const { locale, setLocale } = useUi();
  const localeRef = useRef(locale);
  useEffect(() => { localeRef.current = locale; }, [locale]);
  const router = useRouter();
  const searchParams = useSearchParams();

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [me, setMe] = useState<AdminMe | null>(null);
  const [gateState, setGateState] = useState<"loading" | "needs_code" | "ready" | "stealth_404" | "session_expired" | "error">("loading");
  const [verifyingCode, setVerifyingCode] = useState(false);
  const codeChallengeIssued = useRef(false);
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [navSearch, setNavSearch] = useState("");
  const [navSearchOpen, setNavSearchOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [mutationReq, setMutationReq] = useState<MutationDialogRequest | null>(null);
  const [intentDraft, setIntentDraft] = useState<IntentDraftRequest | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("kazhen-admin-theme");
      if (saved === "dark" || saved === "light") setTheme(saved);
      else if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) setTheme("dark");
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyTheme = (next: "light" | "dark") => {
    setTheme(next);
    try {
      window.localStorage.setItem("kazhen-admin-theme", next);
    } catch {
      // ignore
    }
  };

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3_500);
  }, []);

  const loadMe = useCallback(async (signal?: AbortSignal) => {
    setGateState("loading");
    try {
      const profile = await adminReads.me(() => getToken({ skipCache: true }), signal);
      if (signal?.aborted) return;
      setMe(profile);
      const entryVerified = consumeAdminEntryVerified();
      setGateState(entryVerified && profile.stepUp.l2 ? "ready" : "needs_code");
      setPageError("");
    } catch (cause) {
      if (signal?.aborted) return;
      const err = cause as AdminApiError;
      if (err?.statusCode === 404) {
        setGateState("stealth_404");
      } else if (err?.statusCode === 401 && err?.code === "ADMIN_SESSION_EXPIRED") {
        setGateState("session_expired");
      } else {
        setGateState("error");
        setPageError(err?.message || (localeRef.current === "vi" ? "Không kết nối được Admin API." : "Could not reach Admin API."));
      }
    }
  }, [getToken]);

  const verifyEntryCode = useReverification(
    useCallback(async () => {
      if (!codeChallengeIssued.current) {
        codeChallengeIssued.current = true;
        return toClerkReverificationHint({ level: "second_factor", afterMinutes: 1 });
      }
      await getToken({ skipCache: true });
      return { ok: true as const };
    }, [getToken]),
  );

  const unlockWithAuthCode = useCallback(async () => {
    if (verifyingCode) return;
    setVerifyingCode(true);
    setPageError("");
    codeChallengeIssued.current = false;
    try {
      await verifyEntryCode();
      markAdminEntryVerified();
      await loadMe();
    } catch (err) {
      if (!isReverificationCancelledError(err)) {
        setPageError(
          locale === "vi"
            ? "Xác thực mã bảo mật chưa thành công. Vui lòng thử lại."
            : "Authentication code verification failed. Please retry.",
        );
      }
    } finally {
      setVerifyingCode(false);
    }
  }, [loadMe, locale, verifyEntryCode, verifyingCode]);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    const ac = new AbortController();
    void loadMe(ac.signal);
    return () => ac.abort();
  }, [isLoaded, userId, loadMe]);

  // Periodic console session heartbeat (every 4m while visible) + 1s idle countdown clock
  useEffect(() => {
    if (gateState !== "ready") return;
    const clock = setInterval(() => setNowMs(Date.now()), 15_000);
    const beat = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void adminFetchEnvelope(getToken, "/admin/session/heartbeat", {
        method: "POST",
        body: "{}",
      })
        .then(() => adminReads.me(getToken))
        .then(fresh => setMe(fresh))
        .catch((err: AdminApiError) => {
          if (err?.statusCode === 401 && err?.code === "ADMIN_SESSION_EXPIRED") setGateState("session_expired");
        });
    }, 4 * 60_000);
    return () => {
      clearInterval(clock);
      clearInterval(beat);
    };
  }, [gateState, getToken]);

  // Wrap Admin mutations + Excel streaming in Clerk useReverification so 403 STEP_UP_REQUIRED opens MFA modal seamlessly!
  const rawMutate = useCallback(
    async (path: string, method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>) => {
      const res = await adminFetchEnvelope<{ data: unknown }>(getToken, path, {
        method,
        body: JSON.stringify(body),
        freshToken: true,
        handleStepUp: true,
      });
      return res;
    },
    [getToken],
  );
  const reverifiedMutate = useReverification(rawMutate);

  const mutate: AdminMutateFn = useCallback(
    async <T,>(path: string, method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>): Promise<T> => {
      try {
        const res = await reverifiedMutate(path, method, body);
        return (res as { data: T })?.data;
      } catch (err) {
        if (isReverificationCancelledError(err)) {
          throw {
            statusCode: 403,
            code: "STEP_UP_CANCELLED",
            message: locale === "vi" ? "Đã hủy bước xác thực MFA." : "MFA reverification cancelled.",
          } as AdminApiError;
        }
        const apiErr = err as AdminApiError;
        if (apiErr?.statusCode === 401 && apiErr?.code === "ADMIN_SESSION_EXPIRED") {
          setGateState("session_expired");
        }
        throw err;
      }
    },
    [locale, reverifiedMutate],
  );

  const rawExportExcel = useCallback(
    async (body: Parameters<AdminExportFn>[0]) => adminDownloadAuditExcel(getToken, body),
    [getToken],
  );
  const reverifiedExport = useReverification(rawExportExcel);
  const exportExcel: AdminExportFn = useCallback(
    async body => {
      try {
        return await reverifiedExport(body);
      } catch (err) {
        if (isReverificationCancelledError(err)) {
          throw {
            statusCode: 403,
            code: "STEP_UP_CANCELLED",
            message: locale === "vi" ? "Đã hủy bước xác thực MFA." : "MFA reverification cancelled.",
          } as AdminApiError;
        }
        throw err;
      }
    },
    [locale, reverifiedExport],
  );

  const permSet = useMemo(() => new Set<AdminPermission>(me?.permissions ?? []), [me]);
  const hasPerm = useCallback((p: AdminPermission) => permSet.has(p), [permSet]);
  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map(g => ({
        ...g,
        items: g.items.filter(item => permSet.has(item.perm)),
      })).filter(g => g.items.length > 0),
    [permSet],
  );
  const visibleNav = useMemo(() => visibleGroups.flatMap(g => g.items), [visibleGroups]);
  const searchMatches = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return visibleNav.slice(0, 6);
    return visibleNav.filter(
      item =>
        item.vi.toLowerCase().includes(q) ||
        item.en.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q),
    );
  }, [navSearch, visibleNav]);

  const requestedSection = searchParams.get("section") as AdminSectionId | null;
  const activeSection: AdminSectionId =
    requestedSection && visibleNav.some(n => n.id === requestedSection)
      ? requestedSection
      : (visibleNav[0]?.id ?? "overview");

  const navigateSection = useCallback(
    (section: AdminSectionId) => {
      setMenuOpen(false);
      setNavSearch("");
      setNavSearchOpen(false);
      setPageError("");
      router.push(`/admin?section=${section}`, { scroll: false });
    },
    [router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        setNavSearchOpen(true);
      } else if (e.key === "Escape") {
        setMenuOpen(false);
        setNavSearchOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function logoutConsole() {
    try {
      await adminFetchEnvelope(getToken, "/admin/session/logout", { method: "POST", body: "{}" });
    } catch {
      // ignore
    }
    setGateState("session_expired");
  }

  // Stealth 404 — renders the exact same bare 404 page, leaking ZERO info about Admin Console
  if (gateState === "stealth_404") {
    return <NotFoundView />;
  }

  if (gateState === "loading") {
    return (
      <div className="admin-console-root grid place-items-center p-6" data-admin-theme={theme}>
        <div className="adm-card w-full max-w-md p-6 space-y-3">
          <div className="adm-skeleton h-5 w-40" />
          <div className="adm-skeleton h-4 w-full" />
          <div className="adm-skeleton h-4 w-2/3" />
        </div>
      </div>
    );
  }

  if (gateState === "needs_code") {
    return (
      <div className="admin-console-root grid place-items-center p-6" data-admin-theme={theme}>
        <div className="adm-card max-w-md p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl"
              style={{
                background: "color-mix(in srgb, var(--adm-accent) 12%, var(--adm-card))",
                color: "var(--adm-accent)",
              }}
              aria-hidden="true"
            >
              <Shield size={18} strokeWidth={1.7} />
            </span>
            <div>
              <h1 className="text-[16px] font-semibold">
                {locale === "vi" ? "Xác thực mã bảo mật (2FA)" : "Authentication code required"}
              </h1>
              <p className="text-[12px]" style={{ color: "var(--adm-muted)" }}>
                KaZhen Admin Console
              </p>
            </div>
          </div>
          <p className="text-[13px]" style={{ color: "var(--adm-ink-2)" }}>
            {locale === "vi"
              ? "Nhập mã xác thực 2FA từ ứng dụng xác thực để mở trang quản trị hệ thống."
              : "Enter your 2FA authentication code to unlock the Admin Console."}
          </p>
          {pageError && (
            <p className="text-[12.5px]" style={{ color: "var(--adm-down)" }}>
              {pageError}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="adm-btn-primary"
              disabled={verifyingCode}
              onClick={() => void unlockWithAuthCode()}
            >
              {verifyingCode
                ? locale === "vi"
                  ? "Đang xác thực…"
                  : "Verifying…"
                : locale === "vi"
                  ? "Nhập mã xác thực"
                  : "Enter authentication code"}
            </button>
            <Link href="/" className="adm-btn-ghost">
              {locale === "vi" ? "Về trang học" : "Exit"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (gateState === "session_expired") {
    return (
      <div className="admin-console-root grid place-items-center p-6" data-admin-theme={theme}>
        <div className="adm-card max-w-md p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield size={18} style={{ color: "var(--adm-warn)" }} />
            <h1 className="text-[16px] font-semibold">
              {locale === "vi" ? "Phiên Admin Console đã kết thúc" : "Admin console session expired"}
            </h1>
          </div>
          <p className="text-[13px]" style={{ color: "var(--adm-ink-2)" }}>
            {locale === "vi"
              ? "Phiên quản trị hết hạn do không hoạt động hoặc đã đăng xuất. Đăng nhập lại bằng Clerk với MFA để tiếp tục."
              : "Your console session expired or was revoked. Sign in again with MFA to open a new session."}
          </p>
          <div className="flex gap-2">
            <button type="button" className="adm-btn-primary" onClick={() => void loadMe()}>
              {locale === "vi" ? "Thử lại" : "Retry"}
            </button>
            <Link href="/" className="adm-btn-ghost">
              {locale === "vi" ? "Về trang học" : "Exit"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (gateState === "error" || !me) {
    return (
      <div className="admin-console-root grid place-items-center p-6" data-admin-theme={theme}>
        <div className="adm-card max-w-md p-6 space-y-4">
          <h1 className="text-[16px] font-semibold">{locale === "vi" ? "Không thể tải Admin Console" : "Unable to load console"}</h1>
          <p className="text-[13px]" style={{ color: "var(--adm-down)" }}>{pageError}</p>
          <button type="button" className="adm-btn-primary" onClick={() => void loadMe()}>
            {locale === "vi" ? "Tải lại" : "Reload"}
          </button>
        </div>
      </div>
    );
  }

  const currentNav = visibleNav.find(n => n.id === activeSection);
  const idleLeftMs = Math.max(0, new Date(me.session.idleExpiresAt).getTime() - nowMs);
  const adminDisplayName = user?.fullName || user?.firstName || "KaZhen Admin";
  const adminInitials = adminDisplayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? "")
    .join("") || "KA";
  const sharedProps = {
    me,
    locale,
    getToken,
    mutate,
    openMutation: setMutationReq,
    openIntent: setIntentDraft,
    onNavigate: navigateSection,
    onError: setPageError,
    onToast: showToast,
    hasPerm,
  };

  return (
    <div className="admin-console-root flex min-h-dvh lg:h-dvh lg:overflow-hidden" data-admin-theme={theme}>
      <AdminTooltipHost />

      {/* Desktop Sidebar — fixed to 100dvh while right pane scrolls independently */}
      <aside
        className="hidden lg:flex lg:h-dvh lg:max-h-dvh lg:w-[248px] lg:shrink-0 lg:flex-col lg:overflow-hidden border-r"
        style={{ background: "var(--adm-side)", borderColor: "var(--adm-line)" }}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <button
            type="button"
            onClick={() => navigateSection("overview")}
            className="flex items-center gap-2.5 text-left"
            style={{ minHeight: 36 }}
          >
            <span className="shrink-0 [&_svg]:h-7 [&_svg]:w-auto" aria-hidden="true">
              <BrandMark />
            </span>
            <span className="text-[16px] tracking-[-0.02em]">
              <strong className="font-bold">KaZhen</strong>{" "}
              <span className="font-medium" style={{ color: "var(--adm-muted)" }}>
                Admin
              </span>
            </span>
          </button>
          <span
            className="adm-live-dot"
            data-tip={`Session ${me.session.sid} · Idle ${durationMinSec(idleLeftMs)}`}
          />
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-2" aria-label="Admin navigation">
          {visibleGroups.map(group => (
            <div key={group.id} className="space-y-0.5">
              {(group.labelVi || group.labelEn) && (
                <div
                  className="px-2.5 pb-1.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: "var(--adm-muted)" }}
                >
                  {locale === "vi" ? group.labelVi : group.labelEn}
                </div>
              )}
              {group.items.map(item => {
                const active = item.id === activeSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigateSection(item.id)}
                    className="adm-nav-item"
                  >
                    <span
                      style={{ color: active ? "var(--adm-accent)" : "var(--adm-muted)" }}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{locale === "vi" ? item.vi : item.en}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="space-y-2.5 border-t p-3 text-[12px]" style={{ borderColor: "var(--adm-line)" }}>
          <Link href="/" className="adm-brand-card">
            <span className="shrink-0 [&_svg]:h-6 [&_svg]:w-auto" aria-hidden="true">
              <BrandMark />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13px] font-bold" style={{ color: "var(--adm-ink)" }}>
                KaZhen
              </div>
              <div className="truncate text-[11px]" style={{ color: "var(--adm-muted)" }}>
                {locale === "vi" ? "Nền tảng giáo dục thông minh" : "Smart learning platform"}
              </div>
            </div>
          </Link>

          <div className="flex items-center justify-between gap-2 px-1">
            <span
              className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[11px]"
              style={{ color: "var(--adm-muted)" }}
              data-tip={`${me.adminId} · Idle ${durationMinSec(idleLeftMs)}`}
            >
              <User size={12} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{me.roles[0]}</span>
            </span>
            <StatusChip
              tone={me.stepUp.l3 ? "ok" : me.stepUp.l2 ? "accent" : "muted"}
              label={me.stepUp.l3 ? "MFA L3" : me.stepUp.l2 ? "MFA L2" : "MFA L1"}
              tip={`f2Age: ${me.stepUp.f2AgeMinutes}m`}
            />
          </div>

          <button
            type="button"
            className="adm-btn-ghost w-full justify-center text-[12.5px]"
            style={{ height: 34 }}
            onClick={() => void logoutConsole()}
          >
            <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{locale === "vi" ? "Đăng xuất" : "Logout"}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell (scrolls independently on desktop; expands cleanly at 112.5rem / 1800px) */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-dvh lg:overflow-y-auto">
        <header
          className="sticky top-0 z-30 border-b"
          style={{
            background: "color-mix(in srgb, var(--adm-page) 92%, transparent)",
            borderColor: "var(--adm-line)",
            backdropFilter: "blur(8px)",
          }}
        >
          <div className="mx-auto flex h-16 w-full max-w-[1380px] min-[112.5rem]:max-w-[1640px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                className="adm-pill lg:hidden"
                aria-expanded={menuOpen}
                aria-label="Menu"
                onClick={() => setMenuOpen(v => !v)}
              >
                {menuOpen ? <X size={15} /> : <Menu size={15} />}
                <span>Menu</span>
              </button>
              <h1 className="truncate text-[20px] font-bold tracking-[-0.02em]">
                {currentNav ? (locale === "vi" ? currentNav.vi : currentNav.en) : "Admin Console"}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {/* Functional quick-jump section search (⌘K) */}
              <div className="relative hidden md:block w-[270px] lg:w-[320px]">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--adm-muted)" }}
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  type="search"
                  value={navSearch}
                  onFocus={() => setNavSearchOpen(true)}
                  onBlur={() => setTimeout(() => setNavSearchOpen(false), 150)}
                  onChange={e => {
                    setNavSearch(e.target.value);
                    setNavSearchOpen(true);
                  }}
                  onKeyDown={e => {
                    if (e.key === "Enter" && searchMatches[0]) {
                      e.preventDefault();
                      navigateSection(searchMatches[0].id);
                    }
                  }}
                  placeholder={locale === "vi" ? "Chuyển nhanh mục quản trị..." : "Jump to admin section..."}
                  aria-label={locale === "vi" ? "Chuyển nhanh mục quản trị" : "Jump to admin section"}
                  className="adm-input rounded-full pr-12"
                  style={{
                    paddingLeft: 34,
                    borderRadius: 999,
                    borderColor: "var(--adm-line)",
                    background: "var(--adm-card)",
                  }}
                />
                <kbd
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border px-1.5 py-0.5 font-mono text-[10px]"
                  style={{
                    borderColor: "var(--adm-line)",
                    background: "var(--adm-soft)",
                    color: "var(--adm-muted)",
                  }}
                >
                  ⌘K
                </kbd>
                {navSearchOpen && (
                  <div
                    className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-2xl border p-1.5"
                    style={{
                      background: "var(--adm-card)",
                      borderColor: "var(--adm-line)",
                      boxShadow: "var(--adm-shadow-pop)",
                    }}
                  >
                    {searchMatches.length === 0 ? (
                      <div className="px-3 py-2 text-[12px]" style={{ color: "var(--adm-muted)" }}>
                        {locale === "vi" ? "Không tìm thấy mục phù hợp." : "No matching section."}
                      </div>
                    ) : (
                      searchMatches.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => navigateSection(item.id)}
                          className="adm-nav-item"
                          style={{ minHeight: 34, padding: "5px 10px" }}
                        >
                          <span style={{ color: "var(--adm-muted)" }} aria-hidden="true">
                            {item.icon}
                          </span>
                          <span className="truncate">{locale === "vi" ? item.vi : item.en}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Segmented Light / Dark Switch */}
              <div className="adm-theme-switch" role="group" aria-label={locale === "vi" ? "Giao diện sáng tối" : "Color theme"}>
                <button
                  type="button"
                  aria-label="Light theme"
                  aria-pressed={theme === "light"}
                  onClick={() => applyTheme("light")}
                  data-tip={locale === "vi" ? "Giao diện sáng" : "Light mode"}
                >
                  <Sun size={14} strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  aria-label="Dark theme"
                  aria-pressed={theme === "dark"}
                  onClick={() => applyTheme("dark")}
                  data-tip={locale === "vi" ? "Giao diện tối" : "Dark mode"}
                >
                  <Moon size={14} strokeWidth={1.6} />
                </button>
              </div>

              <button
                type="button"
                className="adm-pill"
                style={{ borderRadius: 999, padding: "0 11px" }}
                onClick={() => void setLocale(locale === "vi" ? "en" : "vi")}
                data-tip={locale === "vi" ? "Chuyển ngôn ngữ giao diện" : "Switch interface language"}
              >
                {locale.toUpperCase()}
              </button>

              {/* Admin identity pill with session idle tooltip */}
              <div
                className="hidden sm:flex items-center gap-2 rounded-full border py-1 pl-1.5 pr-3"
                style={{ borderColor: "var(--adm-line)", background: "var(--adm-card)" }}
                data-tip={`${me.roles[0]} · Idle ${durationMinSec(idleLeftMs)}`}
              >
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold"
                  style={{
                    background: "color-mix(in srgb, var(--adm-accent) 16%, var(--adm-card))",
                    color: "var(--adm-accent)",
                  }}
                  aria-hidden="true"
                >
                  {adminInitials}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="max-w-[120px] truncate text-[12.5px] font-semibold">
                    {adminDisplayName}
                  </div>
                  <div className="adm-tnum flex items-center gap-1 text-[11px]" style={{ color: "var(--adm-muted)" }}>
                    <span className="adm-live-dot" style={{ width: 6, height: 6 }} />
                    <span>{locale === "vi" ? "Quản trị viên" : "Administrator"}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Grouped 3-Column Navigation Menu Grid (layout.md — never sideways-scrolling tab bar!) */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
            <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
            <div
              className="relative mx-3 mt-16 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border p-3.5 space-y-3"
              style={{ background: "var(--adm-card)", borderColor: "var(--adm-line)", boxShadow: "var(--adm-shadow-pop)" }}
            >
              {visibleGroups.map(group => (
                <div key={group.id} className="space-y-1.5">
                  {(group.labelVi || group.labelEn) && (
                    <div
                      className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                      style={{ color: "var(--adm-muted)" }}
                    >
                      {locale === "vi" ? group.labelVi : group.labelEn}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1.5">
                    {group.items.map(item => {
                      const active = item.id === activeSection;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateSection(item.id)}
                          className="flex flex-col items-center justify-center gap-1.5 rounded-xl p-2.5 text-center text-[12px]"
                          style={{
                            background: active ? "color-mix(in srgb, var(--adm-accent) 12%, var(--adm-card))" : "var(--adm-soft)",
                            color: active ? "var(--adm-accent)" : "var(--adm-ink)",
                            fontWeight: active ? 600 : 500,
                          }}
                        >
                          {item.icon}
                          <span className="line-clamp-1">{locale === "vi" ? item.vi : item.en}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between border-t pt-2.5 text-[12px]" style={{ borderColor: "var(--adm-line)" }}>
                <Link href="/" className="adm-btn-ghost" onClick={() => setMenuOpen(false)}>
                  <span className="[&_svg]:h-4 [&_svg]:w-auto" aria-hidden="true">
                    <BrandMark />
                  </span>
                  <span>KaZhen</span>
                </Link>
                <button type="button" className="adm-btn-ghost" onClick={() => void logoutConsole()}>
                  <LogOut size={13} /> {locale === "vi" ? "Đăng xuất" : "Logout"}
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1380px] min-[112.5rem]:max-w-[1640px] flex-1 px-4 py-5 sm:px-6 space-y-4">
          {/* Single page-level error note (components.md) */}
          {pageError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-[13px]"
              style={{
                borderColor: "color-mix(in srgb, var(--adm-down) 35%, transparent)",
                background: "color-mix(in srgb, var(--adm-down) 8%, transparent)",
                color: "var(--adm-down)",
              }}
            >
              <span>{pageError}</span>
              <button type="button" className="underline text-[12px]" onClick={() => setPageError("")}>
                {locale === "vi" ? "Đóng" : "Dismiss"}
              </button>
            </div>
          )}

          {activeSection === "overview" && <OverviewSection {...sharedProps} />}
          {activeSection === "users" && <UsersSection {...sharedProps} />}
          {activeSection === "teacher-applications" && <TeacherAppsSection {...sharedProps} />}
          {activeSection === "classes" && <ClassesSection {...sharedProps} />}
          {activeSection === "lessons" && <LessonsSection {...sharedProps} />}
          {activeSection === "media" && <MediaSection {...sharedProps} />}
          {activeSection === "ai" && <AiSection {...sharedProps} />}
          {activeSection === "payments" && <PaymentsSection {...sharedProps} />}
          {activeSection === "refunds" && <RefundsSection {...sharedProps} />}
          {activeSection === "notifications" && <NotificationsSection {...sharedProps} />}
          {activeSection === "ops" && <OpsSection {...sharedProps} />}
          {activeSection === "security" && <SecuritySection {...sharedProps} />}
          {activeSection === "audit" && <AuditSection {...sharedProps} />}
          {activeSection === "admins" && <AdminsSection {...sharedProps} />}
          {activeSection === "settings" && <SettingsSection {...sharedProps} />}
        </main>
      </div>

      {/* Global L2 Mutation Modal & L3 Action Intent 2-Step Modal */}
      <MutationDialog request={mutationReq} onClose={() => setMutationReq(null)} locale={locale} />
      <ActionIntentDialog
        draft={intentDraft}
        getToken={getToken}
        mutate={mutate}
        exportExcel={exportExcel}
        onClose={() => setIntentDraft(null)}
        onToast={showToast}
        locale={locale}
      />

      {/* 1-line action confirmation toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-xl px-4 py-2.5 text-[13px] font-medium"
          style={{ background: "var(--adm-tip)", color: "var(--adm-tip-ink)", boxShadow: "var(--adm-shadow-pop)" }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
