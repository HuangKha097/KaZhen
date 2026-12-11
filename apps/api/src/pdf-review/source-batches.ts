import { cleanSource } from "./pdf-review-document.js";
import type { SourcePage } from "./pdf-review-types.js";

const MODEL_SOURCE_CHARS = 6_000;
const PAGES_PER_BATCH = 32;
const COMPACT_PAGES_PER_BATCH = 12;
const LONG_DOCUMENT_PAGES = 48;
export const QUESTIONS_PER_CALL = 5;

type DraftBatch = { pages: SourcePage[]; quotas: number[] };

function sourceExcerpt(text: string, budget: number, terms: string[]): string {
  if (text.length <= budget) return text;
  const imageLabel = "Image observations: ";
  const nativeLabel = "\nPage text: ";
  const split = text.indexOf(nativeLabel);
  const contentBudget = budget - imageLabel.length - nativeLabel.length;
  if (text.startsWith(imageLabel) && split >= 0 && contentBudget >= 72) {
    const visual = text.slice(imageLabel.length, split);
    const native = text.slice(split + nativeLabel.length);
    let nativeBudget = Math.min(native.length, Math.ceil(contentBudget * 0.6));
    const visualBudget = Math.min(visual.length, contentBudget - nativeBudget);
    nativeBudget = Math.min(native.length, contentBudget - visualBudget);
    return imageLabel + sourceExcerpt(visual, visualBudget, terms) + nativeLabel + sourceExcerpt(native, nativeBudget, terms);
  }
  const prefixLength = Math.floor(budget * 0.45);
  const separator = "\n[…]\n";
  const restLength = budget - prefixLength - separator.length;
  if (restLength < 72) return text.slice(0, budget);
  const lower = text.toLowerCase();
  const hit = terms.map(term => lower.indexOf(term, prefixLength + Math.floor(restLength / 3))).find(index => index >= 0);
  const start = hit === undefined ? Math.floor((text.length - restLength) / 2) : Math.max(prefixLength, hit - Math.floor(restLength / 3));
  if (start <= prefixLength) return text.slice(0, budget);
  return text.slice(0, prefixLength).replace(/[\uD800-\uDBFF]$/u, "") + separator + text.slice(start, start + restLength).replace(/^[\uDC00-\uDFFF]/u, "");
}

function selectRepresentativePages(pages: SourcePage[], limit: number, terms: string[]) {
  if (pages.length <= limit) return pages;
  const ranked = pages.map(page => {
    const text = cleanSource([page.text, ...(page.knowledge ?? [])].join("\n")).toLowerCase();
    const matches = terms.filter(term => text.includes(term)).length;
    return { page, score: matches * 1_000 + Math.min(text.length, 600) };
  });

  const bestPage = ranked.reduce((best, candidate) => candidate.score > best.score ? candidate : best);
  const selected = new Set([bestPage.page.sourceId]);
  const remaining = ranked.filter(candidate => !selected.has(candidate.page.sourceId));
  const slots = limit - selected.size;
  for (let index = 0; index < slots; index++) {
    const first = Math.floor(index * remaining.length / slots);
    const last = Math.floor((index + 1) * remaining.length / slots);
    // Choose useful text across the document instead of concentrating on adjacent pages.
    const best = remaining.slice(first, last).reduce((best, candidate) => candidate.score > best.score ? candidate : best);
    selected.add(best.page.sourceId);
  }
  return pages.filter(page => selected.has(page.sourceId));
}

function sampleBatchPages(group: SourcePage[], quotas: number[], limit: number, terms: string[]) {
  if (group.length <= limit) return group;
  const sources = quotas.map((quota, fileIndex) => ({ quota, pages: group.filter(page => page.fileIndex === fileIndex), limit: 0 }));
  // Share the source budget by question quota and redistribute slots a short file cannot use.
  for (let slot = 0; slot < limit; slot++) {
    const next = sources.filter(source => source.limit < source.pages.length).reduce((best, source) =>
      source.quota / (source.limit + 1) > best.quota / (best.limit + 1) ? source : best);
    next.limit++;
  }
  return sources.flatMap(source => source.limit ? selectRepresentativePages(source.pages, source.limit, terms) : []);
}

export function planSourceBatches(pages: SourcePage[], quotas: number[], requirements?: string, usedPages?: Set<number>): DraftBatch[] {
  const count = quotas.reduce((total, quota) => total + quota, 0);
  const terms = [...new Set(requirements?.normalize("NFC").toLowerCase().match(/\p{Script=Han}{2,}|[\p{L}]{4,}/gu) ?? [])];
  const wanted = Math.ceil(count / QUESTIONS_PER_CALL);
  const compact = !!usedPages || pages.length > Math.max(LONG_DOCUMENT_PAGES, wanted * COMPACT_PAGES_PER_BATCH);
  const batchCount = compact ? wanted : Math.min(count, Math.max(wanted, Math.ceil(pages.length / PAGES_PER_BATCH)));
  const leftByFile = quotas.slice();
  let remaining = count;
  let nextFile = 0;
  const batches: DraftBatch[] = Array.from({ length: batchCount }, (_, index) => {
    const targets = quotas.map(() => 0);
    const size = Math.ceil(remaining / (batchCount - index));
    for (let slot = 0; slot < size; slot++) {
      while (leftByFile[nextFile] === 0) nextFile = (nextFile + 1) % quotas.length;
      leftByFile[nextFile] = leftByFile[nextFile]! - 1;
      targets[nextFile] = targets[nextFile]! + 1;
      nextFile = (nextFile + 1) % quotas.length;
    }
    remaining -= size;
    return { pages: [], quotas: targets };
  });

  for (const [fileIndex, quota] of quotas.entries()) {
    if (!quota) continue;
    const groups = batches.filter(batch => batch.quotas[fileIndex]);
    const all = pages.filter(page => page.fileIndex === fileIndex);
    const unused = usedPages ? all.filter(page => !usedPages.has(page.sourceId)) : all;
    const from = unused.length >= groups.length ? unused : all;
    const short = from.length < groups.length;
    const sources = short ? from.flatMap(page => (page.text.match(/.{1,3000}(?:\s+|$)|.{1,3000}/gu) ?? [page.text])
      .filter(text => text.trim()).map(text => ({ ...page, text: text.trim() }))) : from;
    for (const [index, group] of groups.entries()) {
      const start = Math.floor(index * sources.length / groups.length);
      const end = short ? start + 1 : Math.floor((index + 1) * sources.length / groups.length);
      group.pages.push(...sources.slice(start, end));
    }
  }
  return batches.map(({ pages: group, quotas }) => {
    const questions = quotas.reduce((total, quota) => total + quota, 0);
    const hasKnowledge = group.some(page => page.knowledge?.length);
    const limit = compact ? COMPACT_PAGES_PER_BATCH : PAGES_PER_BATCH;
    const batch = sampleBatchPages(group, quotas, hasKnowledge ? Math.min(limit, questions * 2) : limit, terms);
    let remainingChars = compact ? Math.min(MODEL_SOURCE_CHARS, 2_400 + 600 * questions) : MODEL_SOURCE_CHARS;
    const sources = new Map<number, { text: string; knowledge?: string[] }>();
    // Give every page space in the prompt, and share unused space from short pages.
    const size = (page: SourcePage) => page.text.length + (page.knowledge?.join("\n").length ?? 0);
    const byLength = [...batch].sort((a, b) => size(a) - size(b));
    for (const [index, page] of byLength.entries()) {
      const budget = Math.floor(remainingChars / (byLength.length - index));
      const knowledge: string[] = [];
      let knowledgeChars = 0;
      const score = (point: string) => terms.filter(term => point.toLowerCase().includes(term)).length;
      for (const point of [...(page.knowledge ?? [])].sort((a, b) => score(b) - score(a))) {
        if (knowledgeChars + point.length + 1 > Math.floor(budget / 2)) continue;
        knowledge.push(point); knowledgeChars += point.length + 1;
      }
      const excerpt = sourceExcerpt(page.text, budget - knowledgeChars, terms).replace(/[\uD800-\uDBFF]$/u, "").trimEnd();
      sources.set(page.sourceId, { text: excerpt, ...(page.knowledge ? { knowledge } : {}) });
      remainingChars -= excerpt.length + knowledgeChars;
    }
    return { quotas, pages: batch.map(page => ({ ...page, ...sources.get(page.sourceId)! })) };
  });
}
