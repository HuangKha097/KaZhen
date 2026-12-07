import { open } from "node:fs/promises";

let dictionary: Promise<Map<string, string[]> | null> | undefined;

async function loadDictionary(path: string) {
  const file = await open(path, "r");
  try {
    if ((await file.stat()).size > 32_000_000) return null;
    const entries = new Map<string, string[]>();
    for (const line of (await file.readFile("utf8")).split(/\r?\n/)) {
      const match = /^(\p{Script=Han}{1,12}) (\p{Script=Han}{1,12}) \[([^\]\r\n]{1,90})\] \/(.{1,350})\/$/u.exec(line);
      if (!match || /[<>{}]|https?:/i.test(match[4])) continue;
      const entry = `${match[1]} / ${match[2]} [${match[3]}] ${match[4]}`;
      for (const headword of new Set([match[1], match[2]])) {
        const matches = entries.get(headword) ?? [];
        if (matches.length < 3) entries.set(headword, [...matches, entry]);
      }
    }
    return entries;
  } finally { await file.close(); }
}

export async function dictionaryEvidence(message: string) {
  const path = process.env.CHAT_CEDICT_FILE;
  if (process.env.CHAT_EXTERNAL_KNOWLEDGE_ENABLED !== "true" || !path) return undefined;
  const words = message.match(/\p{Script=Han}+/gu);
  if (words?.length !== 1 || [...words[0]].length > 12) return undefined;
  // Offline allowlist: only an operator-approved MDBG release is loaded, and no user input leaves the API.
  dictionary ??= loadDictionary(path).catch(() => null);
  const entries = (await dictionary)?.get(words[0]);
  if (!entries?.length) return undefined;
  return {
    text: entries.join("\n"),
    source: { title: "CC-CEDICT · MDBG và cộng tác viên · CC BY-SA 4.0", href: "https://www.mdbg.net/chinese/dictionary?page=cc-cedict" },
  };
}
