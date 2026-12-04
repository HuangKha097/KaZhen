export const ACTIVITY_KINDS = {
  quiz: { vi: "Trắc nghiệm", en: "Quiz", icon: "target" },
  matching: { vi: "Ghép từ", en: "Word matching", icon: "puzzle" },
  sentence_order: { vi: "Xếp câu", en: "Sentence building", icon: "menu" },
  dictation: { vi: "Nghe phản xạ", en: "Reflex listening", icon: "headphones" },
  flashcard: { vi: "Lật thẻ", en: "Flashcards", icon: "clipboard" },
} as const;

export type ActivityKind = keyof typeof ACTIVITY_KINDS;
export type InteractiveKind = Exclude<ActivityKind, "quiz">;
export const INTERACTIVE_KINDS = ["matching", "sentence_order", "dictation", "flashcard"] as const;

export function isActivityKind(type: string): type is ActivityKind {
  return Object.hasOwn(ACTIVITY_KINDS, type);
}
