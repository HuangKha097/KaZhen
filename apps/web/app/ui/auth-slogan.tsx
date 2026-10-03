"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, useEffect, useState } from "react";
import { useUi } from "../ui-provider";
import { AUTH_LETTERING } from "./auth-lettering";

const SUBTITLES = [
  ["Mỗi ngày một chút, tiến bộ từng bước.", "A little every day, one step at a time."],
  ["Đọc, nghe và luyện tập theo nhịp của bạn.", "Read, listen and practise at your own pace."],
  ["Học cùng lớp, vui hơn mỗi ngày.", "Learn with your class, enjoy every day."],
] as const;

const Lettering = memo(function Lettering({ locale, animated, cycle }: { locale: "vi" | "en"; animated: boolean; cycle: number }) {
  const lettering = AUTH_LETTERING[locale];
  return <svg key={`${locale}-${animated ? cycle : "static"}`} aria-hidden="true" viewBox={lettering.viewBox} className="auth-lettering" data-writing-cycle={cycle}>
    {lettering.paths.map((d, character) => <motion.path key={character} d={d} fill="currentColor" stroke="currentColor" strokeWidth={0.7} strokeLinecap="round" strokeLinejoin="round"
      initial={animated ? { pathLength: 0, fillOpacity: 0 } : false}
      animate={animated ? { pathLength: [0, 1, 1], fillOpacity: [0, 0, 1] } : { pathLength: 1, fillOpacity: 1 }}
      transition={animated ? { duration: 0.18, times: [0, 0.65, 1], delay: character * 0.045, ease: "easeOut" } : { duration: 0 }} />)}
  </svg>;
});

export function AuthSlogan() {
  const { locale, t } = useUi();
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [subtitle, setSubtitle] = useState(0);
  const [writingCycle, setWritingCycle] = useState(0);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    if (reduced || !visible) return;
    const timer = window.setInterval(() => setSubtitle(value => (value + 1) % SUBTITLES.length), 4500);
    const writingTimer = window.setInterval(() => setWritingCycle(value => value + 1), 5500);
    return () => { window.clearInterval(timer); window.clearInterval(writingTimer); };
  }, [reduced, visible]);
  const animated = !reduced && visible;
  const index = reduced ? 0 : subtitle;
  return <div className="auth-slogan">
    <h1 className="auth-slogan-title">
      <span className="sr-only">{t("HỆ THỐNG LUYỆN TẬP TIẾNG TRUNG", "CHINESE PRACTICE PLATFORM")}</span>
      <Lettering locale={locale} animated={animated} cycle={writingCycle} />
    </h1>
    <div className="auth-subtitle" aria-live="off">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={`${locale}-${index}`} data-subtitle={index}
          initial={reduced ? false : { opacity: 0, rotateX: -70, y: 8 }}
          animate={{ opacity: 1, rotateX: 0, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, rotateX: 70, y: -8 }}
          transition={{ duration: reduced ? 0 : 0.26, ease: "easeOut" }}>{t(SUBTITLES[index][0], SUBTITLES[index][1])}</motion.p>
      </AnimatePresence>
    </div>
  </div>;
}
