import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import type { PoolClient } from "pg";
import type { CompactDictionarySense } from "../domain/english-dictionary.ts";

export function defaultDictionaryFilePath() {
  return resolve(process.cwd(), "data/dictionary/eng-spa.json.gz");
}

export async function loadCompressedDictionary(
  filePath = defaultDictionaryFilePath(),
): Promise<Record<string, CompactDictionarySense[]>> {
  const compressed = await readFile(filePath);
  const raw = gunzipSync(compressed).toString("utf8");
  return JSON.parse(raw) as Record<string, CompactDictionarySense[]>;
}

export async function seedDictionaryIfEmpty(
  client: PoolClient,
  filePath = defaultDictionaryFilePath(),
) {
  const existing = await client.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM vokai_dictionary_entry",
  );
  if (Number(existing.rows[0]?.count ?? 0) > 0) return 0;

  const data = await loadCompressedDictionary(filePath);
  const entries = Object.entries(data);
  const batchSize = 2500;
  let inserted = 0;

  for (let i = 0; i < entries.length; i += batchSize) {
    const slice = entries.slice(i, i + batchSize);
    const headwords = slice.map(([headword]) => headword);
    const senses = slice.map(([, list]) => JSON.stringify(list));
    const result = await client.query(
      `INSERT INTO vokai_dictionary_entry (headword, senses)
       SELECT h, s::jsonb
       FROM unnest($1::text[], $2::text[]) AS t(h, s)
       ON CONFLICT (headword) DO NOTHING`,
      [headwords, senses],
    );
    inserted += result.rowCount ?? 0;
  }

  return inserted;
}
