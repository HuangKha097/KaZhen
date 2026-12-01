export const WRITING_STYLES = ["bold", "italic", "underline"] as const;
export type WritingMark = { from: number; to: number; style: (typeof WRITING_STYLES)[number] };

export function validWritingMarks(text: string, marks: readonly WritingMark[]): boolean {
  const length = Array.from(text).length;
  return marks.every(mark => mark != null && Number.isInteger(mark.from) && Number.isInteger(mark.to) &&
    mark.from >= 0 && mark.from < mark.to && mark.to <= length && WRITING_STYLES.includes(mark.style));
}
