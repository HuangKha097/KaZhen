"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { enUS, viVN } from "@clerk/localizations";
import { MotionConfig } from "motion/react";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { requestApiData } from "./api-response";
import type { Entitlement } from "./ui/chat-api";
import type { PdfCreditEntitlement } from "./_pdf-review/pdf-review-api";

export type Locale = "vi" | "en";
export type PublicRestriction = { type: string; expiresAt: string | null };
type Profile = { clerkUserId: string; displayName: string; phoneNumber?: string | null; role: "student" | "teacher"; locale: Locale; status: "active"; canReviewTeachers?: boolean; hasAdminAccess?: boolean };
type State = "loading" | "ready" | "error";
const UiContext = createContext<{
  locale: Locale; t: (vi: string, en: string) => string; setLocale: (locale: Locale) => Promise<void>;
  profile: Profile | null; restrictions: PublicRestriction[]; entitlement: Entitlement | null; state: State; saving: boolean; saveError: boolean; retry: () => void;
  pdfCredits: PdfCreditEntitlement | null; creditError: boolean; refreshCredits: () => void;
  updateTutorCredits: (value: Entitlement) => void; updatePdfCredits: (value: PdfCreditEntitlement) => void;
} | null>(null);

function remember(locale: Locale) {
  document.documentElement.lang = locale;
  document.cookie = `kazhen-locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}

export function AppProviders({ initialLocale, children }: { initialLocale: Locale; children: ReactNode }) {
  const [locale, setLocale] = useState(initialLocale);
  return <ClerkProvider appearance={{ variables: { colorPrimary: "#B75022", colorBackground: "#ffffff", borderRadius: "1rem", fontFamily: "var(--font-sans)" } }} localization={locale === "vi" ? viVN : enUS} signInUrl="/sign-in" signUpUrl="/sign-up" signInFallbackRedirectUrl="/profile" signUpFallbackRedirectUrl="/profile">
    <MotionConfig reducedMotion="user"><UiProvider initialLocale={initialLocale} onLocaleChange={setLocale}>{children}</UiProvider></MotionConfig>
  </ClerkProvider>;
}

function UiProvider({ initialLocale, children, onLocaleChange }: { initialLocale: Locale; children: ReactNode; onLocaleChange: (locale: Locale) => void }) {
  const { getToken, userId, isLoaded } = useAuth();
  const pathname = usePathname();
  const [locale, updateLocale] = useState(initialLocale);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [restrictions, setRestrictions] = useState<PublicRestriction[]>([]);
  const [membership, setMembership] = useState<{ owner: string; entitlement: Entitlement; pdf: PdfCreditEntitlement | null } | null>(null);
  const [creditErrorOwner, setCreditErrorOwner] = useState<string>();
  const [creditAttempt, setCreditAttempt] = useState(0);
  const creditRevision = useRef({ tutor: 0, pdf: 0 });
  const [state, setState] = useState<State>("loading");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const identity = useRef(userId);
  identity.current = userId;
  const saveLock = useRef(false);
  const t = useCallback((vi: string, en: string) => locale === "vi" ? vi : en, [locale]);
  const refreshCredits = useCallback(() => { setCreditAttempt(value => value + 1); }, []);
  const updateTutorCredits = useCallback((entitlement: Entitlement) => {
    if (!userId || identity.current !== userId) return;
    creditRevision.current.tutor++;
    setMembership(current => ({ owner: userId, entitlement, pdf: current?.owner === userId ? current.pdf : null }));
  }, [userId]);
  const updatePdfCredits = useCallback((pdf: PdfCreditEntitlement) => {
    if (!userId || identity.current !== userId) return;
    creditRevision.current.pdf++;
    setMembership(current => current?.owner === userId ? { ...current, pdf } : current);
  }, [userId]);
  useEffect(() => onLocaleChange(locale), [locale, onLocaleChange]);

  const request = useCallback(async (signal: AbortSignal, nextLocale?: Locale) => {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (!base) throw new Error("API unavailable");
    const token = await Promise.race([
      getToken(),
      new Promise<never>((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("Session timeout")), { once: true });
      }),
    ]);
    signal.throwIfAborted();
    if (!token) throw new Error("Session expired");
    const response = await fetch(`${base}/me`, {
      method: nextLocale ? "PATCH" : "GET", cache: "no-store", signal,
      headers: { Authorization: `Bearer ${token}`, ...(nextLocale ? { "Content-Type": "application/json" } : {}) },
      ...(nextLocale ? { body: JSON.stringify({ locale: nextLocale }) } : {}),
    });
    const body = await response.json();
    const user = body.data?.user as Profile | undefined;
    const activeRestrictions = Array.isArray(body.data?.restrictions) ? (body.data.restrictions as PublicRestriction[]) : [];
    if (!response.ok || !user || user.clerkUserId !== userId || user.status !== "active" ||
      !["student", "teacher"].includes(user.role) || !["vi", "en"].includes(user.locale) ||
      (nextLocale && user.locale !== nextLocale)) throw new Error("Profile unavailable");
    return { user, restrictions: activeRestrictions };
  }, [getToken, userId]);

  useEffect(() => {
    if (isLoaded) return;
    const timeout = setTimeout(() => setAuthTimedOut(true), 15000);
    return () => clearTimeout(timeout);
  }, [isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;
    setProfile(null); setRestrictions([]); setSaveError(false);
    if (!userId) { setState("ready"); return; }
    let active = true;
    const controller = new AbortController();
    setState("loading");
    const timeout = setTimeout(() => { controller.abort(); if (active) setState("error"); }, 15000);
    void request(controller.signal).then(({ user, restrictions: nextRestrictions }) => {
      if (active && !controller.signal.aborted) {
        setProfile(user); setRestrictions(nextRestrictions); updateLocale(user.locale); remember(user.locale); setState("ready");
      }
    }).catch(() => { if (active) setState("error"); }).finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [isLoaded, userId, request, attempt]);

  useEffect(() => {
    if (!isLoaded || !userId || state !== "ready") return;
    let controller: AbortController | undefined;
    const refresh = (refreshRole: boolean) => {
      if (document.visibilityState !== "visible" || controller) return;
      const reading = new AbortController();
      controller = reading;
      const signal = AbortSignal.any([reading.signal, AbortSignal.timeout(10_000)]);
      const roleCheck = refreshRole ? request(signal).then(({ user, restrictions: nextRestrictions }) => {
        if (!reading.signal.aborted && identity.current === userId) {
          setRestrictions(nextRestrictions);
          setProfile(current =>
            current && (user.role !== current.role || user.canReviewTeachers !== current.canReviewTeachers || user.hasAdminAccess !== current.hasAdminAccess) ? user : current);
        }
      }) : undefined;
      const { tutor, pdf } = creditRevision.current;
      const planCheck = requestApiData<Entitlement & { pdf: PdfCreditEntitlement | null }>(getToken, "/chat/entitlement", { signal }).then(({ pdf: pdfBalance, ...entitlement }) => {
        if (signal.aborted || identity.current !== userId) return;
        setCreditErrorOwner(undefined);
        setMembership(current => ({ owner: userId,
          entitlement: tutor !== creditRevision.current.tutor && current?.owner === userId ? current.entitlement : entitlement,
          pdf: pdf !== creditRevision.current.pdf && current?.owner === userId ? current.pdf : pdfBalance ?? null,
        }));
      }).catch(() => {
        if (!reading.signal.aborted && identity.current === userId) setCreditErrorOwner(userId);
      });
      void Promise.allSettled([roleCheck, planCheck]).finally(() => { if (controller === reading) controller = undefined; });
    };
    const refreshAccount = () => refresh(true);
    refresh(false);
    window.addEventListener("focus", refreshAccount);
    document.addEventListener("visibilitychange", refreshAccount);
    const timer = setInterval(refreshAccount, 60_000);
    return () => { controller?.abort(); clearInterval(timer); window.removeEventListener("focus", refreshAccount);
      document.removeEventListener("visibilitychange", refreshAccount); };
  }, [creditAttempt, getToken, isLoaded, pathname, request, state, userId]);

  async function setLocale(next: Locale) {
    if (saveLock.current || state !== "ready") return;
    setSaveError(false);
    if (!userId) { updateLocale(next); remember(next); return; }
    saveLock.current = true; setSaving(true);
    const owner = userId;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const { user, restrictions: nextRestrictions } = await request(controller.signal, next);
      if (identity.current === owner && !controller.signal.aborted) {
        setProfile(user); setRestrictions(nextRestrictions); updateLocale(user.locale); remember(user.locale);
      }
    } catch { if (identity.current === owner) setSaveError(true); }
    finally { clearTimeout(timeout); saveLock.current = false; setSaving(false); }
  }

  return <UiContext.Provider value={{ locale, t, setLocale,
    profile: profile?.clerkUserId === userId ? profile : null,
    restrictions: profile?.clerkUserId === userId ? restrictions : [],
    entitlement: membership && membership.owner === userId ? membership.entitlement : null,
    pdfCredits: membership && membership.owner === userId ? membership.pdf : null,
    creditError: Boolean(userId && creditErrorOwner === userId), refreshCredits, updateTutorCredits, updatePdfCredits,
    state: !isLoaded ? (authTimedOut ? "error" : "loading") : (userId && profile?.clerkUserId !== userId && state === "ready") ? "loading" : state,
    saving, saveError, retry: () => { if (!isLoaded) location.reload(); else setAttempt(value => value + 1); } }}>{children}</UiContext.Provider>;
}

export function useUi() {
  const value = useContext(UiContext);
  if (!value) throw new Error("UiProvider is required");
  return value;
}
