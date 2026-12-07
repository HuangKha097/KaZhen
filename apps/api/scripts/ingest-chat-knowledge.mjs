import "reflect-metadata";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { mongo } from "mongoose";
import { databaseConfig } from "../dist/database/database-config.js";
import { extractReviewPages, PDF_REVIEW_MAX_BYTES, validateReviewPdf } from "../dist/pdf-review/pdf-review-document.js";
import { createImageReaders, loadPdfReviewModels } from "../dist/pdf-review/ai-service-client.js";
import { embedKnowledge, embeddingVersion, knowledgeCollection, knowledgeTerms } from "../dist/chat/chat-knowledge.js";

const [id, role, title, file, start, end, ocrOption] = process.argv.slice(2);
if (!id || !/^[a-z0-9-]{1,60}$/.test(id)) throw new Error("Pass a document ID of 1–60 lowercase letters, digits or hyphens.");
const config = databaseConfig();
const client = new mongo.MongoClient(config.uri, { serverSelectionTimeoutMS: 10_000 });
try {
  const docs = client.db(config.dbName).collection(knowledgeCollection);
  if (role === "--delete" && !title) {
    const result = await docs.deleteOne({ _id: id });
    console.log(`Removed ${result.deletedCount} knowledge document(s).`);
  } else {
    if (!["public", "student", "teacher", "admin"].includes(role) || !title?.trim() || title.length > 140 ||
      !file || extname(file).toLowerCase() !== ".pdf" || !start || !end || (ocrOption && ocrOption !== "--ocr")) {
      throw new Error("Usage: ingest-chat-knowledge <id> <public|student|teacher|admin> <title> <approved.pdf> <first page> <last page> [--ocr]");
    }
    const first = Number(start), last = Number(end);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last - first >= 80) {
      throw new Error("Select an explicit range at most 80 pages long.");
    }
    const info = await stat(file);
    if (!info.isFile() || info.size > PDF_REVIEW_MAX_BYTES) throw new Error("Select a local PDF of at most 25 MiB.");
    const bytes = await readFile(file);
    validateReviewPdf({ buffer: bytes });
    const version = 1;
    const hash = createHash("sha256").update(bytes).update(JSON.stringify([role, title, first, last, version, ocrOption ?? "text"])).digest("hex");
    const useEmbedding = !!process.env.CHAT_EMBEDDING_BASE_URL?.trim();
    const current = await docs.findOne({ _id: id, hash }, { projection: { chunks: 1, embeddingVersion: 1 } });
    if (current && (!useEmbedding || current.embeddingVersion === embeddingVersion)) {
      console.log("Knowledge document is already up to date.");
    } else {
      const signal = AbortSignal.timeout(ocrOption ? 360_000 : 90_000);
      let recognize;
      if (ocrOption && !current) {
        const { model, ocr } = await loadPdfReviewModels(signal);
        if (!ocr) throw new Error("The configured AI Service does not have an OCR model.");
        recognize = createImageReaders(model, ocr, signal).recognize;
      }
      const { pages, skippedPages } = current ? { pages: [], skippedPages: [] } : await extractReviewPages(bytes, { startPage: first, endPage: last }, signal, {
        recognize, ocrLimit: recognize ? 10 : 0,
      });
      const chunks = current?.chunks ?? [];
      for (const { page, text } of pages) {
        for (const sentence of text.slice(0, 12_000).match(/[^。！？.!?]+[。！？.!?]?/gu) ?? []) {
          const words = [...sentence.trim()];
          for (let pos = 0; pos < words.length; pos += 600) {
            const excerpt = words.slice(pos, pos + 600).join("");
            const terms = knowledgeTerms(excerpt);
            if (terms.length) chunks.push({ page, text: excerpt, terms });
          }
        }
      }
      if (!chunks.length) throw new Error("No searchable text in the approved page range.");
      if (chunks.length > 3_000) throw new Error("This range creates more than 3,000 chunks. Import fewer pages.");
      if (useEmbedding) {
        const embeddingDeadline = AbortSignal.timeout(240_000);
        for (let start = 0; start < chunks.length; start += 16) {
          const batch = chunks.slice(start, start + 16);
          const vectors = await embedKnowledge(batch.map(chunk => chunk.text), "passage", embeddingDeadline);
          batch.forEach((chunk, index) => { chunk.vector = mongo.Binary.fromFloat32Array(Float32Array.from(vectors[index])); });
        }
        await docs.createIndex({ audience: 1, embeddingVersion: 1, updatedAt: -1 });
      }
      await docs.createIndex({ audience: 1, terms: 1 });
      const result = await docs.replaceOne(current ? { _id: id, hash } : { _id: id }, { _id: id, title: title.trim(), audience: role, hash, version,
        sourceType: "approved_pdf", updatedAt: new Date(), chunks, ...(useEmbedding ? { embeddingVersion } : {}),
        terms: [...new Set(chunks.flatMap(chunk => chunk.terms))] }, { upsert: !current });
      if (!result.matchedCount && !result.upsertedCount) throw new Error("Knowledge changed during indexing. Run the import again.");
      console.log(`Indexed ${chunks.length} chunks from approved PDF text.`);
      if (skippedPages.length) console.log(`Skipped pages with insufficient text: ${skippedPages.join(", ")}.`);
    }
  }
} finally { await client.close(); }
