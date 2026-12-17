import { translateEnglishToSpanish } from "../../../providers/local-translator.ts";
import {
  paragraphSourceHash,
  saveCachedSpanishParagraph,
} from "../../../storage/audiobook.ts";
import {
  cachedChapterSpanish,
  chapterParagraphs,
} from "../data-access/chapter-translation.repository.ts";
import type { ChapterTranslationSlice } from "../policy.ts";

/**
 * Translates a chapter (or `limit` paragraphs) from `from` onwards with the local model and returns
 * every paragraph ready within the time budget. Cached paragraphs (shared
 * with the Spanish audiobook) are always included; new ones are produced
 * one at a time so the audiobook and lookups can interleave.
 */
export async function translateChapterSlice(input: {
  owner: string;
  reading: string;
  chapter: number;
  from: number;
  limit?: number;
  budgetMs: number;
  signal: AbortSignal;
}): Promise<ChapterTranslationSlice | undefined> {
  const { owner, reading, chapter, from, signal } = input;
  const paragraphs = await chapterParagraphs(owner, reading, chapter);
  if (!paragraphs) return undefined;
  const cached = await cachedChapterSpanish(owner, reading, chapter);
  const deadline = Date.now() + input.budgetMs;
  const translations: Record<number, string> = {};
  let index = Math.max(0, from);
  let produced = 0;
  const stop = Math.min(
    paragraphs.length,
    input.limit ? index + input.limit : paragraphs.length,
  );
  for (; index < stop; index++) {
    const text = paragraphs[index];
    if (!text.trim()) continue;
    const hash = paragraphSourceHash(text);
    const hit = cached.get(index);
    if (hit?.hash === hash) {
      translations[index] = hit.text;
      continue;
    }
    if (produced > 0 && Date.now() > deadline) break;
    signal.throwIfAborted();
    const spanish = await translateEnglishToSpanish(text, signal);
    produced++;
    if (!spanish) continue;
    translations[index] = spanish;
    await saveCachedSpanishParagraph(
      owner,
      reading,
      chapter,
      index,
      hash,
      spanish,
    );
  }
  return {
    translations,
    next: index < stop ? index : null,
    total: paragraphs.length,
  };
}
