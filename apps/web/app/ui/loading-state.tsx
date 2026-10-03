"use client";

import type { FC } from "react";

interface LoadingStateProps {
  label: string;
  scope?: "page" | "section" | "action" | "cards";
  /** Only supply progress measured by the operation itself. */
  value?: number;
  max?: number;
}

export const LoadingState: FC<LoadingStateProps> = ({ label, scope = "section", value, max }) => {
  const determinate = Number.isFinite(value) && Number.isFinite(max) && max! > 0;
  const progress = determinate ? Math.min(max!, Math.max(0, value!)) : undefined;

  if (scope === "cards") {
    return (
      <div className="loading-state loading-state--cards space-y-4" role="status" aria-busy="true">
        <div className="flex items-center gap-2.5 text-xs font-medium text-ink-muted">
          <span className="loading-spinner size-3.5 text-forest" aria-hidden="true" />
          <span>{label}</span>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="min-w-0 flex flex-col justify-between rounded-2xl border border-line/80 bg-white p-5 shadow-xs animate-pulse"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="h-5 w-20 rounded-full bg-lavender/80" />
                  <div className="h-4 w-14 rounded-md bg-lavender/50" />
                </div>
                <div className="h-6 w-3/4 rounded-lg bg-lavender/90 mb-2.5" />
                <div className="h-4 w-full rounded-md bg-lavender/40 mb-1.5" />
                <div className="h-4 w-2/3 rounded-md bg-lavender/40" />
              </div>
              <div className="mt-6 pt-4 border-t border-line/60 flex items-center justify-between gap-3">
                <div className="h-4 w-24 rounded-md bg-lavender/50" />
                <div className="h-8 w-28 rounded-xl bg-forest/20" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <span className={`loading-state loading-state--${scope}`} role="status" aria-busy="true">
      <span className="flex items-center gap-3">
        <span className="loading-spinner" aria-hidden="true" />
        <span>{label}{determinate && <span className="ml-2 tabular-nums">{progress}/{max}</span>}</span>
      </span>
      {determinate ? (
        <progress className="mt-3 w-full accent-forest" value={progress} max={max} aria-label={label} />
      ) : scope !== "action" ? (
        <span className="loading-skeleton" aria-hidden="true"><span /><span /><span /></span>
      ) : null}
    </span>
  );
};

export default LoadingState;
