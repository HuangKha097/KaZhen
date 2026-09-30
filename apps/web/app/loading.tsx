"use client";
import { useUi } from "./ui-provider";

export default function Loading() {
  const { t } = useUi();
  return <main className="mx-auto max-w-7xl p-8"><p role="status" className="rounded-2xl bg-white p-6">{t("Đang tải…", "Loading…")}</p></main>;
}
