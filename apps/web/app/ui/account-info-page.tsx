"use client";

import Link from "next/link";
import { useUi } from "../ui-provider";
import { BrandMark, NavigationIcon } from "./navigation-icon";

export function AccountInfoPage({ page }: { page: "about" | "upgrade" }) {
  const { t } = useUi();
  const about = page === "about";
  return <>
    <div className="learning-intro"><h1>{about ? t("Về KaZhen", "About KaZhen") : "Upgrade plans"}</h1></div>
    <section className="surface max-w-2xl space-y-5 p-6 sm:p-8">
      {about ? <>
        <div className="workspace-brand"><BrandMark /><span>KaZhen</span></div>
        <h2 className="text-2xl font-extrabold">{t("Học một chút, vui mỗi ngày.", "A little learning, a little joy.")}</h2>
        <p className="leading-relaxed text-ink-muted">{t("KaZhen là nơi học và luyện tập tiếng Trung qua bài học của giáo viên: đọc, nghe, trắc nghiệm và ghép cặp. Bạn có thể tham gia lớp, theo dõi tiến độ và duy trì thói quen học mỗi ngày.", "KaZhen helps you learn and practise Chinese through teacher-created lessons: reading, listening, quizzes and matching. Join a class, track your progress and build a daily learning habit.")}</p>
      </> : <>
        <NavigationIcon name="sparkles" className="text-forest" width={32} height={32} />
        <h2 className="text-xl font-bold">{t("Chưa có thông tin gói nâng cấp", "No upgrade plans available yet")}</h2>
        <p className="leading-relaxed text-ink-muted">{t("Bạn có thể quay lại bài học để tiếp tục học.", "Return to your lessons to keep learning.")}</p>
      </>}
      <Link href="/" className="primary">{t("Về bài học", "Back to lessons")} <NavigationIcon name="arrow" /></Link>
    </section>
  </>;
}
