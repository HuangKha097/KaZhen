import {
  ArrowRight, BookOpen, CalendarDays, Headphones, History, Info, LayoutGrid, LogOut, Pencil,
  Search, Shield, SlidersHorizontal, Sparkles, UserRound, Users, type LucideProps,
} from "lucide-react";

const icons = {
  book: BookOpen, classes: Users, profile: UserRound, audio: Headphones,
  calendar: CalendarDays, search: Search, arrow: ArrowRight, filter: SlidersHorizontal,
  info: Info, sparkles: Sparkles, logout: LogOut, edit: Pencil, grid: LayoutGrid, history: History, shield: Shield,
} as const;

export function NavigationIcon({ name, ...props }: LucideProps & { name: keyof typeof icons }) {
  const Icon = icons[name];
  return <Icon strokeWidth={1.7} aria-hidden="true" {...props} />;
}

export function BrandMark() {
  return <svg width="34" height="36" viewBox="0 0 34 36" fill="none" aria-hidden="true"><path d="M3 4c4-1 9 2 13 6v22C12 28 7 26 3 26V4Z" fill="#EA824A" /><path d="M31 4c-4-1-9 2-13 6v22c4-4 9-6 13-6V4Z" fill="#D2602C" /><path d="M16 10v22M18 10v22" stroke="#FFF8F2" strokeWidth="1.3" /></svg>;
}
