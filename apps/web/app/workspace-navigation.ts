export const TEACHER_NAVIGATION = [
  { id: "lessons", icon: "book", vi: "Học liệu", en: "Lessons" },
  { id: "classes", icon: "classes", vi: "Lớp học", en: "Classes" },
  { id: "audio", icon: "audio", vi: "Audio", en: "Audio" },
  { id: "challenges", icon: "calendar", vi: "Thử thách tuần", en: "Challenges" },
] as const;

export function teacherSection(value: string | null) {
  return TEACHER_NAVIGATION.find((item, index) => item.id === value || String(index) === value)?.id || "lessons";
}
