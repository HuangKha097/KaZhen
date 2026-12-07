import { mongo } from "mongoose";
import { chatModelText, normalizeChat, type ChatRole } from "./chat-policy.js";

const stop = new Set(["minh", "ban", "cua", "cho", "toi", "voi", "cach", "the", "nao", "giai", "thich",
  "trong", "tieng", "trung", "chinese", "explain", "what", "how", "this", "and", "with", "for"]);
export const knowledgeCollection = "ai_chat_knowledge";
export const embeddingModel = "multilingual-e5-small";
// Change this identifier when the weights, pooling, or preprocessing change.
export const embeddingVersion = "multilingual-e5-small-q8-mean-v1";

export async function embedKnowledge(texts: string[], kind: "query" | "passage", signal = AbortSignal.timeout(3_000)) {
  const base = process.env.CHAT_EMBEDDING_BASE_URL?.trim();
  if (!base) return null;
  const url = URL.parse(base.replace(/\/+$/, "") + "/embeddings");
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid KaZhen embedding endpoint.");
  }
  const response = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error", signal,
    body: JSON.stringify({ model: embeddingModel, input: texts.map(text => `${kind}: ${chatModelText(text).slice(0, 600)}`) }),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("KaZhen embedding model is unavailable.");
  }
  const { data } = await response.json() as { data?: { index: number; embedding: number[] }[] };
  if (!Array.isArray(data) || data.length !== texts.length) throw new Error("Invalid KaZhen embeddings.");
  return data.sort((left, right) => left.index - right.index).map(({ index, embedding }, expected) => {
    if (index !== expected || !Array.isArray(embedding) || embedding.length !== 384 || !embedding.every(Number.isFinite)) {
      throw new Error("Invalid KaZhen embedding vector.");
    }
    const norm = Math.hypot(...embedding);
    if (!norm) throw new Error("Empty KaZhen embedding vector.");
    return embedding.map(value => value / norm);
  });
}

export function knowledgeTerms(text: string) {
  const tokens = normalizeChat(text).match(/[a-z]{2,}|\p{Script=Han}+/gu) ?? [];
  const terms = new Set<string>();
  for (const token of tokens) {
    if (stop.has(token)) continue;
    if (/\p{Script=Han}/u.test(token)) {
      const chars = [...token];
      for (let i = 0; i < chars.length; i++) {
        terms.add(chars[i]);
        if (i > 0) terms.add(chars[i - 1] + chars[i]);
      }
    } else terms.add(token);
  }
  return [...terms];
}

export async function retrievePdfKnowledge(db: mongo.Db, message: string, role: ChatRole) {
  const terms = knowledgeTerms(message).slice(0, 70);
  const audience = { $in: role === "admin" ? ["public"] : ["public", role] };
  const collection = db.collection(knowledgeCollection);
  type Chunk = { id: string; hash: string; title: string; page: number; text: string; score: number };
  const fields = { _id: 0, id: "$_id", hash: 1, title: 1, page: "$chunks.page", text: "$chunks.text" };
  const lexical = terms.length ? collection.aggregate<Chunk>([
    { $match: { audience, terms: { $in: terms } } },
    { $unwind: "$chunks" },
    { $project: { ...fields,
      score: { $size: { $setIntersection: ["$chunks.terms", terms] } } } },
    { $match: { score: { $gte: terms.length > 1 ? 2 : 1 } } },
    { $sort: { score: -1, title: 1, page: 1 } }, { $limit: 3 },
  ], { maxTimeMS: 2_000 }).toArray() : [];
  const semantic = embedKnowledge([message], "query").then(async vectors => {
    const query = vectors?.[0];
    if (!query) return [];
    // shortcut: bounded scan of the newest indexed chunks, move to an audience-filtered vector index as the corpus grows.
    const candidates = await collection.aggregate<Omit<Chunk, "score"> & { vector: mongo.Binary }>([
      { $match: { audience, embeddingVersion } }, { $sort: { updatedAt: -1, _id: 1 } }, { $unwind: "$chunks" },
      { $limit: 800 }, { $project: { ...fields, vector: "$chunks.vector" } },
    ], { maxTimeMS: 2_000 }).toArray();
    return candidates.flatMap(({ vector, ...chunk }) => {
      if (vector?.sub_type !== mongo.Binary.SUBTYPE_VECTOR) return [];
      const coordinates = vector.toFloat32Array();
      if (coordinates.length !== query.length) return [];
      const score = coordinates.reduce((sum, value, index) => sum + value * query[index]!, 0);
      return score >= 0.80 ? [{ ...chunk, score }] : [];
    }).sort((left, right) => right.score - left.score).slice(0, 3);
  }).catch(() => []);
  const [words, similar] = await Promise.all([lexical, semantic]);
  const ranked = [words[0], similar[0], words[1], similar[1], words[2], similar[2]].filter(row => row !== undefined);
  return [...new Map(ranked.map(chunk => [JSON.stringify([chunk.id, chunk.page, chunk.text]), chunk])).values()].slice(0, 3);
}
