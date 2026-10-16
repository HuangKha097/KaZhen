"use client";

import Link from "next/link";
import { useState } from "react";
import { useUi } from "../ui-provider";
import { BrandMark, NavigationIcon } from "../ui/navigation-icon";
import { AppIcon } from "../ui/app-icon";
import { Modal } from "../ui/modal";

interface FaqItem {
  id: string;
  questionVi: string;
  questionEn: string;
  answerVi: string;
  answerEn: string;
}

const FAQ_LIST: FaqItem[] = [
  {
    id: "what-is-kazhen",
    questionVi: "KaZhen là gì và phương pháp học ở đây có gì đặc biệt?",
    questionEn: "What is KaZhen and what makes its learning approach special?",
    answerVi:
      "KaZhen là nền tảng học tiếng Trung theo định hướng nhẹ nhàng, gần gũi và thực tế với phương châm 'Học một chút, vui mỗi ngày'. Thay vì nhồi nhét lý thuyết khô khan, KaZhen chia nhỏ bài học thành các phần đọc có hỗ trợ pinyin linh hoạt, audio nghe chuẩn bản xứ, câu hỏi phản xạ trắc nghiệm và mini-game ghép cặp từ vựng sinh động giúp bạn ghi nhớ tự nhiên mà không cảm thấy áp lực.",
    answerEn:
      "KaZhen is an approachable, practical Chinese learning platform guided by the philosophy 'A little learning, a little joy'. Rather than overwhelming learners with dense grammar, KaZhen breaks lessons into bite-sized reading with toggleable pinyin, authentic listening audio, interactive comprehension quizzes, and lively vocabulary matching games.",
  },
  {
    id: "is-it-free",
    questionVi: "Tôi có cần trả phí hay tạo tài khoản để bắt đầu học không?",
    questionEn: "Do I need an account or a paid subscription to start learning?",
    answerVi:
      "Hoàn toàn miễn phí! Bạn có thể trải nghiệm các bài học công khai ngay lập tức mà không bắt buộc đăng nhập. Khi tạo tài khoản miễn phí, bạn sẽ mở khóa tính năng lưu chuỗi ngày học (streak), tích lũy điểm kinh nghiệm (EXP), tham gia các lớp học của thầy cô và tranh tài trong Thử thách tuần.",
    answerEn:
      "KaZhen is completely free to use! You can explore and practice public lessons immediately without signing in. Creating a free account unlocks streak tracking, experience points (EXP), class participation, and weekly challenges.",
  },
  {
    id: "how-to-join-class",
    questionVi: "Làm thế nào để tham gia một lớp học trên KaZhen?",
    questionEn: "How do I join a class on KaZhen?",
    answerVi:
      "Rất đơn giản: bạn chỉ cần chuyển sang mục 'Lớp học' trên thanh điều hướng, nhập Mã mời lớp học (Class Code) do giáo viên của bạn cung cấp và nhấn gửi yêu cầu. Sau khi giáo viên duyệt, bạn sẽ xem được toàn bộ bài giảng riêng của lớp và cùng thi đua với các bạn học.",
    answerEn:
      "Simply navigate to the 'Classes' tab, enter the Class Code provided by your teacher, and submit your request. Once your teacher approves, you'll gain access to exclusive class lessons and compete with your classmates.",
  },
  {
    id: "weekly-challenge",
    questionVi: "Thử thách tuần (Weekly Challenge) hoạt động như thế nào?",
    questionEn: "How does the Weekly Challenge work?",
    answerVi:
      "Mỗi tuần, giáo viên sẽ phát hành một bộ câu hỏi thử thách. Mỗi học sinh có đúng một lượt làm bài duy nhất, nhưng bạn có thể tự do kiểm tra và chỉnh sửa đáp án trước khi bấm nộp chính thức. Hoàn thành trước hạn chót sẽ giúp bạn nhận 10 EXP, nối dài chuỗi streak và ghi tên mình lên bảng xếp hạng lớp!",
    answerEn:
      "Each week, teachers publish a challenge quiz. Each student has exactly one official attempt, but you can review and adjust your answers freely before submitting. Submitting before the deadline awards 10 EXP, extends your streak, and places you on the class leaderboard!",
  },
  {
    id: "contact-feedback",
    questionVi: "Tôi muốn đóng góp ý kiến hoặc liên hệ với tác giả thì làm thế nào?",
    questionEn: "How can I share feedback or contact the creator?",
    answerVi:
      "KaZhen luôn lắng nghe và trân trọng mọi góp ý từ bạn! Bạn có thể gửi email trực tiếp cho tác giả HuangKha qua địa chỉ quachhoangkha097@gmail.com. Mọi phản hồi về bài học, đề xuất tính năng mới hay báo lỗi đều được tiếp nhận và phản hồi nhanh chóng.",
    answerEn:
      "We'd love to hear from you! You can reach out directly to HuangKha at quachhoangkha097@gmail.com for feedback, feature suggestions, or bug reports. Every message is welcomed and appreciated.",
  },
];

export function AboutContent() {
  const { t } = useUi();
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    "what-is-kazhen": true,
  });
  const [showGuideModal, setShowGuideModal] = useState(false);

  const toggleFaq = (id: string) => {
    setOpenIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      {/* Hero Brand Section - Centered, borderless, frameless */}
      <section className="text-center" aria-label={t("Giới thiệu KaZhen", "About KaZhen")}>
        <div className="inline-flex items-center justify-center gap-3">
          <BrandMark />
          <span className="text-3xl font-black tracking-tight text-ink">KaZhen</span>
        </div>

        <h1 className="mt-4 text-3xl font-black tracking-tight text-ink sm:text-4xl">
          {t("Học một chút, vui mỗi ngày.", "A little learning, a little joy.")}
        </h1>

        <p className="mt-2 text-sm font-semibold tracking-wider text-forest uppercase" lang="zh-Hans">
          学无止境 · {t("Học không giới hạn", "Learning without limits")}
        </p>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg sm:leading-8">
          {t(
            "KaZhen là nền tảng học và luyện tập tiếng Trung tương tác, hướng đến sự nhẹ nhàng, dễ tiếp thu và thực tế trong đời sống hàng ngày. Bạn có thể trau dồi toàn diện 4 kỹ năng qua bài đọc pinyin, audio giọng đọc bản xứ, trắc nghiệm phản xạ và game ghép cặp ghi nhớ từ vựng. Cùng tham gia lớp học, duy trì chuỗi học và chinh phục những mục tiêu mới mỗi ngày.",
            "KaZhen is an interactive Chinese learning and practice platform crafted for approachable, practical everyday language study. Strengthen your reading with pinyin guides, authentic native audio, quick comprehension quizzes, and memory-matching games. Join classes, keep your daily streak alive, and achieve your learning milestones."
          )}
        </p>

        {/* Creator and Contact Information */}
        <div className="mt-8 flex flex-col items-center justify-center gap-2 text-sm text-ink-muted sm:flex-row sm:gap-6">
          <div className="inline-flex items-center gap-2">
            <span className="text-ink-muted">{t("Tác giả & Phát triển:", "Created & Developed by:")}</span>
            <span className="font-bold text-ink">HuangKha</span>
          </div>
          <span className="hidden text-line sm:inline">•</span>
          <div className="inline-flex items-center gap-2">
            <span>{t("Liên hệ & Hỗ trợ:", "Contact & Support:")}</span>
            <a
              href="mailto:quachhoangkha097@gmail.com"
              className="font-semibold text-forest underline decoration-peach underline-offset-4 transition-colors hover:text-[#963c18]"
            >
              quachhoangkha097@gmail.com
            </a>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className="primary">
            {t("Bắt đầu học ngay", "Start learning now")} <NavigationIcon name="arrow" width={18} height={18} />
          </Link>
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="secondary min-h-11 px-4 text-sm font-semibold inline-flex items-center gap-2"
          >
            <AppIcon name="idea" size={18} />
            <span>{t("Cẩm nang sử dụng nhanh", "Quick Start Guide")}</span>
          </button>
        </div>
      </section>

      {/* 4-Pillar Learning Ecosystem Grid */}
      <section className="mt-12 grid gap-4 sm:grid-cols-2" aria-label={t("Các tính năng cốt lõi", "Core Features")}>
        <div className="surface p-5 space-y-2">
          <div className="flex items-center gap-2.5 text-forest">
            <span className="grid size-9 place-items-center rounded-xl bg-mint/50">
              <AppIcon name="book" size={20} />
            </span>
            <h3 className="font-bold text-base text-ink">
              {t("1. Bài đọc Pinyin & Audio bản xứ", "1. Pinyin Reading & Native Audio")}
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t(
              "Tùy chỉnh bật/tắt Pinyin, dịch nghĩa tiếng Việt, chế độ đọc tập trung toàn màn hình và nghe phát âm chuẩn theo từng đoạn hội thoại.",
              "Toggle Pinyin and translations on demand, enter full-screen Focus Reader mode, and listen to native audio playback."
            )}
          </p>
        </div>

        <div className="surface p-5 space-y-2">
          <div className="flex items-center gap-2.5 text-forest">
            <span className="grid size-9 place-items-center rounded-xl bg-mint/50">
              <AppIcon name="gamepad" size={20} />
            </span>
            <h3 className="font-bold text-base text-ink">
              {t("2. Trắc nghiệm & Game ghép cặp", "2. Quizzes & Matching Mini-Games")}
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t(
              "Phản xạ tức thì với lời giải thích chi tiết (BR-05) sau mỗi câu hỏi và ghi nhớ mặt chữ Hán qua trò chơi ghép cặp hỗ trợ phím tắt.",
              "Instant feedback with detailed explanations (BR-05) and interactive Hanzi-meaning pair matching with keyboard shortcuts."
            )}
          </p>
        </div>

        <div className="surface p-5 space-y-2">
          <div className="flex items-center gap-2.5 text-forest">
            <span className="grid size-9 place-items-center rounded-xl bg-mint/50">
              <AppIcon name="trophy" size={20} />
            </span>
            <h3 className="font-bold text-base text-ink">
              {t("3. Thử thách tuần & Bảng xếp hạng", "3. Weekly Challenges & Leaderboard")}
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t(
              "Mỗi lớp có 1 kỳ thi tính hạng mỗi tuần. Công bố bảng xếp hạng minh bạch sau hạn nộp với cơ chế bảo mật danh tính bạn cùng lớp.",
              "One ranked class challenge per week with fair post-deadline leaderboards and classmate privacy protection."
            )}
          </p>
        </div>

        <div className="surface p-5 space-y-2">
          <div className="flex items-center gap-2.5 text-forest">
            <span className="grid size-9 place-items-center rounded-xl bg-mint/50">
              <AppIcon name="micro" size={20} />
            </span>
            <h3 className="font-bold text-base text-ink">
              {t("4. Luyện Nói & Viết chấm Rubric", "4. Speaking & Writing with Rubrics")}
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t(
              "Thu âm trực tiếp trên trình duyệt hoặc nộp bài viết chữ Hán/ảnh chụp viết tay, nhận điểm thành phần và phản hồi chi tiết từ giáo viên.",
              "Record voice directly in the browser or submit Hanzi text/handwritten photos for criterion-by-criterion teacher rubric feedback."
            )}
          </p>
        </div>
      </section>

      {/* Thin elegant separator line */}
      <div className="my-14 h-px w-full bg-line/60" role="separator" />

      {/* FAQ Section - Clean Accordion, no card boxes, no surface borders */}
      <section aria-labelledby="faq-heading">
        <div className="text-center">
          <h2 id="faq-heading" className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
            {t("Câu hỏi thường gặp (FAQ)", "Frequently Asked Questions")}
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            {t(
              "Những thắc mắc phổ biến nhất khi tham gia và học tập cùng KaZhen.",
              "Answers to common questions about learning with KaZhen."
            )}
          </p>
        </div>

        <div className="mt-10 divide-y divide-line/60">
          {FAQ_LIST.map((faq, index) => {
            const isOpen = Boolean(openIds[faq.id]);
            const questionText = t(faq.questionVi, faq.questionEn);
            const answerText = t(faq.answerVi, faq.answerEn);

            return (
              <div key={faq.id} className="py-5">
                <button
                  type="button"
                  onClick={() => toggleFaq(faq.id)}
                  aria-expanded={isOpen}
                  aria-controls={`faq-answer-${faq.id}`}
                  className="flex w-full items-center justify-between gap-4 text-left font-bold text-ink transition-colors hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-4"
                >
                  <span className="text-base sm:text-lg">
                    <span className="mr-2 text-xs font-black text-apricot/80">0{index + 1}.</span>
                    {questionText}
                  </span>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition-transform duration-200 ${
                      isOpen ? "rotate-180 text-forest" : ""
                    }`}
                    aria-hidden="true"
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </span>
                </button>

                {isOpen && (
                  <div
                    id={`faq-answer-${faq.id}`}
                    role="region"
                    className="mt-3 pr-8 text-sm leading-relaxed text-ink-muted sm:text-base sm:leading-7"
                  >
                    {answerText}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom subtle note */}
        <div className="mt-12 text-center text-xs text-ink-muted">
          {t("Bạn còn câu hỏi khác? Hãy gửi thư tới", "Still have questions? Feel free to email")}{" "}
          <a
            href="mailto:quachhoangkha097@gmail.com"
            className="font-medium text-forest underline decoration-peach underline-offset-2 hover:text-[#963c18]"
          >
            quachhoangkha097@gmail.com
          </a>
        </div>
      </section>

      {/* Quick Start Guide Modal */}
      <Modal
        open={showGuideModal}
        onOpenChange={setShowGuideModal}
        title={t("Cẩm nang bắt đầu nhanh với KaZhen", "KaZhen Quick Start Guide")}
        subtitle={t(
          "Lộ trình 4 bước để tận dụng tối đa hệ sinh thái học tiếng Trung",
          "4 simple steps to get the most out of KaZhen"
        )}
        closeLabel={t("Đóng", "Close")}
        footer={
          <Link href="/" className="primary min-h-10 px-5 text-xs font-semibold">
            {t("Vào bài học ngay", "Go to Lessons")}
          </Link>
        }
      >
        <div className="space-y-4 text-sm text-ink">
          <div className="rounded-xl border border-lavender bg-canvas p-4 space-y-3 text-xs leading-relaxed">
            <div>
              <p className="font-bold text-forest">{t("Bước 1: Khám phá bài học & Chế độ Đọc tập trung", "Step 1: Explore Lessons & Focus Reader")}</p>
              <p className="text-ink-muted mt-0.5">
                {t(
                  "Tại mục Bài học, bấm 'Xem nhanh' để đọc tóm tắt cấu trúc bài hoặc mở bài học để bật/tắt Pinyin, Nghĩa Việt và phóng to toàn màn hình.",
                  "In Lessons, click 'Quick Preview' to inspect lesson structure or open a lesson to toggle Pinyin, translation, and full-screen reading."
                )}
              </p>
            </div>
            <div>
              <p className="font-bold text-forest">{t("Bước 2: Hoàn thành Trắc nghiệm & Ghép cặp (>= 70%)", "Step 2: Pass Quizzes & Matching (>= 70%)")}</p>
              <p className="text-ink-muted mt-0.5">
                {t(
                  "Mỗi hoạt động vượt qua lần đầu với điểm từ 70% trở lên sẽ mang về +10 EXP và nối dài Chuỗi ngày học (Streak).",
                  "Passing an activity for the first time with >= 70% awards +10 EXP and extends your daily streak."
                )}
              </p>
            </div>
            <div>
              <p className="font-bold text-forest">{t("Bước 3: Tham gia Lớp học bằng Mã mời", "Step 3: Join a Class via Invite Code")}</p>
              <p className="text-ink-muted mt-0.5">
                {t(
                  "Chuyển sang mục Lớp học, bấm 'Tham gia lớp bằng mã mời' để mở khóa bài giảng riêng, Thử thách tuần và Bài tập Nói/Viết của giáo viên.",
                  "Open Classes and click 'Join with Class Code' to unlock private class lessons, Weekly Challenges, and Speaking/Writing assignments."
                )}
              </p>
            </div>
            <div>
              <p className="font-bold text-forest">{t("Bước 4: Theo dõi Phản hồi Rubric & Tiến độ", "Step 4: Track Rubric Feedback & Progress")}</p>
              <p className="text-ink-muted mt-0.5">
                {t(
                  "Bấm vào biểu tượng Chuỗi ngày / EXP trên thanh công cụ bất cứ lúc nào để xem tổng quan tiến độ học tập của bạn.",
                  "Click the Streak / EXP pill in the top header anytime to inspect your learning progress summary."
                )}
              </p>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
