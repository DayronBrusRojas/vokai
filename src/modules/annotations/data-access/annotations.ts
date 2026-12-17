import type { Annotation } from "../policy.ts";
import { database } from "../../../storage/database.ts";

export async function readingParagraphs(
  owner: string,
  readingId: string,
  chapter: number,
) {
  const { rows } = await database().query<{ paragraphs: string[] }>(
    "SELECT chapters->$3::int->'paragraphs' AS paragraphs FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, readingId, chapter],
  );
  const paragraphs = rows[0]?.paragraphs;
  return Array.isArray(paragraphs) ? paragraphs : undefined;
}

export async function listAnnotations(
  owner: string,
  readingId: string,
  chapter: number,
) {
  const { rows } = await database().query<Annotation>(
    `SELECT id, chapter, start_paragraph AS "startParagraph", start_offset AS "startOffset",
            end_paragraph AS "endParagraph", end_offset AS "endOffset", kind, color, note, drawing
       FROM vokai_reading_annotation WHERE owner_id=$1 AND reading_id=$2 AND chapter=$3
       ORDER BY start_paragraph, start_offset, created_at`,
    [owner, readingId, chapter],
  );
  return rows;
}

export async function upsertAnnotation(
  owner: string,
  readingId: string,
  annotation: Annotation,
) {
  const { rows } = await database().query<Annotation>(
    `INSERT INTO vokai_reading_annotation
       (owner_id, reading_id, id, chapter, start_paragraph, start_offset, end_paragraph, end_offset, kind, color, note, drawing)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb
      WHERE EXISTS (SELECT 1 FROM vokai_reading WHERE owner_id=$1 AND id=$2)
     ON CONFLICT (owner_id, reading_id, id) DO UPDATE SET
       chapter=EXCLUDED.chapter, start_paragraph=EXCLUDED.start_paragraph,
       start_offset=EXCLUDED.start_offset, end_paragraph=EXCLUDED.end_paragraph,
       end_offset=EXCLUDED.end_offset, kind=EXCLUDED.kind, color=EXCLUDED.color,
       note=EXCLUDED.note, drawing=EXCLUDED.drawing, updated_at=now()
     WHERE vokai_reading_annotation.owner_id=$1 AND vokai_reading_annotation.reading_id=$2
     RETURNING id, chapter, start_paragraph AS "startParagraph", start_offset AS "startOffset",
       end_paragraph AS "endParagraph", end_offset AS "endOffset", kind, color, note, drawing`,
    [
      owner,
      readingId,
      annotation.id,
      annotation.chapter,
      annotation.startParagraph,
      annotation.startOffset,
      annotation.endParagraph,
      annotation.endOffset,
      annotation.kind,
      annotation.color,
      annotation.note,
      JSON.stringify(annotation.drawing ?? []),
    ],
  );
  return rows[0];
}

export async function deleteAnnotation(
  owner: string,
  readingId: string,
  id: string,
) {
  const result = await database().query(
    "DELETE FROM vokai_reading_annotation WHERE owner_id=$1 AND reading_id=$2 AND id=$3",
    [owner, readingId, id],
  );
  return (result.rowCount ?? 0) > 0;
}
