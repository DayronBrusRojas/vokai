import {
  readingMetadata,
  type ReadingChapter,
  type ReadingMetadata,
} from "../../domain/reading.ts";
import { database } from "../decks.ts";
import { chapterOutline } from "./records.ts";
function sameChapterUrl(a?: string, b?: string) {
  if (!a || !b) return false;
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

function addWarnings(current: string[] | undefined, extra: string[]) {
  return [...new Set([...(current ?? []), ...extra])].slice(-20);
}

export async function getReadingChaptersMeta(owner: string, id: string) {
  const {
    rows: [row],
  } = await database().query<{
    chapters: ReadingChapter[];
    metadata: ReadingMetadata;
    source_url: string | null;
    title: string;
  }>(
    "SELECT chapters, metadata, source_url, title FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, id],
  );
  return row;
}

export async function saveLoadedReadingChapter(
  owner: string,
  id: string,
  chapterIndex: number,
  loadedChapter: ReadingChapter,
  warnings: string[] = [],
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row || chapterIndex < 0 || chapterIndex >= row.chapters.length) {
      await client.query("ROLLBACK");
      return;
    }
    const existing = row.chapters[chapterIndex];
    const updatedChapter: ReadingChapter = {
      ...existing,
      ...loadedChapter,
      title: existing.title || loadedChapter.title,
      loaded: true,
      tocUrl: existing.tocUrl ?? loadedChapter.tocUrl,
    };
    const chapters = row.chapters.map((item, idx) =>
      idx === chapterIndex ? updatedChapter : item,
    );
    const metadata = readingMetadata(chapters, {
      ...row.metadata,
      warnings: addWarnings(row.metadata.warnings, warnings),
      series: {
        ...row.metadata.series,
        totalDiscovered: chapters.length,
      },
    });
    await client.query(
      "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
      [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
    );
    await client.query("COMMIT");
    return {
      chapterIndex,
      chapter: updatedChapter,
      chapters: chapters.map(chapterOutline),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function appendNextReadingChapter(
  owner: string,
  id: string,
  loadedChapter: ReadingChapter,
  warnings: string[] = [],
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row) {
      await client.query("ROLLBACK");
      return;
    }
    const existingIndex = row.chapters.findIndex((c) =>
      sameChapterUrl(c.url, loadedChapter.url),
    );
    if (existingIndex >= 0) {
      const merged =
        row.chapters[existingIndex].loaded === false
          ? {
              ...row.chapters[existingIndex],
              ...loadedChapter,
              title: row.chapters[existingIndex].title || loadedChapter.title,
              loaded: true,
            }
          : row.chapters[existingIndex];
      const chapters = row.chapters.map((c, i) =>
        i === existingIndex ? merged : c,
      );
      const metadata = readingMetadata(chapters, {
        ...row.metadata,
        warnings: addWarnings(row.metadata.warnings, warnings),
        series: {
          ...row.metadata.series,
          totalDiscovered: chapters.length,
        },
      });
      await client.query(
        "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
        [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
      );
      await client.query("COMMIT");
      return {
        chapterIndex: existingIndex,
        chapter: merged,
        chapters: chapters.map(chapterOutline),
      };
    }
    if (row.chapters.length >= 500) {
      await client.query("ROLLBACK");
      return { limitReached: true as const };
    }
    const chapters = [...row.chapters, { ...loadedChapter, loaded: true }];
    const metadata = readingMetadata(chapters, {
      ...row.metadata,
      warnings: addWarnings(row.metadata.warnings, warnings),
      series: {
        ...row.metadata.series,
        totalDiscovered: chapters.length,
      },
    });
    await client.query(
      "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
      [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
    );
    await client.query("COMMIT");
    const chapterIndex = chapters.length - 1;
    return {
      chapterIndex,
      chapter: chapters[chapterIndex],
      chapters: chapters.map(chapterOutline),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function mergeReadingTocChapters(
  owner: string,
  id: string,
  tocLinks: { title: string; url: string }[],
  tocUrl: string,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row) {
      await client.query("ROLLBACK");
      return;
    }
    // Append only chapters not already present by URL so existing chapter indexes & vocabulary offsets never shift!
    const existingUrls = new Set(
      row.chapters
        .map((c) => c.url?.replace(/\/+$/, ""))
        .filter((u): u is string => Boolean(u)),
    );
    const additions: ReadingChapter[] = [];
    for (const link of tocLinks) {
      const norm = link.url.replace(/\/+$/, "");
      if (existingUrls.has(norm)) continue;
      if (row.chapters.length + additions.length >= 500) break;
      existingUrls.add(norm);
      additions.push({
        title: link.title,
        url: link.url,
        paragraphs: [],
        loaded: false,
        tocUrl,
      });
    }
    const chapters = [...row.chapters, ...additions];
    const metadata = readingMetadata(chapters, {
      ...row.metadata,
      series: {
        tocUrl,
        totalDiscovered: chapters.length,
      },
    });
    await client.query(
      "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
      [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
    );
    await client.query("COMMIT");
    return {
      added: additions.length,
      chapters: chapters.map(chapterOutline),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Stores re-discovered novel data. Idempotent: better evidence is never replaced by
 * weaker evidence, an existing cover survives a failed download, and the reading title
 * is only replaced when it was derived automatically (never a user-chosen title).
 */
