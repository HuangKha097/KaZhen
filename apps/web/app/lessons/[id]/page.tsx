import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LessonDetailPageClient } from "./lesson-detail-client";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: "Bài học | KaZhen",
    description: "Học từ vựng, ngữ pháp, chữ Hán và luyện tập tương tác trên KaZhen.",
  };
}

export default async function LessonPage({ params }: PageProps) {
  const { id } = await params;
  return <LessonDetailPageClient lessonId={id} />;
}
