"use client";

import { useAnimate, useReducedMotion } from "motion/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";

const REVEAL_BLOCKS = ".surface, .lesson-card, .featured-lesson, .lesson-list-empty, .profile-hero-gradient, .teacher-panel:not([hidden]), .practice-question, .practice-feedback, .completion-confirmed";

/** Animate existing DOM without keying/remounting page content or form state. */
export function PageMotion({ children }: { children: ReactNode }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduced = useReducedMotion();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const teacherTab = pathname === "/teacher" ? searchParams.get("tab") : null;

  useEffect(() => {
    if (reduced || !scope.current) return;
    const animation = animate(scope.current, { opacity: [0.85, 1] }, { duration: 0.18 });
    return () => { animation.complete(); };
  }, [animate, pathname, teacherTab, reduced, scope]);

  useEffect(() => {
    if (reduced || !scope.current) return;
    const seen = new WeakSet<Element>();
    const reveal = (roots: Element[]) => {
      const candidates = new Set<HTMLElement>();
      for (const root of roots) {
        if (root.matches(REVEAL_BLOCKS)) candidates.add(root as HTMLElement);
        root.querySelectorAll<HTMLElement>(REVEAL_BLOCKS).forEach(node => candidates.add(node));
      }
      const blocks = [...candidates].filter(node => !seen.has(node) && node.getClientRects().length > 0);
      blocks.forEach(node => seen.add(node));
      const topLevel = blocks.filter(node => !blocks.some(parent => parent !== node && parent.contains(node)));
      if (topLevel.length) animate(topLevel, { opacity: [0.7, 1], y: [8, 0] }, {
        duration: 0.22, delay: index => Math.min(index * 0.025, 0.1), ease: "easeOut",
      });
    };
    reveal([scope.current]);
    const observer = new MutationObserver(records => {
      const added = records.flatMap(record => [...record.addedNodes].filter((node): node is Element => node instanceof Element));
      if (added.length) reveal(added);
    });
    observer.observe(scope.current, { childList: true, subtree: true });
    return () => { observer.disconnect(); };
  }, [animate, reduced, scope]);

  return <div className="page-motion" ref={scope}>{children}</div>;
}
