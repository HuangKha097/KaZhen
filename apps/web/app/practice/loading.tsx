"use client";

import { PracticeSkeleton } from "../ui/workspace-skeletons";
import { useUi } from "../ui-provider";

export default function Loading() {
  const { t } = useUi();
  return (
    <main className="practice-page">
      <PracticeSkeleton label={t("Đang mở bài luyện tập…", "Opening practice…")} />
    </main>
  );
}
