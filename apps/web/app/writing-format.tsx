import type { WritingMark } from "./open-activities-api";

const styles = ["bold", "italic", "underline"] as const;
type Style = WritingMark["style"];
const classes = { bold: "font-bold", italic: "italic", underline: "underline" };

export function writingRuns(text: string, marks: WritingMark[] = []) {
  const points = Array.from(text);
  const boundaries = new Map<number, { style: Style; change: number }[]>();
  for (const { from, to, style } of marks) {
    if (!styles.includes(style) || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > points.length) continue;
    boundaries.set(from, [...(boundaries.get(from) ?? []), { style, change: 1 }]);
    boundaries.set(to, [...(boundaries.get(to) ?? []), { style, change: -1 }]);
  }
  const active = { bold: 0, italic: 0, underline: 0 };
  const runs: { text: string; styles: Style[] }[] = [];
  const offsets = [...new Set([0, ...boundaries.keys(), points.length])].sort((a, b) => a - b);
  for (let index = 0; index < offsets.length - 1; index++) {
    const from = offsets[index]!;
    for (const { style, change } of boundaries.get(from) ?? []) active[style] += change;
    runs.push({ text: points.slice(from, offsets[index + 1]).join(""), styles: styles.filter(style => active[style] > 0) });
  }
  return runs;
}

export function FormattedWriting({ text, marks }: { text: string; marks?: WritingMark[] }) {
  return (
    <div lang="zh-Hans" className="whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-4">
      {writingRuns(text, marks).map((part, index) =>
        <span key={index} className={part.styles.map(style => classes[style]).join(" ")}>{part.text}</span>
      )}
    </div>
  );
}
