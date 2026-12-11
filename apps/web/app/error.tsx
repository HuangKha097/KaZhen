"use client";

import { useEffect } from "react";
import { useUi } from "./ui-provider";

export default function ErrorPage({
  error,
  reset,
}: {
  error?: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useUi();

  useEffect(() => {
    if (error) {
      console.error("Next.js ErrorPage caught error:", error);
    }
  }, [error]);

  return (
    <div className="min-h-screen bg-canvas p-4 sm:p-8">
      <div role="alert" className="surface mx-auto max-w-xl p-6">
        <h1 className="text-xl font-semibold">{t("Không thể mở trang", "Unable to open this page")}</h1>
        <p className="my-4">{t("Trang gặp sự cố khi tải hoặc hiển thị dữ liệu. Vui lòng thử lại.", "There was a problem loading or displaying this page. Please try again.")}</p>
        <button className="primary" onClick={reset}>{t("Thử lại", "Try again")}</button>
      </div>
    </div>
  );
}
