"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { LessonReaderView } from "../../student-lessons";
import { classroomHref } from "../../classroom-navigation";

export function LessonDetailPageClient({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const skill = searchParams.get("skill");
  const classId = searchParams.get("classId");
  const review = classId && (skill === "listening" || skill === "reading") ? { classId, skill } as const : undefined;

  return (
    <LessonReaderView
      lessonId={lessonId}
      review={review}
      onBack={() => router.push(review ? classroomHref(review.classId, "assignments", review.skill) : "/#lessons")}
    />
  );
}
