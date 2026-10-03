"use client";

import type { FC } from "react";

interface LoadingStateProps {
  label: string;
  scope?: "page" | "section" | "action";
  /** Only supply progress measured by the operation itself. */
  value?: number;
  max?: number;
}

export const LoadingState: FC<LoadingStateProps> = ({ label, scope = "section", value, max }) => {
  const determinate = Number.isFinite(value) && Number.isFinite(max) && max! > 0;
  const progress = determinate ? Math.min(max!, Math.max(0, value!)) : undefined;
  return <span className={`loading-state loading-state--${scope}`} role="status" aria-busy="true">
    <span className="flex items-center gap-3">
      <span className="loading-spinner" aria-hidden="true" />
      <span>{label}{determinate && <span className="ml-2 tabular-nums">{progress}/{max}</span>}</span>
    </span>
    {determinate ? <progress className="mt-3 w-full accent-forest" value={progress} max={max} aria-label={label} />
      : scope !== "action" && <span className="loading-skeleton" aria-hidden="true"><span /><span /><span /></span>}
  </span>;
};

export default LoadingState;
