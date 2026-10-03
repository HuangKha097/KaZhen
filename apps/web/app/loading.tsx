"use client";
import { useUi } from "./ui-provider";
import { LoadingState } from "./ui/loading-state";

export default function Loading() {
  const { t } = useUi();
  return <main className="mx-auto max-w-7xl p-4 sm:p-8"><LoadingState scope="page" label={t("Đang tải không gian học…", "Loading your workspace…")} /></main>;
}
