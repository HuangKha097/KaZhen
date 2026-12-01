export type ClassroomView = "assignments" | "challenge";

export function classroomHref(classId: string, view: ClassroomView = "assignments", skill?: string) {
  const query = new URLSearchParams({ classId });
  if (view === "challenge") query.set("tab", "challenge");
  if (skill) query.set("skill", skill);
  return `/classes?${query}`;
}

export function classroomAssignmentHref(classId: string, activityId: string, options: { skill?: string; preview?: boolean } = {}) {
  const query = new URLSearchParams({ classId, activityId });
  if (options.skill) query.set("skill", options.skill);
  if (options.preview) query.set("preview", "1");
  return `/classes?${query}`;
}
