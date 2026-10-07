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
        <p className="my-4">{t("Vui lòng kiểm tra kết nối rồi thử lại.", "Check your connection and try again.")}</p>
        {process.env.NODE_ENV !== "production" && error?.message && (
          <p className="mb-4 text-xs font-mono text-red-600 bg-red-50 p-2 rounded break-all">{error.message}</p>
        )}
        <button className="primary" onClick={reset}>{t("Thử lại", "Try again")}</button>
      </div>
    </div>
  );
}
