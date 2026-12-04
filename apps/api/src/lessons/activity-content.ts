import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { ActivityType, ActivityUnit } from "./schemas/activity.schema.js";

export const DICTATION_PLAYBACK_RATES = [1, 0.75] as const;
export const hasHanzi = (text: string) => /\p{Script=Han}/u.test(text);
export const normalizeDictation = (text: string) => text.normalize("NFKC").replace(/[\s\p{P}]/gu, "");
const sentenceSegmenter = new Intl.Segmenter("zh", { granularity: "sentence" });

export function splitSentences(text: string) {
  return Array.from(sentenceSegmenter.segment(text), ({ segment }) => segment.trim()).filter(Boolean);
}

export function validateNewActivityUnits(type: ActivityType, units: ActivityUnit[]) {
  if (type === "quiz" || type === "matching") return;

  const ids = new Set<string>();
  for (const unit of units) {
    const { id, prompt, correctAnswer, options = [] } = unit;
    let valid = Boolean(id && id.trim() === id && prompt?.trim() && correctAnswer?.trim() && !ids.has(id));
    if (type === "sentence_order") {
      valid &&= hasHanzi(correctAnswer) && splitSentences(correctAnswer).length === 1 &&
        options.length >= 2 && new Set(options).size >= 2 &&
        options.every(tile => tile.trim()) && options.join("") === correctAnswer && Boolean(unit.explanation?.trim());
    } else if (type === "dictation") {
      valid &&= hasHanzi(correctAnswer) && correctAnswer.length <= 120 && splitSentences(correctAnswer).length === 1 &&
        Boolean(unit.audioAssetId?.trim() && unit.explanation?.trim());
    } else {
      valid &&= hasHanzi(prompt) && Boolean(unit.pinyin?.trim());
    }
    if (!valid) {
      throw new BadRequestException({ code: "ACTIVITY_INVALID_UNIT", message: `Invalid ${type} unit. Check its answer, cards, audio or feedback.` });
    }
    ids.add(id);
  }
}

export function learnerActivityUnit(type: ActivityType, unit: ActivityUnit, answered = false) {
  let options = unit.options ?? [];
  if (type === "sentence_order") {
    options = options.map((text, index) => ({ text, key: createHash("sha256").update(`${unit.id}:${index}`).digest("hex") }))
      .sort((first, second) => first.key.localeCompare(second.key))
      .map(tile => tile.text);
    if (options.join("") === unit.correctAnswer) {
      const different = options.findIndex(tile => tile !== options[0]);
      if (different > 0) [options[0], options[different]] = [options[different]!, options[0]!];
    }
  }
  if (type === "dictation" || type === "flashcard") options = [];
  return {
    id: unit.id,
    prompt: unit.prompt,
    pinyin: (type === "dictation" || type === "sentence_order") && !answered ? "" : unit.pinyin ?? "",
    translation: type === "flashcard" ? unit.correctAnswer :
      (type === "dictation" || type === "sentence_order") && !answered ? "" : unit.translation ?? "",
    audioAssetId: unit.audioAssetId ?? null,
    options,
    requiresAudio: type === "dictation" || Boolean(unit.requiresAudio),
    ...(unit.pdfImageId ? { hasPdfImage: true } : {}),
  };
}
