export type ClassReviewRoute = { classId: string; skill: "listening" | "reading" };

export function practiceHref(activityId: string, lessonId: string, attemptId?: string, review?: ClassReviewRoute): string {
  const query = new URLSearchParams({ activityId, lessonId });
  if (attemptId) query.set("attemptId", attemptId);
  if (review) {
    query.set("classId", review.classId);
    query.set("skill", review.skill);
  }
  return `/practice?${query.toString()}`;
}

export function lessonHref(lessonId: string): string {
  return `/lessons/${encodeURIComponent(lessonId)}`;
}
