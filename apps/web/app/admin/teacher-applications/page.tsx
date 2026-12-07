import { auth } from "@clerk/nextjs/server";
import { TeacherApplicationsReview } from "./review";

export default async function TeacherApplicationsPage() {
  const session = await auth();
  if (!session.userId) return session.redirectToSignIn();
  return <TeacherApplicationsReview />;
}
