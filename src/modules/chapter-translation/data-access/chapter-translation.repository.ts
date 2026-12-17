import { database } from "../../../storage/decks.ts";

/** Paragraphs of one chapter, or undefined if the reading is not the owner's. */
export async function chapterParagraphs(
  owner: string,
  reading: string,
  chapter: number,
): Promise<string[] | undefined> {
  const {
    rows: [row],
  } = await database().query<{ paragraphs: string[] | null }>(
    `SELECT chapters->$3::int->'paragraphs' AS paragraphs
     FROM vokai_reading
     WHERE owner_id=$1 AND id=$2`,
    [owner, reading, chapter],
  );
  return Array.isArray(row?.paragraphs) ? row.paragraphs : undefined;
}

/** Every cached Spanish paragraph of the chapter in a single query. */
export async function cachedChapterSpanish(
  owner: string,
  reading: string,
  chapter: number,
): Promise<Map<number, { hash: string; text: string }>> {
  const { rows } = await database().query<{
    paragraph: number;
    source_hash: string;
    spanish_text: string;
  }>(
    `SELECT paragraph, source_hash, spanish_text
     FROM vokai_chapter_spanish_cache
     WHERE owner_id=$1 AND reading_id=$2 AND chapter=$3`,
    [owner, reading, chapter],
  );
  return new Map(
    rows.map((row) => [
      row.paragraph,
      { hash: row.source_hash, text: row.spanish_text },
    ]),
  );
}
