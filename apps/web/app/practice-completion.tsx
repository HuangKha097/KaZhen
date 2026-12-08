"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  completePracticeAttempt,
  fetchStudentProgress,
  formatPracticeError,
  generateOperationKey,
  type CompleteAttemptResponse,
  type PracticeAttempt,
  type StudentProgress,
} from "./practice-api";
import { KaZhenMascot } from "./mascot/kazhen-mascot";
import { useUi } from "./ui-provider";
import { AppIcon } from "./ui/app-icon";
import { CountUp } from "./ui/count-up";
import { setPendingReward } from "./ui/reward-celebration";

interface Props {
  attempt: PracticeAttempt;
  onExit: () => void;
  children: (result: CompleteAttemptResponse) => ReactNode;
}

export function PracticeResultMascot({ score }: { score: number }) {
  if (score <= 80) return null;
  // practice-streak.webp natively has loops=1 (1.73s) so it celebrates once without looping.
  return (
    <picture className="mascot mix-blend-multiply" style={{ width: 152, aspectRatio: 1 }} aria-hidden="true">
      <source media="(prefers-reduced-motion: reduce)" srcSet="/mascot/practice-streak-still.webp" />
      <img src="/mascot/practice-streak.webp" alt="" width={152} height={152} draggable={false} />
    </picture>
  );
}

export function PracticeCompletionGate({ attempt, onExit, children }: Props) {
  const { getToken, userId } = useAuth();
  const { t, locale } = useUi();
  const [result, setResult] = useState<CompleteAttemptResponse | null>(null);
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const autoConfirmedAttempt = useRef<string | null>(null);

  const confirm = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw { code: "SESSION_EXPIRED" };
      const keyName = `kazhen_completion_${userId}_${attempt.id}`;
      let operationKey = sessionStorage.getItem(keyName);
      if (!operationKey) {
        operationKey = generateOperationKey("complete");
        sessionStorage.setItem(keyName, operationKey);
      }
      const saved = await completePracticeAttempt(token, attempt.id, operationKey);
      if (saved.attempt.status !== "completed") throw new Error("Completion was not confirmed");
      setResult(saved);
      window.dispatchEvent(new Event("kazhen:practice-completed"));
      let studentProgress: StudentProgress | null = null;
      try {
        studentProgress = await fetchStudentProgress(token);
        setProgress(studentProgress);
        setProgressError(false);
      } catch {
        setProgressError(true);
      }

      const previousXp = Math.max(0, saved.totalXp - (saved.xpAwarded || 0));
      const newXp = saved.totalXp;
      const currentStreak = studentProgress?.currentStreak ?? 0;
      const previousStreak = (saved.isNewCompletion && currentStreak > 0) ? Math.max(0, currentStreak - 1) : currentStreak;
      const hasChanged = (saved.xpAwarded || 0) > 0 || currentStreak > previousStreak;

      if (hasChanged) {
        setPendingReward({
          previousXp,
          newXp,
          previousStreak,
          newStreak: currentStreak,
          xpAwarded: saved.xpAwarded || 0,
          hasChanged: true,
          timestamp: Date.now(),
        });
      }
    } catch (cause: any) {
      setError(formatPracticeError(cause?.code || "COMPLETE_FAILED", cause?.message, locale));
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }, [attempt.id, getToken, locale, userId]);

  useEffect(() => {
    if (autoConfirmedAttempt.current !== attempt.id) {
      autoConfirmedAttempt.current = attempt.id;
      void confirm();
    }
  }, [attempt.id, confirm]);

  const reloadProgress = async () => {
    try {
      const token = await getToken();
      if (!token) throw new Error("Session expired");
      setProgress(await fetchStudentProgress(token));
      setProgressError(false);
    } catch {
      setProgressError(true);
    }
  };

  if (!result) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 text-center shadow-card border border-line" aria-busy={busy}>
        {busy ? (
          <div role="status" className="grid justify-items-center gap-2 text-sm font-semibold text-ink-muted">
            <KaZhenMascot state="processing" size={112} />
            <p>{t("Đang ghi nhận kết quả…", "Saving your result…")}</p>
          </div>
        ) : <h2 className="text-lg font-bold text-ink">{t("Chưa xác nhận hoàn thành", "Completion not confirmed")}</h2>}
        <p role={error ? "alert" : undefined} className="mt-2 text-sm text-ink-muted">
          {error || t("Các câu trả lời đã lưu. Hãy thử ghi nhận kết quả để nhận XP.", "Your answers are saved. Retry completion to receive XP.")}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {!busy && <button type="button" className="primary active:scale-[0.98]" onClick={() => void confirm()}>{t("Thử ghi nhận lại", "Retry completion")}</button>}
          <button type="button" className="secondary active:scale-[0.98]" onClick={onExit}>{t("Quay lại bài học", "Back to lesson")}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="completion-confirmed rounded-2xl bg-white p-5 sm:p-6 shadow-card border border-line space-y-4" aria-label={t("XP và chuỗi học", "XP and streak")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-mint/25 border border-forest/20 p-3.5">
            <p className="text-[11px] font-semibold text-forest uppercase tracking-wider">{t("XP lượt này", "XP this attempt")}</p>
            <p className="flex items-center gap-2 text-xl font-extrabold text-forest mt-1">
              <span className="animate-bump inline-flex shrink-0 items-center justify-center">
                <AppIcon name="xp" size={24} animated />
              </span>
              <span>+<CountUp to={result.xpAwarded} from={0} duration={0.6} decimals={0} /> XP</span>
            </p>
          </div>
          <div className="rounded-xl bg-canvas border border-line p-3.5">
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">{t("Tổng XP", "Total XP")}</p>
            <p className="flex items-center gap-2 text-xl font-extrabold text-ink mt-1 tabular-nums">
              <span className="animate-bump inline-flex shrink-0 items-center justify-center" style={{ animationDelay: "150ms" }}>
                <AppIcon name="star" size={24} animated />
              </span>
              <span><CountUp to={result.totalXp} from={0} duration={0.75} decimals={0} /> XP</span>
            </p>
          </div>
          <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3.5">
            <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">{t("Chuỗi hiện tại", "Current streak")}</p>
            <p className="flex items-center gap-2 text-xl font-extrabold text-amber-800 mt-1">
              <span className="animate-bump inline-flex shrink-0 items-center justify-center" style={{ animationDelay: "300ms" }}>
                <AppIcon name="streak" size={24} animated />
              </span>
              <span>{progress ? <><CountUp to={progress.currentStreak} from={0} duration={0.6} decimals={0} /> {t("ngày", "days")}</> : "—"}</span>
            </p>
          </div>
        </div>
        {progress && (
          <p className="text-xs text-ink-muted leading-relaxed pt-1 border-t border-line/60">
            {progress.hasCompletedToday ? t("Đã luyện hôm nay (giờ Việt Nam)", "Practiced today (Vietnam time)") : t("Hôm nay cần luyện", "Practice today")} · {progress.weekProtectionUsed ? t(`Ngày bảo vệ tuần này: ${progress.weekProtectedDate}`, `Protected day this week: ${progress.weekProtectedDate}`) : t("Chưa dùng ngày bảo vệ tuần này", "Weekly protection unused")}
          </p>
        )}
        {progressError && <button type="button" className="secondary mt-2 text-xs active:scale-[0.98]" onClick={() => void reloadProgress()}>{t("Không tải được streak. Tải lại", "Could not load streak. Retry")}</button>}
      </section>
      {children(result)}
    </div>
  );
}
