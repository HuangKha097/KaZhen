export const TEACHER_NAVIGATION = [
  { id: "lessons", icon: "book", vi: "Bài Nghe & Đọc", en: "Listening & Reading", shortVi: "Nghe & Đọc", shortEn: "Listen & Read" },
  { id: "classes", icon: "classes", vi: "Lớp học", en: "Classes", shortVi: "Lớp học", shortEn: "Classes" },
  { id: "audio", icon: "audio", vi: "Audio", en: "Audio", shortVi: "Audio", shortEn: "Audio" },
  { id: "challenges", icon: "calendar", vi: "Thử thách tuần", en: "Challenges", shortVi: "Thử thách", shortEn: "Challenges" },
  { id: "open-activities", icon: "edit", vi: "Bài nói & viết", en: "Speaking & Writing", shortVi: "Nói & Viết", shortEn: "Speak & Write" },
] as const;

export function teacherSection(value: string | null) {
  return TEACHER_NAVIGATION.find((item, index) => item.id === value || String(index) === value)?.id || "lessons";
}

export const teacherScreens = {
  new: ["Tạo mới", "Create"],
  pdf: ["Soạn từ PDF", "Create from PDF"],
  details: ["Thông tin bài học", "Lesson details"],
  practice: ["Câu hỏi & luyện tập", "Questions & practice"],
  add: ["Thêm hoạt động", "Add activity"],
  preview: ["Xem trước", "Preview"],
  results: ["Kết quả lớp", "Class results"],
  members: ["Thành viên", "Members"],
  edit: ["Chỉnh sửa", "Edit"],
  manage: ["Quản lý bài tập", "Manage assignment"],
  leaderboard: ["Bảng xếp hạng", "Leaderboard"],
  grade: ["Chấm bài", "Grading"],
} as const;

export function validTeacherPath([section, record, screen, ...rest]: string[]) {
  if (!TEACHER_NAVIGATION.some(item => item.id === section) || rest.length) return false;
  if (!record) return true;
  if (section === "audio") return false;
  if (!screen) return record === "new" || (record === "pdf" && section === "lessons");
  if (record === "new") return section === "challenges" && ["pdf", "preview"].includes(screen);
  if (record === "pdf") return false;
  const screens: Record<string, string[]> = {
    lessons: ["details", "practice", "add", "edit", "pdf", "preview", "results"],
    classes: ["members"], challenges: ["edit", "preview", "pdf", "leaderboard"],
    "open-activities": ["manage", "edit", "grade"],
  };
  return screens[section]?.includes(screen) ?? false;
}
