import { auth } from "@clerk/nextjs/server";
import { ProfileView } from "../profile-view";
export default async function ProfilePage() {
  const session = await auth();
  if (!session.userId) return session.redirectToSignIn();
  return <ProfileView />;
}
