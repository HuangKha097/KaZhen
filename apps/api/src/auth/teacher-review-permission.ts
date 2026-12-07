/** Administration is a dedicated capability and grants no classroom role. */
export function canReviewTeachers(userId: string) {
  return (process.env.TEACHER_REVIEWER_CLERK_IDS ?? "").split(",").some(id => id.trim() === userId);
}
