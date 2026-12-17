import {
  mergeNovel,
  replaceableTitle,
  type ReadingChapter,
  type ReadingMetadata,
  type ReadingNovel,
} from "../../domain/reading.ts";
import { database } from "../decks.ts";
export async function applyReadingNovel(
  owner: string,
  id: string,
  detected: ReadingNovel,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      title: string;
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT title, chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row) {
      await client.query("ROLLBACK");
      return;
    }
    const novel = mergeNovel(row.metadata.novel, detected);
    const title =
      novel.titleSource !== "chapter" &&
      replaceableTitle(
        row.title,
        row.metadata.novel?.title,
        row.chapters.map((chapter) => chapter.title),
      )
        ? novel.title
        : row.title;
    const metadata = { ...row.metadata, novel };
    const changed =
      title !== row.title ||
      JSON.stringify(row.metadata.novel) !== JSON.stringify(novel);
    if (changed)
      await client.query(
        "UPDATE vokai_reading SET title=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
        [owner, id, title, JSON.stringify(metadata)],
      );
    await client.query("COMMIT");
    return { title, novel, changed };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** True when the key is the cover or an illustration of this reading owned by this workspace. */
export async function readingHasMedia(owner: string, id: string, key: string) {
  const { rowCount } = await database().query(
    `SELECT 1 FROM vokai_reading r WHERE r.owner_id=$1 AND r.id=$2 AND (
       r.metadata->'novel'->'cover'->>'assetKey'=$3
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(r.chapters) c
         CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(c->'illustrations')='array' THEN c->'illustrations' ELSE '[]'::jsonb END
         ) i WHERE i->>'assetKey'=$3))`,
    [owner, id, key],
  );
  return Boolean(rowCount);
}

/**
 * Replaces the placeholder sentence translation of a dictionary lookup with a real
 * translation, so cards built from it keep the meaning of the original sentence.
 */
