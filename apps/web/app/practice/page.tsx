import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PracticePageContent } from "./practice-page-content";

export const metadata: Metadata = {
  title: "Luyện tập | KaZhen",
};

type Query = Record<string, string | string[] | undefined>;

function single(value: Query[string]): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export default async function PracticePage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const skill = single(query.skill);
  const classId = single(query.classId);
  const locale = (await cookies()).get("kazhen-locale")?.value === "en" ? "en" : "vi";
  return (
    <>
      <a className="skip-link" href="#main-content">{locale === "vi" ? "Đến nội dung chính" : "Skip to content"}</a>
      <main id="main-content" tabIndex={-1} className="practice-page">
      <PracticePageContent
        activityId={single(query.activityId)}
        lessonId={single(query.lessonId)}
        attemptId={single(query.attemptId)}
        review={classId && (skill === "listening" || skill === "reading") ? { classId, skill } : undefined}
      />
      </main>
    </>
  );
}
