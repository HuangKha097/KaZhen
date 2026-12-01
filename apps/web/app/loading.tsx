"use client";
import { useUi } from "./ui-provider";
import { LoadingState } from "./ui/loading-state";

export default function Loading() {
  const { t } = useUi();
  return <LoadingState scope="page" label={t("Đang tải không gian học…", "Loading your workspace…")} />;
}
