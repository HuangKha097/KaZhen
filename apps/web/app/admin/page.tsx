import { auth } from "@clerk/nextjs/server";
import { Suspense } from "react";
import { AdminConsole } from "./admin-console";

export default async function AdminPage() {
  const session = await auth();
  if (!session.userId) return session.redirectToSignIn();
  return (
    <Suspense fallback={null}>
      <AdminConsole />
    </Suspense>
  );
}
