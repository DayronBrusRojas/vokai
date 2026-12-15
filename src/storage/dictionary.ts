import {
  CURATED_SENSES,
  expandCompactSenses,
  type CompactDictionarySense,
  type DictionarySense,
  type DictionaryStore,
} from "../domain/english-dictionary.ts";
import { database } from "./decks.ts";
import { loadCompressedDictionary } from "./dictionary-seed.ts";

let memoryFallback: Promise<Record<string, CompactDictionarySense[]>> | null =
  null;

function getMemoryDictionary() {
  memoryFallback ??= loadCompressedDictionary().catch(() => ({}));
  return memoryFallback;
}

export function createPostgresDictionaryStore(): DictionaryStore {
  return {
    async getMany(headwords: string[]) {
      const normalized = [
        ...new Set(
          headwords.map((h) => h.toLowerCase().trim()).filter(Boolean),
        ),
      ];
      const map = new Map<string, DictionarySense[]>();
      if (!normalized.length) return map;

      try {
        const { rows } = await database().query<{
          headword: string;
          senses: CompactDictionarySense[];
        }>(
          "SELECT headword, senses FROM vokai_dictionary_entry WHERE headword = ANY($1::text[])",
          [normalized],
        );
        for (const row of rows) {
          map.set(row.headword, expandCompactSenses(row.senses));
        }
        if (rows.length > 0) return map;

        // Check if table is empty (e.g. tests or unseeded local DB); fall back cleanly to bundled file
        const check = await database().query<{ ok: number }>(
          "SELECT 1 AS ok FROM vokai_dictionary_entry LIMIT 1",
        );
        if (check.rowCount && check.rowCount > 0) return map;
      } catch {
        // Table not migrated yet or DB unavailable; fall back to bundled gzipped dictionary
      }

      const fileDict = await getMemoryDictionary();
      for (const word of normalized) {
        const found = fileDict[word];
        if (found) map.set(word, expandCompactSenses(found));
      }
      return map;
    },
  };
}

export async function searchDictionaryEntries(query: string, limit = 15) {
  const clean = query.toLowerCase().trim();
  if (!clean) return [];
  const bounded = Math.min(30, Math.max(1, limit));

  try {
    const { rows } = await database().query<{
      headword: string;
      senses: CompactDictionarySense[];
    }>(
      `SELECT headword, senses
       FROM vokai_dictionary_entry
       WHERE headword LIKE $1
       ORDER BY (headword = $2) DESC, length(headword), headword
       LIMIT $3`,
      [`${clean.replace(/[%_\\]/g, "\\$&")}%`, clean, bounded],
    );
    if (rows.length > 0) {
      return rows.map((row) => ({
        headword: row.headword,
        senses: expandCompactSenses(row.senses),
      }));
    }
    const check = await database().query(
      "SELECT 1 FROM vokai_dictionary_entry LIMIT 1",
    );
    if (check.rowCount && check.rowCount > 0) {
      const curated = Object.entries(CURATED_SENSES)
        .filter(([key]) => key.startsWith(clean))
        .slice(0, bounded)
        .map(([headword, senses]) => ({ headword, senses }));
      return curated;
    }
  } catch {
    // Fall back to compressed file
  }

  const fileDict = await getMemoryDictionary();
  const matches: { headword: string; senses: DictionarySense[] }[] = [];
  for (const [headword, compact] of Object.entries(fileDict)) {
    if (headword.startsWith(clean)) {
      matches.push({ headword, senses: expandCompactSenses(compact) });
      if (matches.length >= bounded) break;
    }
  }
  return matches;
}
