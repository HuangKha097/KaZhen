import type { SVGProps } from "react";

type Name = "book" | "classes" | "profile" | "audio" | "calendar" | "search" | "arrow" | "filter" | "info" | "sparkles" | "logout" | "edit";

export function NavigationIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: Name }) {
  const paths: Record<Name, React.ReactNode> = {
    book: <><path d="M12 5.5C9 3.6 5.7 3.1 2.5 4v15c3.2-.9 6.5-.4 9.5 1.5 3-1.9 6.3-2.4 9.5-1.5V4c-3.2-.9-6.5-.4-9.5 1.5Z" /><path d="M12 5.5v15" /></>,
    classes: <><circle cx="9" cy="7" r="3" /><path d="M2 20v-2c0-3 3-5 7-5s7 2 7 5v2ZM17 4a3 3 0 0 1 0 6M18 13c3 .5 4 2.5 4 5v2" /></>,
    profile: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 6 0 0 1 16 0v2Z" /></>,
    audio: <><path d="M3 14v-3a9 9 0 0 1 18 0v3" /><rect x="2" y="12" width="5" height="9" rx="2" /><rect x="17" y="12" width="5" height="9" rx="2" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-14 5h3m4 0h3" /></>,
    search: <><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></>,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    filter: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--color-surface)" /><circle cx="15" cy="17" r="2" fill="var(--color-surface)" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v.2" /></>,
    sparkles: <><path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3Z" /><path d="M20 2v4m-2-2h4" /></>,
    logout: <><path d="M10 4H4v16h6m4-12 4 4-4 4m-6-4h13" /></>,
    edit: <><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></>,
  };
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

export function BrandMark() {
  return <svg width="34" height="36" viewBox="0 0 34 36" fill="none" aria-hidden="true"><path d="M3 4c4-1 9 2 13 6v22C12 28 7 26 3 26V4Z" fill="#EA824A" /><path d="M31 4c-4-1-9 2-13 6v22c4-4 9-6 13-6V4Z" fill="#D2602C" /><path d="M16 10v22M18 10v22" stroke="#FFF8F2" strokeWidth="1.3" /></svg>;
}
