"use client";

import { UserProfile, useUser, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useUi } from "../ui-provider";
import { LoadingState } from "../ui/loading-state";
import { ProfileSkeleton } from "../ui/workspace-skeletons";
import { AppIcon } from "../ui/app-icon";
import { Modal } from "../ui/modal";
import { StudentOpenHistory } from "../student-open-history";
import { fetchStudentProgress, type StudentProgress } from "../practice-api";
import { fetchStudentMemberships, type StudentMembership } from "../classes-api";
import { classroomHref } from "../classroom-navigation";
import { ProfileContactCard } from "./profile-contact-card";
import { PaymentHistory } from "./payment-history";
import { CreditBalances } from "../ui/credit-balances";
import { TeacherApplication } from "./teacher-application";
import "./profile.css";

export function ProfileView() {
  const { t, profile, entitlement, state, retry, locale } = useUi();
  const plan = entitlement?.plan;
  const { user } = useUser();
  const { getToken } = useAuth();
  const tab = useSearchParams().get("tab");
  const clerkSubpage = usePathname().startsWith("/profile/");
  const activeTab = clerkSubpage || tab === "security" ? "security"
    : tab === "open-history" || tab === "teacher-application" || tab === "payments" ? tab : "overview";
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [memberships, setMemberships] = useState<StudentMembership[] | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [dataAttempt, setDataAttempt] = useState(0);
  const [showRulesModal, setShowRulesModal] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingData(true);
    void (async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const [progressResult, classesResult] = await Promise.allSettled([
          fetchStudentProgress(token), fetchStudentMemberships(token),
        ]);
        if (!active) return;
        if (progressResult.status === "fulfilled") setProgress(progressResult.value);
        if (classesResult.status === "fulfilled") setMemberships(classesResult.value);
      } catch {
        // Missing data is shown as unavailable in the corresponding section.
      } finally {
        if (active) setLoadingData(false);
      }
    })();
    return () => { active = false; };
  }, [getToken, dataAttempt]);

  if (state === "loading") return <ProfileSkeleton label={t("Đang tải hồ sơ…", "Loading profile…")} />;

  const displayName = profile?.displayName || user?.fullName || user?.firstName || t("Học viên", "Learner");
  const email = user?.primaryEmailAddress?.emailAddress;
  const [mailbox, domain] = email?.split("@") ?? [];
  const teacher = profile?.role === "teacher";
  const classes = memberships ?? [];
  const sections = [
    ["overview", "progress", t("Tổng quan", "Overview")],
    ["open-history", "writing", t("Bài nói & viết", "Speaking & writing")],
    ["teacher-application", "academy", t("Trở thành giảng viên", "Become a teacher")],
    ["payments", "clipboard", t("Thanh toán", "Payments")],
    ["security", "shield", t("Bảo mật", "Security")],
  ] as const;
  const stats = [
    { icon: "streak", label: t("Chuỗi học", "Streak"), value: progress ? t(progress.currentStreak + " ngày", progress.currentStreak + (progress.currentStreak === 1 ? " day" : " days")) : "—",
      detail: progress ? t("Kỷ lục: " + progress.longestStreak + " ngày", "Best: " + progress.longestStreak + (progress.longestStreak === 1 ? " day" : " days")) : null },
    { icon: "xp", label: t("Điểm XP", "XP points"), value: progress?.totalXp ?? "—" },
    { icon: "academy", label: t("Lớp học", "Classes"), value: loadingData ? "…" : memberships ? classes.filter(member => member.status === "approved").length : "—" },
  ] as const;

  return <div className="classroom-flow profile-layout">
    {state === "error" && <div role="alert" className="surface flex flex-wrap items-center gap-3 p-4 text-sm text-rose-800">
      {t("Không thể tải hồ sơ.", "Could not load your profile.")}
      <button type="button" className="secondary" onClick={retry}>{t("Thử lại", "Retry")}</button>
    </div>}
    <header className="surface profile-banner flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-center gap-4 sm:flex-nowrap">
        <span data-avatar-plan={plan?.id} className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-full border-3 border-white bg-peach text-2xl font-extrabold text-forest sm:size-20">
          {user?.imageUrl ? <img src={user.imageUrl} alt="" className="size-full object-cover" /> : (displayName[0] || "K").toUpperCase()}
        </span>
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{displayName}</h1>
            {profile && <span className={"badge " + (teacher ? "border border-amber-300 bg-amber-100 text-amber-900" : "bg-peach text-forest")}>
              {teacher ? t("Giáo viên", "Teacher") : t("Học viên", "Student")}
            </span>}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
            {mailbox && domain && <span className="rounded-lg border border-line bg-white/80 px-2 py-1">{mailbox.slice(0, 2)}•••@{domain}</span>}
            {profile?.status === "active" && <span className="inline-flex items-center gap-1.5 text-emerald-800">
              <span className="size-1.5 rounded-full bg-emerald-600" />{t("Đang hoạt động", "Active")}
            </span>}
          </div>
        </div>
      </div>
      <div className="grid justify-items-start gap-2 sm:justify-items-end">
        <button type="button" className="secondary rounded-full bg-white/80 text-xs" onClick={() => setShowRulesModal(true)}>
          <AppIcon name="trophy" size={16} /> {t("EXP & Streak", "XP & Streak")}
        </button>
        {plan && <Link href="/upgrade-plans" className="account-plan-tag" data-account-plan={plan.id}
          aria-label={t("Gói hiện tại", "Current plan") + " · " + plan.name}>{plan.name}</Link>}
      </div>
    </header>

    <section className="grid gap-3 sm:grid-cols-3" aria-label={t("Tổng quan thành tích", "Achievement summary")}>
      {stats.map(stat => <div className="surface flex items-start gap-3 px-4 py-3" key={stat.icon}>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-peach/55"><AppIcon name={stat.icon} size={24} /></span>
        <div>
          <p className="text-xl font-black leading-tight text-forest tabular-nums">{stat.value}</p>
          <p className="text-sm font-bold">{stat.label}</p>
          {"detail" in stat && stat.detail && <p className="text-xs text-ink-muted">{stat.detail}</p>}
        </div>
      </div>)}
    </section>

    <div className="space-y-4">
      <nav aria-label={t("Các mục hồ sơ", "Profile sections")} className="profile-nav flex w-fit flex-wrap gap-1 rounded-2xl border border-line bg-white p-1">
        {sections.map(([value, icon, label]) => <Link key={value} href={value === "overview" ? "/profile" : "/profile?tab=" + value}
          scroll={false} aria-current={activeTab === value ? "page" : undefined}
          className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold hover:bg-peach/50 aria-[current=page]:bg-forest aria-[current=page]:text-white sm:px-4">
          <AppIcon name={icon} size={16} /> {label}
        </Link>)}
      </nav>

      {activeTab === "overview" && (
        <div className="space-y-4">
          <ProfileContactCard key={user?.id} />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section className="surface space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-black">{t("Lớp học của bạn", "Your classes")}</h2>
              <Link href="/classes" className="primary rounded-full text-xs">{t("Vào lớp mới", "Join a new class")}</Link>
            </div>
            {loadingData ? <LoadingState label={t("Đang tải danh sách lớp…", "Loading classes…")} />
              : memberships === null ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-rose-800">
                {t("Không tải được danh sách lớp.", "Could not load classes.")}
                <button type="button" className="secondary" onClick={() => setDataAttempt(value => value + 1)}>{t("Thử lại", "Retry")}</button>
              </div> : !classes.length ? <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-muted">
                {t("Bạn chưa tham gia lớp nào. Hãy dùng mã giáo viên gửi để vào lớp mới.", "You haven’t joined a class yet. Use your teacher’s code to join.")}
              </p> : <ul className="grid gap-2 sm:grid-cols-2">
                {classes.map(member => {
                  const approved = member.status === "approved";
                  const status = approved ? t("Đã duyệt", "Approved") : member.status === "pending" ? t("Chờ duyệt", "Pending")
                    : member.status === "left" ? t("Đã rời lớp", "Left") : member.status === "revoked" ? t("Đã thu hồi", "Revoked") : t("Đã từ chối", "Declined");
                  return <li key={member.id}>
                    <Link href={approved ? classroomHref(member.classId) : "/classes"} className="flex h-full items-center gap-2.5 rounded-xl border border-line bg-canvas/70 px-3 py-2 hover:border-forest">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-peach"><AppIcon name="book" size={23} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-extrabold leading-tight">{member.className}</span>
                        <span className="badge mt-1 bg-peach/70 px-2 py-0.5 text-forest">{status}</span>
                      </span>
                      <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line text-forest"><AppIcon name="next" size={14} /></span>
                    </Link>
                  </li>;
                })}
              </ul>}
          </section>

          <div className="grid gap-3">
            <section className="surface space-y-2 p-4">
              <h2 className="flex items-center gap-2 text-base font-black"><AppIcon name="idea" size={18} /> {t("Lời khuyên học tập", "Study tips")}</h2>
              <p className="text-sm text-ink-muted">{t("Dành một ít thời gian mỗi ngày để đọc, nghe và ôn lại những từ bạn vừa học.", "Take a little time every day to read, listen and revisit the words you’ve learned.")}</p>
              <Link href="/" className="secondary rounded-full text-xs">{t("Luyện tập ngay", "Practise now")} <AppIcon name="next" size={15} /></Link>
            </section>
            <section className="surface space-y-2 p-4">
              <h2 className="flex items-center gap-2 text-base font-black"><AppIcon name="calendar" size={18} /> {t("Thử thách tuần", "Weekly challenge")}</h2>
              <p className="text-sm text-ink-muted">{t("Xem thử thách đang có và thời hạn nộp trong mục Lớp học.", "See available challenges and their deadlines in Classes.")}</p>
            </section>
          </div>
          </div>
        </div>
      )}

      {activeTab === "open-history" && (
        <StudentOpenHistory getToken={getToken} memberships={classes} />
      )}

      {activeTab === "teacher-application" && <TeacherApplication key={user?.id} />}

      {activeTab === "overview" && <CreditBalances history />}
      {activeTab === "payments" && <><CreditBalances history /><PaymentHistory key={user?.id} /></>}
      {activeTab === "security" && (
        <section className="surface min-w-0 overflow-x-auto p-4 sm:p-6">
          <h2 className="mb-4 text-xl font-black">{t("Cài đặt bảo mật", "Security settings")}</h2>
          <UserProfile routing="path" path="/profile" appearance={plan ? { elements: { avatarBox: `account-avatar-ring-${plan.id}` } } : undefined} />
        </section>
      )}
    </div>

    <Modal
      open={showRulesModal}
      onOpenChange={setShowRulesModal}
      title={t("Sổ tay tính điểm EXP & Chuỗi ngày (Streak)", "EXP & Daily Streak Guide")}
      subtitle={t(
        "Quy tắc cộng điểm kinh nghiệm và duy trì thói quen học tập trên KaZhen",
        "How experience points and daily streaks are calculated on KaZhen"
      )}
      closeLabel={t("Đóng", "Close")}
      footer={
        <button
          type="button"
          onClick={() => setShowRulesModal(false)}
          className="primary min-h-10 px-5 text-xs font-semibold"
        >
          {t("Đã hiểu", "Got it")}
        </button>
      }
    >
      <div className="space-y-4 text-sm text-ink">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-lavender bg-canvas p-3.5">
            <p className="text-xs font-semibold text-ink-muted">{t("Chuỗi ngày hiện tại", "Current Streak")}</p>
            <p className="mt-1 text-2xl font-extrabold text-forest">{progress?.currentStreak ?? 0} {t("ngày", "days")}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {t(`Kỷ lục cao nhất: ${progress?.longestStreak ?? 0} ngày`, `Best record: ${progress?.longestStreak ?? 0} days`)}
            </p>
          </div>
          <div className="rounded-xl border border-lavender bg-canvas p-3.5">
            <p className="text-xs font-semibold text-ink-muted">{t("Tổng điểm tích lũy", "Total EXP")}</p>
            <p className="mt-1 text-2xl font-extrabold text-forest">{progress?.totalXp ?? 0} EXP</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {progress?.hasCompletedToday
                ? `${t("Đã học hôm nay:", "Completed today:")} ${progress.todayLocalDate}`
                : t("Chưa ghi nhận hôm nay", "Not active today")}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-lavender bg-white p-4 space-y-2.5 text-xs leading-relaxed">
          <p className="font-bold text-forest">
            {t("Các hoạt động cộng EXP & giữ Streak (múi giờ Việt Nam UTC+7):", "Activities that award EXP & maintain Streak (Vietnam Time UTC+7):")}
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-ink-muted">
            <li>
              <strong className="text-ink">+10 EXP:</strong>{" "}
              {t(
                "Hoàn thành lần đầu một hoạt động luyện tập (Trắc nghiệm hoặc Ghép cặp) với kết quả ĐẠT (>= 70%). Các lần ôn lại sau vẫn lưu lịch sử điểm cao nhất nhưng không cộng trùng EXP.",
                "First-time pass (>= 70%) on a Quiz or Matching activity. Retries update best score history without duplicate EXP."
              )}
            </li>
            <li>
              <strong className="text-ink">+10 EXP:</strong>{" "}
              {t(
                "Nộp bài Thử thách tuần đúng hạn (trả lời đầy đủ các câu hỏi trong bộ đề).",
                "Submit a Weekly Challenge before the deadline with all questions answered."
              )}
            </li>
            <li>
              <strong className="text-ink">{t("Chuỗi ngày học:", "Daily Streak:")}</strong>{" "}
              {t(
                "Mỗi ngày có ít nhất 1 hoạt động hợp lệ (vượt qua bài luyện tập hoặc nộp Thử thách tuần) sẽ cộng 1 ngày vào chuỗi Streak liên tiếp.",
                "Completing at least 1 qualifying activity per calendar day increments your consecutive daily streak."
              )}
            </li>
          </ul>
        </div>
      </div>
    </Modal>
  </div>;
}
