import { z } from "zod";

type Translate = (vi: string, en: string) => string;

export function classCodeSchema(t: Translate, optional = false) {
  return z.string().trim().toUpperCase().refine(code => (optional && !code) || /^[A-Z0-9_-]{4,16}$/.test(code), t(
    "Mã lớp cần từ 4 đến 16 ký tự, gồm chữ cái, số, dấu gạch ngang hoặc gạch dưới.",
    "Use 4–16 letters, numbers, hyphens, or underscores for the class code.",
  ));
}

export function classFormSchema(t: Translate) {
  return z.object({
    name: z.string().trim()
      .min(2, t("Tên lớp cần ít nhất 2 ký tự.", "Enter at least 2 characters for the class name."))
      .max(100, t("Tên lớp tối đa 100 ký tự.", "Use up to 100 characters for the class name.")),
    code: classCodeSchema(t, true),
  });
}

export function lessonFormSchema(t: Translate) {
  return z.object({
    title: z.string().trim()
      .min(1, t("Nhập tiêu đề bài học.", "Enter the lesson title."))
      .max(200, t("Tiêu đề bài học tối đa 200 ký tự.", "Use up to 200 characters for the lesson title.")),
    description: z.string().trim().max(1000, t("Mô tả tối đa 1.000 ký tự.", "Use up to 1,000 characters for the description.")),
    scope: z.enum(["public", "class"]),
    classId: z.string(),
  }).refine(form => form.scope !== "class" || Boolean(form.classId), {
    path: ["classId"],
    message: t("Chọn lớp học nhận bài.", "Select the class receiving this lesson."),
  });
}

export function lessonActivitySchema(t: Translate) {
  return z.object({
    title: z.string().trim()
      .min(1, t("Nhập tiêu đề hoạt động.", "Enter the activity title."))
      .max(200, t("Tiêu đề hoạt động tối đa 200 ký tự.", "Use up to 200 characters for the activity title.")),
    instructions: z.string().trim().max(1000, t("Hướng dẫn tối đa 1.000 ký tự.", "Use up to 1,000 characters for the instructions.")),
  });
}

export function lessonQuizSchema(t: Translate) {
  return z.object({
    prompt: z.string().trim().min(1, t("Nhập nội dung câu hỏi.", "Enter the question.")),
    options: z.array(z.string()).min(2, t("Nhập ít nhất hai phương án trả lời.", "Enter at least two answer choices.")),
    correctAnswer: z.string().trim(),
    explanation: z.string().trim().min(1, t("Nhập lời giải thích cho đáp án.", "Explain the correct answer.")),
    requiresAudio: z.boolean(),
    audioAssetId: z.string(),
  }).refine(form => form.options.includes(form.correctAnswer), {
    path: ["correctAnswer"],
    message: t("Chọn đáp án đúng trong các phương án đã nhập.", "Choose the correct answer from your options."),
  }).refine(form => !form.requiresAudio || Boolean(form.audioAssetId), {
    path: ["audioAssetId"],
    message: t("Đính kèm tệp âm thanh cho câu hỏi nghe.", "Attach an audio file to the listening question."),
  });
}

export function lessonMatchingSchema(t: Translate) {
  return z.array(z.object({
    prompt: z.string().trim(),
    pinyin: z.string().trim(),
    translation: z.string().trim(),
  })).min(2, t("Nhập ít nhất hai cặp từ và nghĩa hoàn chỉnh.", "Enter at least two complete word and meaning pairs."));
}

export function openActivityFormSchema(t: Translate) {
  return z.object({
    title: z.string().trim()
      .min(1, t("Nhập tiêu đề bài tập.", "Enter the assignment title."))
      .max(200, t("Tiêu đề tối đa 200 ký tự.", "Use up to 200 characters for the title.")),
    instructions: z.string().trim()
      .min(1, t("Nhập hướng dẫn làm bài.", "Enter the assignment instructions."))
      .max(5000, t("Hướng dẫn tối đa 5.000 ký tự.", "Use up to 5,000 characters for the instructions.")),
  });
}

export function openActivityEditSchema(t: Translate) {
  const scoreMessage = t("Điểm tối đa và trọng số phải từ 0,1 đến 100.", "Maximum scores and weights must be between 0.1 and 100.");
  const range = z.number({ error: scoreMessage }).min(0.1, scoreMessage).max(100, scoreMessage);
  return openActivityFormSchema(t).extend({
    rubric: z.array(z.object({
      id: z.string(),
      name: z.string().trim()
        .min(1, t("Nhập tên tiêu chí chấm.", "Enter the criterion name."))
        .max(100, t("Tên tiêu chí tối đa 100 ký tự.", "Use up to 100 characters for a criterion name.")),
      description: z.string().trim().max(500, t("Mô tả tiêu chí tối đa 500 ký tự.", "Use up to 500 characters for a criterion description.")).optional(),
      maxScore: range,
      weight: range,
    })),
    opensAt: z.string().nullable(),
    deadline: z.string().nullable(),
  }).refine(form => !form.opensAt || !form.deadline || form.opensAt < form.deadline, {
    message: t("Chọn hạn nộp sau giờ mở bài.", "Choose a deadline after the opening time."),
    path: ["deadline"],
  });
}

export function challengeFormSchema(t: Translate) {
  const dateMessage = t("Chọn giờ mở đề và hạn nộp.", "Choose the start time and deadline.");
  const weekMessage = t("Chọn tuần từ 1 đến 53.", "Choose a week from 1 to 53.");
  const yearMessage = t("Chọn năm từ 2020 đến 2100.", "Choose a year from 2020 to 2100.");
  const optionCountMessage = t("Mỗi câu cần từ 2 đến 6 phương án trả lời.", "Each question needs 2–6 answer choices.");
  const correctAnswerMessage = t("Chọn đáp án đúng trong các phương án đã nhập.", "Choose the correct answer from your options.");
  return z.object({
    weekNumber: z.number({ error: weekMessage }).int(weekMessage).min(1, weekMessage).max(53, weekMessage),
    year: z.number({ error: yearMessage }).int(yearMessage).min(2020, yearMessage).max(2100, yearMessage),
    title: z.string().trim()
      .min(1, t("Nhập tiêu đề thử thách.", "Enter the challenge title."))
      .max(100, t("Tiêu đề thử thách tối đa 100 ký tự.", "Use up to 100 characters for the challenge title.")),
    startAt: z.iso.datetime({ error: dateMessage }),
    deadline: z.iso.datetime({ error: dateMessage }),
    questions: z.array(z.object({
      questionId: z.string().optional(),
      prompt: z.string().trim().min(1, t("Nhập nội dung câu hỏi.", "Enter the question."))
        .max(500, t("Câu hỏi tối đa 500 ký tự.", "Use up to 500 characters for the question.")),
      options: z.array(z.string().trim().min(1, t("Điền đủ các phương án trả lời.", "Fill in all answer choices."))).min(2, optionCountMessage).max(6, optionCountMessage),
      correctIndex: z.number({ error: correctAnswerMessage }).int(correctAnswerMessage).nonnegative(correctAnswerMessage),
      explanation: z.string().trim().min(1, t("Nhập lời giải thích cho đáp án.", "Explain the correct answer."))
        .max(2000, t("Lời giải thích tối đa 2.000 ký tự.", "Use up to 2,000 characters for the explanation.")),
      audioAssetId: z.string().nullable(),
    }).refine(question => question.correctIndex < question.options.length, {
      message: correctAnswerMessage,
      path: ["correctIndex"],
    })).max(50, t("Mỗi thử thách có tối đa 50 câu hỏi.", "Use up to 50 questions per challenge.")),
  }).refine(form => form.startAt < form.deadline, {
    message: t("Chọn hạn nộp sau giờ mở đề.", "Choose a deadline after the start time."),
    path: ["deadline"],
  });
}

const audioMimeByExtension = new Map([
  ["mp3", "audio/mpeg"],
  ["wav", "audio/wav"],
  ["m4a", "audio/mp4"],
]);
const audioMimes = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave", "audio/mp4", "audio/x-m4a"]);

function audioMime(file: File) {
  const mime = file.type.toLowerCase();
  return audioMimes.has(mime) ? mime : audioMimeByExtension.get(file.name.split(".").pop()?.toLowerCase() ?? "");
}

export function audioFileSchema(t: Translate) {
  return z.file()
    .min(1, t("Tệp âm thanh đang trống. Hãy chọn tệp khác.", "The audio file is empty. Choose another file."))
    .max(20_000_000, t("Tệp âm thanh tối đa 20 MB. Hãy chọn tệp nhỏ hơn.", "Choose an audio file of 20 MB or less."))
    .refine(file => Boolean(audioMime(file)), t("Chọn tệp MP3, WAV hoặc M4A.", "Choose an MP3, WAV, or M4A file."))
    .transform(file => ({ file, mime: audioMime(file)! }));
}

export function assessmentFormSchema(t: Translate, publish: boolean, regrade: boolean) {
  return z.object({
    criteria: z.array(z.object({
      criterionId: z.string(),
      name: z.string(),
      maxScore: z.number(),
      score: z.string().trim(),
      feedback: z.string().trim().max(2000, t("Nhận xét mỗi tiêu chí tối đa 2.000 ký tự.", "Use up to 2,000 characters per criterion.")),
    }).superRefine(({ name, score, maxScore }, ctx) => {
      if (!score && !publish) return;
      const value = Number(score);
      if (!score || !Number.isFinite(value) || value < 0 || value > maxScore) {
        ctx.addIssue({ code: "custom", path: ["score"], message: t(
          `Nhập điểm từ 0 đến ${maxScore} cho tiêu chí “${name}”.`,
          `Enter a score between 0 and ${maxScore} for “${name}”.`,
        ) });
      }
    })),
    overallFeedback: z.string().trim()
      .min(publish ? 1 : 0, t("Nhập nhận xét tổng trước khi công bố điểm.", "Enter overall feedback before publishing."))
      .max(5000, t("Nhận xét tổng tối đa 5.000 ký tự.", "Use up to 5,000 characters for overall feedback.")),
    reason: z.string().trim()
      .min(regrade ? 1 : 0, t("Nhập lý do chấm lại.", "Enter the reason for regrading."))
      .max(1000, t("Lý do chấm lại tối đa 1.000 ký tự.", "Use up to 1,000 characters for the regrade reason.")),
  });
}
