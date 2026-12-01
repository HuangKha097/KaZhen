import NextImage from "next/image";
import {
  Archive, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight,
  BookOpen, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  ClipboardList, Clock, Eye, FolderOpen, Globe2, GraduationCap, Headphones,
  Hourglass, House, Image, Info, Lightbulb, Lock, Medal, Menu, Mic, Pause, PenLine,
  Pencil, Play, Plus, Puzzle, RefreshCw, Rocket, ScrollText, Settings, ShieldCheck,
  Square, Star, Target, Trash2, TriangleAlert, Trophy, Unlock, Upload, UserRound, Users,
  Volume2, X,
} from "lucide-react";
import { appIconSources } from "./app-icon-assets";

const icons = {
  academy: GraduationCap, archive: Archive, book: BookOpen, calendar: CalendarDays,
  check: Check, clipboard: ClipboardList, clock: Clock, close: X, edit: Pencil,
  eye: Eye, globe: Globe2, headphones: Headphones, home: House, idea: Lightbulb,
  lock: Lock, menu: Menu, micro: Mic, next: ArrowRight, pause: Pause, play: Play,
  profile: UserRound, progress: ArrowDownUp, puzzle: Puzzle, refresh: RefreshCw,
  rocket: Rocket, scroll: ScrollText, settings: Settings, shield: ShieldCheck,
  speaker: Volume2, star: Star, target: Target, trophy: Trophy,
  unlock: Unlock, users: Users, writing: PenLine, warning: TriangleAlert,
  hourglass: Hourglass, medal: Medal, folder: FolderOpen, upload: Upload, image: Image, trash: Trash2,
  back: ArrowLeft, external: ArrowUpRight, stop: Square, info: Info, plus: Plus,
  down: ChevronDown, up: ChevronUp, previous: ChevronLeft, forward: ChevronRight,
} as const;

export type AppIconName = keyof typeof icons | "streak" | "xp";

const animations: Partial<Record<AppIconName, string>> = {
  streak: "anim-icon-streak",
  xp: "anim-icon-lightning",
  star: "anim-icon-star",
  trophy: "anim-icon-trophy",
};

export function AppIcon({ name, size = 24, alt, className = "", animated = false }: {
  name: AppIconName;
  size?: number;
  alt?: string;
  className?: string;
  animated?: boolean;
}) {
  const iconClass = `inline-block shrink-0 align-middle ${animated ? animations[name] ?? "" : ""} ${className}`;
  if (name === "streak" || name === "xp") {
    return <NextImage src={appIconSources[name]} width={size} height={size} alt={alt ?? ""}
      aria-hidden={alt ? undefined : true} draggable={false} className={`object-contain ${iconClass}`}
      style={{ width: size, height: size }} />;
  }
  const Icon = icons[name];
  return <Icon
    size={size}
    role={alt ? "img" : undefined}
    aria-label={alt || undefined}
    aria-hidden={alt ? undefined : true}
    className={iconClass}
  />;
}
