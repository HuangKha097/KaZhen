"use client";

import { UserProfile, useUser, useAuth } from "@clerk/nextjs";
import { LocaleSwitch } from "../app-shell";
import { useUi } from "../ui-provider";
import { LoadingState } from "../ui/loading-state";
import { AppIcon } from "../ui/app-icon";
import { fetchStudentProgress, type StudentProgress } from "../practice-api";
import { fetchStudentMemberships, type StudentMembership } from "../classes-api";
import * as Tabs from "@radix-ui/react-tabs";
import Link from "next/link";
import { useEffect, useState } from "react";

export function ProfileView() {
  const { t, profile, state, retry, locale } = useUi();
  const { user } = useUser();
  const { getToken } = useAuth();

  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [memberships, setMemberships] = useState<StudentMembership[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "security">("overview");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        setLoadingData(true);
        const token = await getToken();
        if (!token) return;

        const [progRes, memRes] = await Promise.allSettled([
          fetchStudentProgress(token),
          fetchStudentMemberships(token),
        ]);

        if (!active) return;
        if (progRes.status === "fulfilled") setProgress(progRes.value);
        if (memRes.status === "fulfilled") setMemberships(memRes.value);
      } catch {
        // silent fallback
      } finally {
        if (active) setLoadingData(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [getToken]);

  const displayName =
    profile?.displayName || user?.fullName || user?.firstName || t("Học viên", "Learner");
  const initial = (displayName[0] || "K").toUpperCase();
  const email = user?.primaryEmailAddress?.emailAddress;
  const isTeacher = profile?.role === "teacher";
  const approvedClasses = memberships.filter((m) => m.status === "approved");

  return (
      <div className="space-y-6">
        {/* Profile Hero Card */}
        <section
          aria-label={t("Thông tin tài khoản", "Account Information")}
          className="profile-hero-gradient relative overflow-hidden rounded-3xl border border-line/80 p-6 shadow-card sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-6 select-none text-9xl font-black text-forest/[0.04]"
            lang="zh-Hans"
          >
            学
          </div>

          <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              {/* Avatar Squircle */}
              <div className="relative size-20 shrink-0">
                <span className="flex size-20 items-center justify-center overflow-hidden rounded-full bg-peach text-2xl font-bold text-forest ring-4 ring-white/80">
                  {user?.imageUrl ? (
                    <img src={user.imageUrl} alt="" className="size-20 object-cover" />
                  ) : (
                    initial
                  )}
                </span>
                <span
                  className="absolute -bottom-1 -right-1 size-5 rounded-full border-2 border-white bg-emerald-500 shadow-xs"
                  title={t("Tài khoản đang hoạt động", "Active account")}
                />
              </div>

              {/* Identity & Badges */}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                    {displayName}
                  </h1>
                  <span
                    className={`badge font-bold ${
                      isTeacher
                        ? "border border-amber-300/80 bg-amber-100 text-amber-900"
                        : "border border-mint/80 bg-mint/50 text-forest"
                    }`}
                  >
                    {isTeacher ? t("Giáo viên", "Teacher") : t("Học viên", "Student")}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {email && (
                    <span className="rounded-md border border-line/70 bg-white/70 px-2 py-0.5 font-medium">
                      {email}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                    <span className="size-1.5 rounded-full bg-emerald-600" />
                    {t("Đang hoạt động", "Active")}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab("security")}
                className="secondary shadow-xs"
              >
                <AppIcon name="settings" size={16} />
                <span>{t("Cài đặt bảo mật", "Security settings")}</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4 Key Stats & Progress Cards */}
        <section
          aria-label={t("Tổng quan thành tích", "Achievement summary")}
          className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"
        >
          {/* Streak Card */}
          <div className="surface p-4 transition-transform hover:scale-[1.01]">
            <div className="flex items-center gap-2.5">
              <span className="grid size-10 place-items-center rounded-2xl bg-amber-100/90 text-amber-900 shadow-xs">
                <AppIcon name="streak" size={26} />
              </span>
              <div>
                <p className="text-2xl font-bold tabular-nums text-forest leading-none">
                  {progress ? progress.currentStreak : "—"}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("Chuỗi ngày", "Streak")}
                </p>
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-muted">
              {progress?.longestStreak
                ? t(`Kỷ lục: ${progress.longestStreak} ngày`, `Record: ${progress.longestStreak} days`)
                : t("Duy trì học mỗi ngày", "Learn daily")}
            </p>
          </div>

          {/* XP Card */}
          <div className="surface p-4 transition-transform hover:scale-[1.01]">
            <div className="flex items-center gap-2.5">
              <span className="grid size-10 place-items-center rounded-2xl bg-mint/50 text-forest shadow-xs">
                <AppIcon name="xp" size={26} />
              </span>
              <div>
                <p className="text-2xl font-bold tabular-nums text-forest leading-none">
                  {progress?.totalXp !== undefined ? progress.totalXp : "—"}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("Điểm XP", "Total XP")}
                </p>
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-muted">
              {t("Tích lũy từ bài học", "Earned from lessons")}
            </p>
          </div>

          {/* Classes Card */}
          <div className="surface p-4 transition-transform hover:scale-[1.01]">
            <div className="flex items-center gap-2.5">
              <span className="grid size-10 place-items-center rounded-2xl bg-lavender text-ink shadow-xs">
                <AppIcon name="academy" size={26} />
              </span>
              <div>
                <p className="text-2xl font-bold tabular-nums text-forest leading-none">
                  {loadingData ? "…" : approvedClasses.length}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  {t("Lớp học", "Classes")}
                </p>
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-muted">
              {t("Lớp đã được duyệt", "Approved classes")}
            </p>
          </div>

          {/* Language Card */}
          <div className="surface p-4 transition-transform hover:scale-[1.01]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-2xl bg-sky-100 text-sky-900 shadow-xs">
                  <AppIcon name="globe" size={26} />
                </span>
                <div>
                  <p className="text-sm font-bold text-ink leading-none">
                    {locale === "vi" ? "Tiếng Việt" : "English"}
                  </p>
                  <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    {t("Ngôn ngữ", "Language")}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-2">
              <LocaleSwitch />
            </div>
          </div>
        </section>

        {/* Segmented Tabs: Overview & Security */}
        <Tabs.Root
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as "overview" | "security")}
          className="space-y-4"
        >
          <Tabs.List
            aria-label={t("Các mục hồ sơ", "Profile sections")}
            className="flex w-fit gap-1 rounded-2xl border border-line bg-white p-1 shadow-xs"
          >
            <Tabs.Trigger
              value="overview"
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                activeTab === "overview"
                  ? "bg-forest text-white shadow-xs"
                  : "text-ink-muted hover:bg-lavender/50 hover:text-ink"
              }`}
            >
              <AppIcon name="progress" size={16} />
              <span>{t("Tổng quan & Lớp học", "Overview & Classes")}</span>
            </Tabs.Trigger>

            <Tabs.Trigger
              value="security"
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                activeTab === "security"
                  ? "bg-forest text-white shadow-xs"
                  : "text-ink-muted hover:bg-lavender/50 hover:text-ink"
              }`}
            >
              <AppIcon name="shield" size={16} />
              <span>{t("Bảo mật & Cài đặt Clerk", "Security & Settings")}</span>
            </Tabs.Trigger>
          </Tabs.List>

          {/* Tab 1: Overview & Classes */}
          <Tabs.Content value="overview" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              {/* Classes List (2 cols) */}
              <div className="surface p-5 sm:p-6 lg:col-span-2">
                <div className="mb-4 flex items-center justify-between border-b border-line/60 pb-3">
                  <div>
                    <h2 className="text-lg font-bold text-ink">
                      {t("Lớp học của bạn", "Your Classes")}
                    </h2>
                    <p className="text-xs text-ink-muted">
                      {t("Danh sách các lớp tiếng Trung bạn đã tham gia", "Chinese classes you have joined")}
                    </p>
                  </div>
                  <Link href="/classes" className="secondary text-xs">
                    <span>{t("Tìm lớp mới", "Explore classes")}</span>
                  </Link>
                </div>

                {loadingData ? (
                  <LoadingState label={t("Đang tải danh sách lớp…", "Loading classes…")} />
                ) : memberships.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-line p-8 text-center">
                    <p className="text-sm font-semibold text-ink">
                      {t("Chưa tham gia lớp học nào", "You have not joined any classes yet")}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {t("Nhập mã từ giáo viên trong mục Lớp học để bắt đầu.", "Enter your teacher’s code in Classes to get started.")}
                    </p>
                    <Link href="/classes" className="primary mt-4">
                      {t("Mở lớp học", "Open classes")} →
                    </Link>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {memberships.map((mem) => {
                      const isApproved = mem.status === "approved";
                      const isPending = mem.status === "pending";
                      return (
                        <div
                          key={mem.id}
                          className="flex flex-col justify-between rounded-2xl border border-line bg-white p-4 shadow-xs"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-bold text-forest">
                                #{mem.classCode}
                              </span>
                              <span
                                className={`badge font-semibold ${
                                  isApproved
                                    ? "bg-mint/40 text-forest"
                                    : isPending
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-red-100 text-red-900"
                                }`}
                              >
                                {isApproved
                                  ? t("Đã duyệt", "Approved")
                                  : isPending
                                  ? t("Chờ duyệt", "Pending")
                                  : mem.status}
                              </span>
                            </div>
                            <h3 className="mt-2 text-base font-bold text-ink">{mem.className}</h3>
                            <p className="mt-0.5 text-xs text-ink-muted">
                              {t("Mã giáo viên:", "Teacher:")} {mem.teacherId.slice(0, 12)}…
                            </p>
                          </div>
                          <div className="mt-4 border-t border-line/60 pt-3 text-[11px] text-ink-muted">
                            {t("Tham gia ngày:", "Joined on:")}{" "}
                            {new Date(mem.createdAt).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US")}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Study Rhythm & Tips (1 col) */}
              <div className="flex flex-col gap-4">
                <div className="surface p-5 sm:p-6 bg-gradient-to-br from-mint/15 to-white">
                  <div className="flex items-center gap-2 text-forest">
                    <AppIcon name="idea" size={20} />
                    <h3 className="font-bold text-sm uppercase tracking-wider">
                      {t("Lời khuyên học tập", "Study Tips")}
                    </h3>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
                    {t(
                      "Dành một ít thời gian mỗi ngày để đọc, nghe và ôn lại những từ bạn vừa học.",
                      "Take a little time each day to read, listen and revisit the words you have learned."
                    )}
                  </p>
                  <div className="mt-4 border-t border-mint/30 pt-3">
                    <Link href="/" className="primary w-full justify-center text-xs">
                      <span>{t("Luyện tập ngay hôm nay", "Practise today")}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>

                <div className="surface p-5 sm:p-6">
                  <div className="flex items-center gap-2 text-forest">
                    <AppIcon name="calendar" size={20} />
                    <h3 className="font-bold text-sm uppercase tracking-wider">
                      {t("Thử thách tuần", "Weekly Challenge")}
                    </h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                    {t(
                      "Xem thử thách đang có và thời hạn nộp trong mục Lớp học.",
                      "See available challenges and their deadlines in Classes."
                    )}
                  </p>
                </div>
              </div>
            </div>
          </Tabs.Content>

          {/* Tab 2: Security & Clerk Settings */}
          <Tabs.Content value="security">
            <div className="surface p-5 sm:p-6">
              <div className="mb-6 border-b border-line/60 pb-4">
                <h2 className="text-xl font-bold text-ink">
                  {t("Bảo mật tài khoản & Phương thức đăng nhập", "Account Security & Sign-in Methods")}
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  {t(
                    "Quản lý mật khẩu, liên kết tài khoản Google, phiên đăng nhập và bảo mật hai lớp an toàn qua Clerk.",
                    "Manage your password, linked Google account, active sessions, and 2FA via Clerk."
                  )}
                </p>
              </div>

              {state === "error" ? (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4">
                  <p className="text-sm font-semibold text-red-900">
                    {t("Không thể tải hồ sơ. Kiểm tra kết nối rồi thử lại.", "Unable to load profile. Check your connection and try again.")}
                  </p>
                  <button className="primary mt-3" onClick={retry}>
                    {t("Thử lại", "Try again")}
                  </button>
                </div>
              ) : state === "loading" ? (
                <LoadingState label={t("Đang tải hồ sơ…", "Loading profile…")} />
              ) : (
                <div className="max-w-full overflow-x-auto rounded-2xl border border-line bg-white/50 p-2 shadow-xs sm:p-4">
                  <UserProfile routing="path" path="/profile" />
                </div>
              )}
            </div>
          </Tabs.Content>
        </Tabs.Root>
      </div>
  );
}
