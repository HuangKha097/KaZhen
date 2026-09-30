"use client";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
type Profile = { id: string; clerkUserId: string; displayName: string };
export function ApplicationProfile() {
  const { getToken, userId } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => {
      controller.abort();
      if (active) setError("Kết nối quá hạn. Vui lòng thử lại.");
    }, 15000);
    setProfile(null); setError("");
    async function load() {
      try {
        const base = process.env.NEXT_PUBLIC_API_BASE_URL;
        if (!base) throw new Error("Chưa cấu hình kết nối hồ sơ.");
        const token = await getToken();
        if (!active || controller.signal.aborted) return;
        if (!token) throw new Error("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        const response = await fetch(`${base}/me`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(`Không thể tải hồ sơ${body.requestId ? ` (mã yêu cầu: ${body.requestId})` : ""}. Vui lòng thử lại.`);
        if (!body.data?.user || body.data.user.clerkUserId !== userId) throw new Error("Không thể xác nhận hồ sơ của phiên hiện tại.");
        if (active) setProfile(body.data.user);
      } catch (cause) {
        if (active) setError(controller.signal.aborted ? "Kết nối quá hạn. Vui lòng thử lại." : cause instanceof Error ? cause.message : "Không thể tải hồ sơ.");
      } finally { clearTimeout(timeout); }
    }
    void load();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [getToken, userId, attempt]);
  return <section aria-label="Hồ sơ ứng dụng" className="rounded-2xl bg-white p-6">
    {error ? <div role="alert"><p>{error}</p><button className="mt-3 underline" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></div> : profile && profile.clerkUserId === userId ? <><p>{profile.displayName || "Tài khoản của bạn"}</p><p>Mã hồ sơ: {profile.id}</p></> : <p role="status">Đang tải hồ sơ…</p>}
  </section>;
}
