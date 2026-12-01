"use client";

import { ProfileSkeleton } from "../ui/workspace-skeletons";
import { useUi } from "../ui-provider";

export default function Loading() {
  const { t } = useUi();
  return <ProfileSkeleton label={t("Đang tải hồ sơ…", "Loading profile…")} />;
}
