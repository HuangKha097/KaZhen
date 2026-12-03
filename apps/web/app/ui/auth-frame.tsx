"use client";

import { AppIcon } from "./app-icon";
import { useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useUi } from "../ui-provider";
import { BrandMark } from "./navigation-icon";
import ShapeGrid from "./react-bits/ShapeGrid";
import { AuthSlogan } from "./auth-slogan";

const motionPreference = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(onChange: () => void) {
  const media = window.matchMedia(motionPreference);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function AuthFrame({ children }: { children: ReactNode }) {
  const { t } = useUi();
  const reduced = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(motionPreference).matches,
    () => false,
  );
  return <div className="auth-scene">
    <div className="auth-grid-background" aria-hidden="true"><ShapeGrid direction="diagonal" speed={0.24} squareSize={56} borderColor="rgba(183, 80, 34, 0.17)" fadeColor="#FFFEFD" animated={!reduced} /></div>
    <main className="auth-frame">
    <div className="auth-story">
      <div className="auth-story-links">
      <Link href="/" className="workspace-brand"><BrandMark /><span>KaZhen</span></Link>
      <Link className="workspace-back" href="/"><AppIcon name="back" size={16} /> {t("Về bài học", "Back to lessons")}</Link>
      </div>
      <AuthSlogan reduced={reduced} />
      <Image src="/images/mo-kem/study-book.png" width={768} height={432} alt="" className="auth-illustration" />
    </div>
    <div className="auth-form">{children}</div>
    </main>
  </div>;
}
