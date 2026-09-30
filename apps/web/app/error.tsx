"use client";
import { useUi } from "./ui-provider";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const { t } = useUi();
  return <main className="min-h-screen bg-green-50 p-8"><div role="alert" className="mx-auto max-w-xl rounded-2xl bg-white p-6">
    <h1 className="text-xl font-semibold">{t("Không thể mở trang", "Unable to open this page")}</h1>
    <p className="my-4">{t("Vui lòng kiểm tra kết nối rồi thử lại.", "Check your connection and try again.")}</p>
    <button className="primary" onClick={reset}>{t("Thử lại", "Try again")}</button>
  </div></main>;
}
