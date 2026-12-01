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
