"use client";

import { useAuth } from "@clerk/nextjs";
import { LessonReaderSkeleton } from "../../ui/workspace-skeletons";
import { useUi } from "../../ui-provider";

export default function Loading() {
  const { t } = useUi();
  const { userId } = useAuth();
  return <LessonReaderSkeleton label={t("Đang tải bài học…", "Loading lesson…")} guest={userId === null} />;
}
