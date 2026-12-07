import type { ReactNode } from "react";
import { ACTIVITY_KINDS, type ActivityKind } from "../activity-kinds";
import type { StudentProgress } from "../practice-api";
import { AppIcon } from "../ui/app-icon";
import { SkeletonBlock } from "../ui/loading-state";
import { useUi } from "../ui-provider";
import { PracticeThinking, type usePracticeMascot } from "./practice-mascot";
import styles from "./practice-flow.module.css";

type TutorPosition = { attemptId: string; unitId?: string };

function PracticeLayout({ top, children, footer, wide, returning, tutor }: { top: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; returning?: boolean; tutor?: TutorPosition }) {
  return <div className={styles.frame} data-interactive-practice data-mascot-returning={returning || undefined}
    data-tutor-attempt={tutor?.attemptId} data-tutor-unit={tutor?.unitId}>
    <div className={styles.top}>{top}</div>
    <div className={styles.stage}><div className={`${styles.content} ${wide ? styles.wide : ""}`}>{children}</div></div>
    {footer && <div className={styles.footer}><div className={styles.footerInner}>{footer}</div></div>}
  </div>;
}

function PracticeExit({ onExit }: { onExit: () => void }) {
  const { t } = useUi();
  return <button type="button" className={styles.exit} onClick={onExit} aria-label={t("Quay lại bài học", "Back to lesson")}>
    <AppIcon name="close" size={21} />
  </button>;
}

export function PracticeFrame({ onExit, done, total, metrics, score, children, footer, wide, mascot, tutor }: {
  onExit: () => void; done: number; total: number; metrics: StudentProgress | null;
  score?: number; children: ReactNode; footer?: ReactNode; wide?: boolean;
  mascot?: Pick<ReturnType<typeof usePracticeMascot>, "interlude" | "preload" | "returning">;
  tutor?: TutorPosition;
}) {
  const { t } = useUi();
  if (mascot?.interlude) return mascot.interlude;
  const points = score !== undefined ? `${score} / 100` : typeof metrics?.totalXp === "number" ? `${metrics.totalXp} XP` : null;
  return <PracticeLayout wide={wide} footer={footer} returning={mascot?.returning} tutor={tutor} top={<>
      <PracticeExit onExit={onExit} />
      <progress className={styles.progress} value={done} max={total || 1} aria-label={t("Tiến độ luyện tập", "Practice progress")} />
      {(metrics || points) && <div className={styles.metrics}>
        {metrics && <span className={styles.streak} aria-label={t(`Chuỗi học ${metrics.currentStreak} ngày`, `${metrics.currentStreak}-day streak`)}>
          <AppIcon name="streak" size={19} animated />{metrics.currentStreak} {t("ngày", metrics.currentStreak === 1 ? "day" : "days")}
        </span>}
        {points && <span className={styles.xp} aria-label={score === undefined ? undefined : t(`Điểm ${score} trên 100`, `Score ${score} out of 100`)}><AppIcon name="xp" size={18} animated />{points}</span>}
      </div>}
  </>}>{mascot?.preload}{children}</PracticeLayout>;
}

export function PracticeSkeleton({ type, onExit }: { type?: ActivityKind; onExit?: () => void }) {
  const { t } = useUi();
  const rows = Array.from({ length: 4 }, (_, index) => <div className={styles.pair} key={index}>
    <SkeletonBlock className={`${styles.placeholder} ${styles.pairKey} rounded-lg`} />
    <SkeletonBlock className={`${styles.placeholder} h-3 ${index % 2 ? "w-2/3" : "w-1/2"} rounded-full`} />
  </div>);
  const footer = <>
    <div className={styles.hint} aria-hidden="true">
      <SkeletonBlock className={`${styles.placeholder} ${styles.hintIcon} rounded-full`} />
      <div className={styles.group}>
        <SkeletonBlock className={`${styles.placeholder} h-3 w-28 rounded-full`} />
        <SkeletonBlock className={`${styles.placeholder} h-2.5 w-40 rounded-full`} />
      </div>
    </div>
    {type !== "matching" && type !== "flashcard" && <div className={styles.actions} aria-hidden="true">
      <SkeletonBlock className={`${styles.placeholder} h-11 w-20 rounded-xl`} />
      <SkeletonBlock className={`${styles.placeholder} h-11 w-32 rounded-xl`} />
    </div>}
  </>;

  return <PracticeLayout wide={type === "matching" || type === "sentence_order"} footer={footer} top={<>
    {onExit ? <PracticeExit onExit={onExit} /> : <span className={styles.exit} aria-hidden="true">
      <SkeletonBlock className={`${styles.placeholder} size-5 rounded-md`} />
    </span>}
    <SkeletonBlock className={`${styles.progress} rounded-full`} />
    <div className={styles.metrics} aria-hidden="true">
      <SkeletonBlock className={`${styles.metricsPlaceholder} ${styles.streak} h-7 w-17 rounded-full`} />
      <SkeletonBlock className={`${styles.metricsPlaceholder} ${styles.xp} h-7 w-17 rounded-full`} />
    </div>
  </>}>
    <p className="sr-only" role="status">{t("Đang mở bài luyện tập…", "Opening practice…")}</p>
    <div className={styles.heading} aria-hidden="true">
      <span className={styles.headingIcon}><SkeletonBlock className={`${styles.placeholder} size-5 rounded-md`} /></span>
      <div className={`${styles.headingCopy} ${styles.group}`}>
        <SkeletonBlock className={`${styles.placeholder} h-3 w-24 rounded-full`} />
        <SkeletonBlock className={`${styles.placeholder} h-6 w-44 max-w-full rounded-lg`} />
      </div>
    </div>
    <div className={styles.group} aria-hidden="true">
      {type === "matching" ? <div className={styles.matching}>
        <div className={styles.group}>{rows}</div><div className={styles.group}>{rows}</div>
      </div> : type === "flashcard" ? <>
        <div className={styles.flashcard}><SkeletonBlock className={`${styles.placeholder} h-10 w-24 rounded-lg`} /></div>
        <div className={styles.ratings}>
          <SkeletonBlock className={`${styles.placeholder} h-11 rounded-xl`} />
          <SkeletonBlock className={`${styles.placeholder} h-11 rounded-xl`} />
        </div>
      </> : type === "dictation" ? <>
        <div className={`${styles.panel} ${styles.audio}`}><SkeletonBlock className={`${styles.placeholder} h-11 w-36 rounded-xl`} /></div>
        <div className={`${styles.panel} ${styles.input}`}><SkeletonBlock className={`${styles.placeholder} h-3 w-2/3 rounded-full`} /></div>
      </> : <>
        <div className={`${styles.panel} ${styles.group}`}>
          <SkeletonBlock className={`${styles.placeholder} h-4 w-5/6 rounded-lg`} />
          <SkeletonBlock className={`${styles.placeholder} h-4 w-1/2 rounded-lg`} />
        </div>
        {type === "sentence_order" ? <>
          <div className={`${styles.panel} ${styles.tray}`} />
          <div className={styles.tileRow}>{[0, 1, 2, 3].map(index => <SkeletonBlock key={index} className={`${styles.placeholder} h-11 w-13 rounded-xl`} />)}</div>
        </> : rows}
      </>}
    </div>
  </PracticeLayout>;
}

export function ExerciseHeading({ type, title, detail, action, thinking }: {
  type: ActivityKind; title: string; detail?: string; action?: ReactNode; thinking?: boolean;
}) {
  const { t } = useUi();
  const kind = ACTIVITY_KINDS[type];
  return <header className={styles.heading}>
    <span className={styles.headingIcon}><AppIcon name={kind.icon} size={23} /></span>
    <div className={styles.headingCopy}>
      <p className={styles.eyebrow}>{t(kind.vi, kind.en)}{detail && ` · ${detail}`}</p>
      <div className={styles.promptWithMascot}>
        <h1>{title}</h1>
        {thinking !== undefined && <PracticeThinking active={thinking} />}
      </div>
    </div>
    {action && <div className={styles.headingAction}>{action}</div>}
  </header>;
}

export function ExerciseFooter({ title, text, tone, children }: {
  title: string; text?: string; tone?: "correct" | "incorrect"; children?: ReactNode;
}) {
  return <>
    <div className={styles.hint} role="status" data-tone={tone}>
      <span className={styles.hintIcon}><AppIcon name={tone === "correct" ? "check" : tone === "incorrect" ? "close" : "idea"} size={20} /></span>
      <div><strong>{title}</strong>{text && <p>{text}</p>}</div>
    </div>
    {children && <div className={styles.actions}>{children}</div>}
  </>;
}
