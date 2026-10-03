"use client";

import { useRouter } from "next/navigation";
import { LessonReaderView } from "../../student-lessons";

export function LessonDetailPageClient({ lessonId }: { lessonId: string }) {
  const router = useRouter();

  return (
      <LessonReaderView
        lessonId={lessonId}
        onBack={() => {
          router.push("/#lessons");
        }}
      />
  );
}
