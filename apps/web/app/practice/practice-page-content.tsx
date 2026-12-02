"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { fetchStudentLessonDetail } from "../lessons-api";
import { MatchingPracticeView } from "../matching-practice";
import { fetchStudentProgress, getPracticeAttempt } from "../practice-api";
import { lessonHref, type ClassReviewRoute } from "../practice-route";
import { QuizPracticeView } from "../quiz-practice";
import { PracticeSkeleton } from "../ui/workspace-skeletons";
import { useUi } from "../ui-provider";

interface Props {
  activityId: string | null;
  lessonId: string | null;
  attemptId: string | null;
  review?: ClassReviewRoute;
}

type PracticeInfo = { type: "quiz" | "matching"; lessonTitle: string; lessonAudio?: string; readingText?: string; passScore?: number | null };

export function PracticePageContent({ activityId, lessonId, attemptId, review }: Props) {
  const router = useRouter();
  const { getToken, isLoaded, userId } = useAuth();
  const { t, state } = useUi();
  const [info, setInfo] = useState<PracticeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentStreak, setCurrentStreak] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const reviewClassId = review?.classId;
  const reviewSkill = review?.skill;
  const onStartNewAttempt = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("attemptId");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  useEffect(() => {
    if (!isLoaded || state !== "ready" || !userId) return;
    if (!activityId || !lessonId) {
      setError(t("Liên kết chưa đủ thông tin. Hãy mở bài luyện tập từ trang bài học.", "Open this practice activity from its lesson page."));
      return;
    }

    let active = true;
    setInfo(null);
    setError(null);
    setCurrentStreak(null);
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error(t("Phiên đăng nhập đã hết hạn.", "Session expired."));
        const lesson = await fetchStudentLessonDetail(token, lessonId);
        const activity = lesson.activities.find((item) => item.id === activityId);
        if (!activity || (activity.type !== "quiz" && activity.type !== "matching")) {
          throw new Error(t("Không tìm thấy hoạt động luyện tập trong bài học này.", "This practice activity was not found in the lesson."));
        }
        if (!attemptId && lesson.status === "archived") {
          throw new Error(t("Bài học đã lưu trữ và không mở lượt luyện tập mới.", "This lesson is archived and cannot start a new attempt."));
        }
        if (!attemptId && lesson.closesAt && Date.parse(lesson.closesAt) <= Date.now()) {
          throw new Error(t("Bài ôn đã đóng lượt luyện mới.", "This review is closed to new attempts."));
        }
        if (attemptId) {
          const saved = await getPracticeAttempt(token, attemptId);
          if (saved.attempt.activityId !== activityId || saved.attempt.lessonId !== lessonId ||
              saved.activity.type !== activity.type || saved.contentRestricted) {
            throw new Error(t("Lượt luyện tập không khớp hoặc bạn không còn quyền xem nội dung.", "Attempt does not match or you no longer have access to its content."));
          }
        }
        if (active) {
          const reviewContent = !attemptId && lesson.scope === "class" && lesson.classId === reviewClassId
            ? lesson.version?.content
            : undefined;
          setInfo({
            type: activity.type,
            lessonTitle: lesson.title,
            passScore: lesson.passScore,
            lessonAudio: reviewSkill === "listening" ? reviewContent?.audioAssetId ?? undefined : undefined,
            readingText: activity.readingText || (reviewSkill === "reading" ? reviewContent?.text : undefined),
          });
          void fetchStudentProgress(token)
            .then((progress) => { if (active) setCurrentStreak(progress.currentStreak); })
            .catch(() => { /* The practice screen remains available without this optional metric. */ });
        }
      } catch (cause: unknown) {
        if (active) {
          const message = cause instanceof Error ? cause.message : null;
          setError(message || t("Không thể mở bài luyện tập. Kiểm tra quyền truy cập và thử lại.", "Unable to open practice. Check your access and try again."));
        }
      }
    })();
    return () => { active = false; };
  }, [activityId, attemptId, getToken, isLoaded, lessonId, retry, reviewClassId, reviewSkill, state, t, userId]);

  const backHref = lessonId ? `${lessonHref(lessonId)}${review ? `?${new URLSearchParams(review)}` : ""}` : "/";
  if (state === "error") {
    return <div className="rounded-2xl bg-white p-8 shadow-card" role="alert">{t("Không thể xác nhận hồ sơ. Hãy tải lại trang để thử lại.", "Unable to verify your profile. Reload to try again.")}</div>;
  }
  if (!isLoaded || state === "loading" || (userId && !info && !error)) {
    return <PracticeSkeleton label={t("Đang mở bài luyện tập…", "Opening practice…")} />;
  }
  if (!userId) {
    return <div className="rounded-2xl bg-white p-8 shadow-card space-y-4">
      <h1 className="text-xl font-bold">{t("Đăng nhập để luyện tập", "Sign in to practice")}</h1>
      <Link href="/sign-in" className="primary inline-flex">{t("Đăng nhập", "Sign in")}</Link>
    </div>;
  }
  if (error || !info || !activityId) {
    return <div className="rounded-2xl bg-white p-8 shadow-card space-y-4" role="alert">
      <h1 className="text-xl font-bold">{t("Không thể mở bài luyện tập", "Unable to open practice")}</h1>
      <p>{error}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="primary" onClick={() => setRetry((value) => value + 1)}>{t("Thử lại", "Try again")}</button>
        <Link href={backHref} className="secondary inline-flex">{t("Quay lại bài học", "Back to lesson")}</Link>
      </div>
    </div>;
  }

  const onExit = () => { router.push(backHref); };
  const props = { activityId, lessonTitle: info.lessonTitle, currentStreak, onExit, onStartNewAttempt, ...(attemptId ? { attemptId } : {}) };
  return info.type === "matching"
    ? <MatchingPracticeView key={`${activityId}:${attemptId || "new"}`} {...props} />
    : <QuizPracticeView key={`${activityId}:${attemptId || "new"}`} {...props} lessonAudio={info.lessonAudio} readingText={info.readingText} passScore={info.passScore} />;
}
