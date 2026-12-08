"use client";

import Link from "next/link";
import { KaZhenMascot } from "../mascot/kazhen-mascot";
import { useUi } from "../ui-provider";

export function NotFoundView() {
  const { t } = useUi();

  return (
    <section
      className="not-found-scene flex min-h-dvh w-full flex-col items-center justify-center px-6 py-12 text-center"
      aria-labelledby="not-found-title"
    >
      <KaZhenMascot state="not-found" size={184} className="mix-blend-multiply" />

      <span className="mt-5 inline-flex items-center rounded-full bg-[#fde6d2] px-4 py-1 text-[12px] font-bold tracking-[0.06em] text-[#a7441b] uppercase">
        404 · {t("Không tìm thấy trang", "Not Found")}
      </span>

      <h1
        id="not-found-title"
        className="mt-3.5 text-[28px] font-extrabold tracking-tight text-ink sm:text-[36px]"
      >
        {t("Ôi! Trang này không còn ở đây", "Oops! This page isn’t here")}
      </h1>

      <p className="mt-3 max-w-[500px] text-[14.5px] leading-relaxed text-ink-muted">
        {t(
          "Đường dẫn có thể đã thay đổi hoặc nội dung bạn tìm kiếm không còn khả dụng. Hãy quay lại trang chủ hoặc tiếp tục khám phá bài học nhé.",
          "The link may have moved or the content you’re looking for is no longer available. Head back home or keep exploring lessons.",
        )}
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link href="/" className="primary px-7">
          {t("Về trang chủ", "Back to home")}
        </Link>
        <Link href="/#lessons" className="secondary bg-[#f8efe7]/85 px-6">
          {t("Khám phá bài học", "Browse lessons")}
        </Link>
      </div>
    </section>
  );
}
