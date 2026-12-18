/** One response of the chapter translation. */
export type ChapterTranslationSlice = {
  /** Spanish text by original paragraph index (every saved paragraph). */
  translations: Record<number, string>;
  /** First paragraph still missing, or null when the chapter is complete. */
  next: number | null;
  total: number;
  /** The agent was busy with a lookup: ask again shortly. */
  retry?: boolean;
};

export const BATCH_PARAGRAPHS = 6;
export const BATCH_CHARACTERS = 2_800;
export const CONTEXT_PARAGRAPHS = 3;

/** Paragraphs without letters (separators, ornaments) need no translation. */
export const needsTranslation = (text: string) => /\p{L}/u.test(text);

/**
 * First paragraph without translation at or after `from`, wrapping to
 * `first` so the reader's position is served before the rest.
 */
export function firstMissing(
  count: number,
  done: (index: number) => boolean,
  from: number,
  first: number,
): number | null {
  const start = Math.min(Math.max(from, first), count);
  for (let i = start; i < count; i++) if (!done(i)) return i;
  for (let i = first; i < start; i++) if (!done(i)) return i;
  return null;
}

/**
 * Consecutive missing paragraphs from `start`, bounded by paragraph count
 * and characters so one agent turn stays short.
 */
export function planBatch(
  paragraphs: string[],
  done: (index: number) => boolean,
  start: number,
  limit = BATCH_PARAGRAPHS,
): number[] {
  const batch: number[] = [];
  let characters = 0;
  for (let i = start; i < paragraphs.length && batch.length < limit; i++) {
    if (done(i)) break;
    const size = paragraphs[i].length;
    if (batch.length && characters + size > BATCH_CHARACTERS) break;
    batch.push(i);
    characters += size;
  }
  return batch;
}
