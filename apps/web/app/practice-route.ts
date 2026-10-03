export function practiceHref(activityId: string, lessonId: string, attemptId?: string): string {
  const query = new URLSearchParams({ activityId, lessonId });
  if (attemptId) query.set("attemptId", attemptId);
  return `/practice?${query.toString()}`;
}

export function lessonHref(lessonId: string): string {
  return `/?${new URLSearchParams({ lessonId }).toString()}`;
}
