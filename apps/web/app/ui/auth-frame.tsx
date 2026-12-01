"use client";

import { AppIcon } from "./app-icon";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useUi } from "../ui-provider";
import { BrandMark } from "./navigation-icon";
import { useReducedMotion } from "motion/react";
import ShapeGrid from "./react-bits/ShapeGrid";
import { AuthSlogan } from "./auth-slogan";

export function AuthFrame({ children }: { children: ReactNode }) {
  const { t } = useUi();
  const reduced = useReducedMotion();
  return <div className="auth-scene">
    <div className="auth-grid-background" aria-hidden="true"><ShapeGrid direction="diagonal" speed={0.22} squareSize={56} borderColor="rgba(183, 80, 34, 0.055)" hoverFillColor="#FFE5CF" fadeColor="#FFFEFD" animated={!reduced} /></div>
    <main className="auth-frame">
    <div className="auth-story">
      <div className="auth-story-links">
      <Link href="/" className="workspace-brand"><BrandMark /><span>KaZhen</span></Link>
      <Link className="workspace-back" href="/"><AppIcon name="back" size={16} /> {t("Về bài học", "Back to lessons")}</Link>
      </div>
      <AuthSlogan />
      <Image src="/images/mo-kem/study-book.png" width={768} height={432} alt="" className="auth-illustration" />
    </div>
    <div className="auth-form">{children}</div>
    </main>
  </div>;
}
