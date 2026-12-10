import { Fragment, type ReactNode } from "react";

function inline(text: string): ReactNode[] {
  // Deliberately limited to emphasis/code. Links, images and HTML stay escaped text.
  const pieces = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_)/gu);
  return pieces.map((piece, index) => {
    if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2) return <code key={index}>{piece.slice(1, -1)}</code>;
    if (/^(?:\*\*[^*\n]+\*\*|__[^_\n]+__)$/u.test(piece)) return <strong key={index}>{piece.slice(2, -2)}</strong>;
    if (/^(?:\*[^*\n]+\*|_[^_\n]+_)$/u.test(piece)) return <em key={index}>{piece.slice(1, -1)}</em>;
    return piece;
  });
}

export function ChatMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/gu, "\n").split("\n");
  const blocks: ReactNode[] = [];
  for (let index = 0; index < lines.length;) {
    const line = lines[index]!;
    if (!line.trim()) { index++; continue; }
    if (/^```/u.test(line)) {
      const content: string[] = []; index++;
      while (index < lines.length && !/^```\s*$/u.test(lines[index]!)) content.push(lines[index++]!);
      if (index < lines.length) index++;
      else content.unshift(line); // Incomplete fences retain their literal content.
      blocks.push(<pre key={blocks.length}><code>{content.join("\n")}</code></pre>); continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+)$/u);
    if (heading) { blocks.push(<h4 key={blocks.length}>{inline(heading[1]!)}</h4>); index++; continue; }
    const list = line.match(/^\s*(?:(\d+)[.)]|([-+*]))\s+(.+)$/u);
    if (list) {
      const ordered = !!list[1]; const items: ReactNode[] = [];
      while (index < lines.length) {
        const row = lines[index]!.match(/^\s*(?:(\d+)[.)]|([-+*]))\s+(.+)$/u);
        if (!row || !!row[1] !== ordered) break;
        items.push(<li key={items.length}>{inline(row[3]!)}</li>); index++;
      }
      blocks.push(ordered ? <ol key={blocks.length} start={Number(list[1])}>{items}</ol> : <ul key={blocks.length}>{items}</ul>); continue;
    }
    const paragraph = [line]; index++;
    while (index < lines.length && lines[index]!.trim() && !/^(?:#{1,6}\s|```|\s*(?:\d+[.)]|[-+*])\s)/u.test(lines[index]!)) paragraph.push(lines[index++]!);
    blocks.push(<p key={blocks.length}>{paragraph.map((value, row) => <Fragment key={row}>{row > 0 && <br />}{inline(value)}</Fragment>)}</p>);
  }
  return <div className="chat-markdown">{blocks}</div>;
}
