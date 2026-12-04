"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { isActivityKind, type ActivityKind } from "../activity-kinds";
import { fetchStudentLessonDetail } from "../lessons-api";
import { fetchStudentProgress, getPracticeAttempt, type GetAttemptResponse, type StudentProgress } from "../practice-api";
import { lessonHref, type ClassReviewRoute } from "../practice-route";
import { QuizPracticeView } from "../quiz-practice";
import { useUi } from "../ui-provider";
import { InteractivePractice } from "./interactive-practice";
import { PracticeSkeleton } from "./practice-frame";

interface Props {
  activityId: string | null;
  lessonId: string | null;
  attemptId: string | null;
  review?: ClassReviewRoute;
}

type PracticeInfo = { type: ActivityKind; lessonTitle: string; lessonAudio?: string; readingText?: string; passScore?: number | null; saved?: GetAttemptResponse };

export function PracticePageContent({ activityId, lessonId, attemptId, review }: Props) {
  const router = useRouter();
  const { getToken, isLoaded, userId } = useAuth();
  const { t, state } = useUi();
  const [info, setInfo] = useState<PracticeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<StudentProgress | null>(null);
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
    void (async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error(t("Phiên đăng nhập đã hết hạn.", "Session expired."));
        const [lesson, saved] = await Promise.all([
          fetchStudentLessonDetail(token, lessonId),
          attemptId ? getPracticeAttempt(token, attemptId) : undefined,
        ]);
        const activity = lesson.activities.find((item) => item.id === activityId);
        const type = saved?.activity.type ?? activity?.type;
        if (!type || !isActivityKind(type)) {
          throw new Error(t("Không tìm thấy hoạt động luyện tập trong bài học này.", "This practice activity was not found in the lesson."));
        }
        if (!attemptId && lesson.status === "archived") {
          throw new Error(t("Bài học đã lưu trữ và không mở lượt luyện tập mới.", "This lesson is archived and cannot start a new attempt."));
        }
        if (!attemptId && lesson.closesAt && Date.parse(lesson.closesAt) <= Date.now()) {
          throw new Error(t("Bài ôn đã đóng lượt luyện mới.", "This review is closed to new attempts."));
        }
        if (saved) {
          if (saved.attempt.activityId !== activityId || saved.attempt.lessonId !== lessonId ||
              (activity && saved.activity.type !== activity.type) || saved.contentRestricted) {
            throw new Error(t("Lượt luyện tập không khớp hoặc bạn không còn quyền xem nội dung.", "Attempt does not match or you no longer have access to its content."));
          }
        }
        if (active) {
          const reviewContent = !attemptId && lesson.scope === "class" && lesson.classId === reviewClassId
            ? lesson.version?.content
            : undefined;
          setInfo({
            type,
            lessonTitle: lesson.title,
            passScore: lesson.passScore,
            saved,
            lessonAudio: reviewSkill === "listening" ? reviewContent?.audioAssetId ?? undefined : undefined,
            readingText: activity?.readingText || (reviewSkill === "reading" ? reviewContent?.text : undefined),
          });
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

  useEffect(() => {
    setMetrics(null);
    if (!isLoaded || state !== "ready" || !userId) return;
    let active = true;
    const refresh = async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const progress = await fetchStudentProgress(token);
        if (active) setMetrics(progress);
      } catch { /* Progress is optional when opening practice. */ }
    };
    void refresh();
    window.addEventListener("kazhen:practice-completed", refresh);
    return () => { active = false; window.removeEventListener("kazhen:practice-completed", refresh); };
  }, [getToken, isLoaded, state, userId]);

  const backHref = lessonId ? `${lessonHref(lessonId)}${review ? `?${new URLSearchParams(review)}` : ""}` : "/";
  const onExit = () => { router.push(backHref); };
  if (state === "error") {
    return <div className="rounded-2xl bg-white p-8 shadow-card" role="alert">{t("Không thể xác nhận hồ sơ. Hãy tải lại trang để thử lại.", "Unable to verify your profile. Reload to try again.")}</div>;
  }
  if (!isLoaded || state === "loading" || (userId && !info && !error)) {
    return <PracticeSkeleton onExit={onExit} />;
  }
  if (!userId) {
    return <div className="rounded-2xl bg-white p-8 shadow-card space-y-4">
      <h1 className="text-xl font-bold">{t("Đăng nhập để luyện tập", "Sign in to practice")}</h1>
      <Link href="/sign-in" className="primary inline-flex">{t("Đăng nhập", "Sign in")}</Link>
    </div>;
  }
  if (error || !info || !activityId || !lessonId) {
    return <div className="rounded-2xl bg-white p-8 shadow-card space-y-4" role="alert">
      <h1 className="text-xl font-bold">{t("Không thể mở bài luyện tập", "Unable to open practice")}</h1>
      <p>{error}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="primary" onClick={() => setRetry((value) => value + 1)}>{t("Thử lại", "Try again")}</button>
        <Link href={backHref} className="secondary inline-flex">{t("Quay lại bài học", "Back to lesson")}</Link>
      </div>
    </div>;
  }

  const props = { activityId, onExit, onStartNewAttempt, attemptId: attemptId ?? undefined };
  const key = `${activityId}:${attemptId || "new"}`;
  return info.type === "quiz"
    ? <QuizPracticeView key={key} {...props} lessonTitle={info.lessonTitle} metrics={metrics} lessonAudio={info.lessonAudio} readingText={info.readingText} passScore={info.passScore} />
    : <InteractivePractice key={key} {...props} type={info.type} lessonId={lessonId} saved={info.saved} metrics={metrics} />;
}
