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

/** Every saved literary translation of the chapter in a single query. */
export async function savedChapterTranslations(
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
     FROM vokai_paragraph_translation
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

/** Saved translation of one paragraph if its source text is unchanged. */
export async function savedParagraphTranslation(
  owner: string,
  reading: string,
  chapter: number,
  paragraph: number,
  hash: string,
): Promise<string | undefined> {
  const {
    rows: [row],
  } = await database().query<{ spanish_text: string }>(
    `SELECT spanish_text FROM vokai_paragraph_translation
     WHERE owner_id=$1 AND reading_id=$2 AND chapter=$3 AND paragraph=$4 AND source_hash=$5`,
    [owner, reading, chapter, paragraph, hash],
  );
  return row?.spanish_text;
}

/** Stores a batch of translations with one statement. */
export async function saveChapterTranslations(
  owner: string,
  reading: string,
  chapter: number,
  items: { paragraph: number; hash: string; text: string }[],
) {
  if (!items.length) return;
  await database().query(
    `INSERT INTO vokai_paragraph_translation
       (owner_id, reading_id, chapter, paragraph, source_hash, spanish_text, updated_at)
     SELECT $1, $2, $3, item.paragraph, item.hash, item.text, now()
     FROM unnest($4::int[], $5::text[], $6::text[]) AS item(paragraph, hash, text)
     ON CONFLICT (owner_id, reading_id, chapter, paragraph)
     DO UPDATE SET source_hash=excluded.source_hash,
                   spanish_text=excluded.spanish_text,
                   updated_at=now()`,
    [
      owner,
      reading,
      chapter,
      items.map((item) => item.paragraph),
      items.map((item) => item.hash),
      items.map((item) => item.text),
    ],
  );
}
