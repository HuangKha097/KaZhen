"use client";

import { Bold, Italic, Underline, Undo2, Redo2 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { WritingMark } from "./open-activities-api";
import { useUi } from "./ui-provider";
import { writingRuns } from "./writing-format";

type Note = { text: string; textMarks: WritingMark[] };
const tags = { bold: "strong", italic: "em", underline: "u" } as const;
const toolbar = [
  { command: "bold", Icon: Bold, vi: "In đậm", en: "Bold" },
  { command: "italic", Icon: Italic, vi: "In nghiêng", en: "Italic" },
  { command: "underline", Icon: Underline, vi: "Gạch chân", en: "Underline" },
  { command: "undo", Icon: Undo2, vi: "Hoàn tác", en: "Undo" },
  { command: "redo", Icon: Redo2, vi: "Làm lại", en: "Redo" },
] as const;

function readNote(editor: HTMLElement): Note {
  let raw = "";
  const ranges: WritingMark[] = [];
  const append = (text: string, marks: WritingMark["style"][]) => {
    const from = raw.length;
    raw += text.replace(/\u00a0/g, " ");
    for (const style of marks) {
      if (raw.length > from) ranges.push({ from, to: raw.length, style });
    }
  };

  const readChildren = (parent: HTMLElement, inherited: WritingMark["style"][]) => {
    let previousBlock = false;
    parent.childNodes.forEach((node, index) => {
      const element = node instanceof HTMLElement ? node : null;
      const block = element?.matches("div,p") ?? false;
      if (index > 0 && (block || previousBlock)) append("\n", []);
      previousBlock = block;
      if (node.nodeType === Node.TEXT_NODE) {
        append(node.textContent ?? "", inherited);
      } else if (element?.tagName === "BR") {
        if (parent.childNodes.length > 1) append("\n", inherited);
      } else if (element) {
        const next = new Set(inherited);
        const { tagName, style } = element;
        if (tagName === "B" || tagName === "STRONG" || style.fontWeight === "bold" || Number(style.fontWeight) >= 600) next.add("bold");
        if (tagName === "I" || tagName === "EM" || style.fontStyle === "italic") next.add("italic");
        if (tagName === "U" || style.textDecorationLine.includes("underline")) next.add("underline");
        readChildren(element, [...next]);
      }
    });
  };
  readChildren(editor, []);

  const text = raw.normalize("NFC");
  const offsets = new Map<number, number>();
  const offset = (index: number) => {
    const known = offsets.get(index);
    if (known !== undefined) return known;
    const value = Array.from(raw.slice(0, index).normalize("NFC")).length;
    offsets.set(index, value);
    return value;
  };
  const textMarks: WritingMark[] = [];
  for (const style of Object.keys(tags) as WritingMark["style"][]) {
    let last: WritingMark | undefined;
    for (const range of ranges) {
      if (range.style !== style) continue;
      const from = offset(range.from), to = offset(range.to);
      if (from >= to) continue;
      if (last?.to === from) last.to = to;
      else {
        last = { from, to, style };
        textMarks.push(last);
      }
    }
  }
  return { text, textMarks };
}

export function WritingNote({ text, textMarks, disabled, onChange, onComposing }: {
  text: string;
  textMarks?: WritingMark[];
  disabled: boolean;
  onChange: (text: string, marks: WritingMark[]) => void;
  onComposing: (composing: boolean) => void;
}) {
  const { t } = useUi();
  const editor = useRef<HTMLDivElement>(null);
  const selection = useRef<Range | null>(null);
  const composing = useRef(false);
  const entered = useRef<Note | null>(null);
  const [activeStyles, setActiveStyles] = useState<WritingMark["style"][]>([]);
  const labelId = useId();
  const countId = useId();
  const count = Array.from(text).length;

  useLayoutEffect(() => {
    const element = editor.current;
    if (!element || composing.current) return;
    const marks = textMarks ?? [];
    if (entered.current?.text === text && JSON.stringify(entered.current.textMarks) === JSON.stringify(marks)) return;
    const content = document.createDocumentFragment();
    for (const part of writingRuns(text, marks)) {
      let node: Node = document.createTextNode(part.text);
      for (const style of part.styles) {
        const wrapper = document.createElement(tags[style]);
        wrapper.append(node);
        node = wrapper;
      }
      content.append(node);
    }
    element.replaceChildren(content);
    selection.current = null;
    entered.current = { text, textMarks: marks };
  }, [text, textMarks]);

  function rememberSelection() {
    const current = window.getSelection();
    if (!current?.rangeCount || !editor.current?.contains(current.anchorNode) || !editor.current.contains(current.focusNode)) return;
    selection.current = current.getRangeAt(0).cloneRange();
    setActiveStyles((Object.keys(tags) as WritingMark["style"][]).filter(style => document.queryCommandState(style)));
  }

  function save() {
    if (!editor.current || composing.current) return;
    entered.current = readNote(editor.current);
    onChange(entered.current.text, entered.current.textMarks);
    rememberSelection();
  }

  function format(command: (typeof toolbar)[number]["command"]) {
    if (disabled || composing.current) return;
    editor.current?.focus();
    const current = window.getSelection();
    if (selection.current && current && editor.current?.contains(selection.current.commonAncestorContainer)) {
      current.removeAllRanges();
      current.addRange(selection.current);
    }
    document.execCommand(command);
    save();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-muted">
        <span id={labelId} className="font-bold text-ink">{t("Sổ viết chữ Hán", "Chinese writing note")}</span>
        <span id={countId} className={count > 5000 ? "font-bold text-red-700" : undefined}>{count} / 5000 {t("ký tự", "characters")}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-white focus-within:border-forest">
        <div role="group" aria-label={t("Định dạng văn bản", "Text formatting")} className="flex flex-wrap gap-1 border-b border-line bg-canvas px-2 py-1">
          {toolbar.map(({ command, Icon, vi, en }) => (
            <button
              key={command}
              type="button"
              title={t(vi, en)}
              aria-label={t(vi, en)}
              aria-pressed={command === "undo" || command === "redo" ? undefined : activeStyles.includes(command)}
              disabled={disabled}
              className="grid size-11 place-items-center rounded-lg text-ink hover:bg-lavender aria-pressed:bg-peach aria-pressed:text-forest"
              onMouseDown={event => event.preventDefault()}
              onClick={() => format(command)}
            >
              <Icon size={18} aria-hidden="true" />
            </button>
          ))}
        </div>
        <div
          ref={editor}
          role="textbox"
          lang="zh-Hans"
          aria-labelledby={labelId}
          aria-describedby={countId}
          aria-multiline="true"
          aria-disabled={disabled}
          contentEditable={!disabled}
          data-placeholder={t("Nhập bài viết của bạn tại đây…", "Write your answer here…")}
          className="writing-note min-h-48 whitespace-pre-wrap break-words p-4 leading-relaxed outline-none focus-visible:outline-none empty:before:pointer-events-none empty:before:text-ink-muted empty:before:content-[attr(data-placeholder)]"
          onInput={save}
          onKeyUp={rememberSelection}
          onPointerUp={rememberSelection}
          onBlur={rememberSelection}
          onCompositionStart={() => { composing.current = true; onComposing(true); }}
          onCompositionEnd={() => { composing.current = false; onComposing(false); save(); }}
          onPaste={event => {
            event.preventDefault();
            document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
            save();
          }}
          onDrop={event => event.preventDefault()}
        />
      </div>
    </div>
  );
}
