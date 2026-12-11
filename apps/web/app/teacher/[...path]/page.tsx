import { notFound } from "next/navigation";
import { validTeacherPath } from "../../workspace-navigation";

export default async function TeacherPage({ params }: PageProps<"/teacher/[...path]">) {
  if (!validTeacherPath((await params).path)) notFound();
  return null;
}
