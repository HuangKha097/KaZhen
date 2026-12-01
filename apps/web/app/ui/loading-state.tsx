import type { ReactNode } from "react";

export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <span className={`skeleton-block ${className}`} aria-hidden="true" />;
}

export function SkeletonStatus({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

interface LoadingStateProps {
  label: string;
  scope?: "page" | "section" | "action";
}

export function LoadingState({ label, scope = "section" }: LoadingStateProps) {
  if (scope === "action") {
    return (
      <span className="loading-state--action" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        {label}
      </span>
    );
  }

  return (
    <div className={`loading-state loading-state--${scope}`} role="status">
      <span className="sr-only">{label}</span>
      <div className="loading-skeleton" aria-hidden="true">
        <SkeletonBlock className="h-5 w-2/5" />
        <SkeletonBlock className="h-3 w-full" />
        <SkeletonBlock className="h-3 w-3/4" />
        <SkeletonBlock className="h-3 w-1/2" />
      </div>
    </div>
  );
}
