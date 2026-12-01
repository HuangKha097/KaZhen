"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { fetchAvailableLessons, formatLessonError, type Lesson } from "./lessons-api";
import { useUi } from "./ui-provider";

export type ReviewSkill = "listening" | "reading";

export function useClassReviewLessons(classId: string) {
  const { getToken } = useAuth();
  const { locale } = useUi();
  const [result, setResult] = useState<{ lessons: Lesson[] } | { error: { code: string; message: string } } | null>(null);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        controller.signal.throwIfAborted();
        if (!token) throw { code: "SESSION_EXPIRED", message: "" };
        const lessons = await fetchAvailableLessons(token, classId, true, controller.signal);
        if (!controller.signal.aborted) setResult({ lessons: lessons.filter(lesson => lesson.scope === "class" && lesson.classId === classId && lesson.reviewSkills?.length) });
      } catch (error) {
        if (controller.signal.aborted) return;
        const failure = error as { code?: string; message?: string };
        setResult({ error: { code: failure.code ?? "FETCH_FAILED", message: failure.message ?? "" } });
      }
    })();
    return () => controller.abort();
  }, [classId, getToken, attempt]);

  return {
    loading: result === null,
    lessons: result && "lessons" in result ? result.lessons : [],
    error: result && "error" in result ? formatLessonError(result.error.code, result.error.message, locale) : null,
    retry: () => { setResult(null); retry(value => value + 1); },
  };
}
