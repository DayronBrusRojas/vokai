import { createHash } from "node:crypto";
import { database } from "./decks.ts";

export function paragraphSourceHash(text: string) {
  return createHash("sha256").update(text.trim()).digest("hex").slice(0, 32);
}

export async function getReadingParagraphText(
  owner: string,
  readingId: string,
  chapter: number,
  paragraph: number,
): Promise<string | undefined> {
  const {
    rows: [row],
  } = await database().query<{ text: string | null }>(
    `SELECT chapters->$3::int->'paragraphs'->>$4::int AS text
     FROM vokai_reading
     WHERE owner_id=$1 AND id=$2`,
    [owner, readingId, chapter, paragraph],
  );
  return row?.text ?? undefined;
}

export async function getCachedSpanishParagraph(
  owner: string,
  readingId: string,
  chapter: number,
  paragraph: number,
  sourceHash: string,
): Promise<string | undefined> {
  try {
    const {
      rows: [row],
    } = await database().query<{ spanish_text: string }>(
      `SELECT spanish_text
       FROM vokai_chapter_spanish_cache
       WHERE owner_id=$1 AND reading_id=$2 AND chapter=$3 AND paragraph=$4 AND source_hash=$5`,
      [owner, readingId, chapter, paragraph, sourceHash],
    );
    return row?.spanish_text;
  } catch {
    return undefined;
  }
}

export async function saveCachedSpanishParagraph(
  owner: string,
  readingId: string,
  chapter: number,
  paragraph: number,
  sourceHash: string,
  spanishText: string,
) {
  try {
    await database().query(
      `INSERT INTO vokai_chapter_spanish_cache (owner_id, reading_id, chapter, paragraph, source_hash, spanish_text, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (owner_id, reading_id, chapter, paragraph)
       DO UPDATE SET source_hash=excluded.source_hash, spanish_text=excluded.spanish_text, updated_at=now()`,
      [owner, readingId, chapter, paragraph, sourceHash, spanishText],
    );
  } catch {
    // Non-fatal if cache table is temporarily unavailable
  }
}
