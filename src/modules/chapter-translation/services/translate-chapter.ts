import { PilotBusyError } from "../../../agents/pilot.ts";
import { AgentFailure } from "../../../domain/agent-runtime.ts";
import { paragraphSourceHash } from "../../../storage/audiobook.ts";
import { chapterIntroCount } from "../../chapter-intro/policy.ts";
import {
  chapterParagraphs,
  saveChapterTranslations,
  savedChapterTranslations,
} from "../data-access/chapter-translation.repository.ts";
import {
  CONTEXT_PARAGRAPHS,
  firstMissing,
  needsTranslation,
  planBatch,
  type ChapterTranslationSlice,
} from "../policy.ts";
import { translateParagraphs } from "./literary-translation.ts";

/** Interruptions the reader retries silently: a lookup took the agent. */
const transient = (error: unknown) =>
  error instanceof PilotBusyError ||
  (error instanceof AgentFailure &&
    (error.kind === "timeout" || error.kind === "unavailable"));

/**
 * Returns every saved Spanish paragraph of the chapter and, when asked,
 * translates the next batch with the connected agent and the literary
 * guide, starting at the reader's position. Saved translations are reused
 * forever while the English paragraph is unchanged.
 */
export async function translateChapterSlice(input: {
  owner: string;
  reading: string;
  chapter: number;
  from: number;
  limit?: number;
  translate: boolean;
  signal: AbortSignal;
}): Promise<ChapterTranslationSlice | undefined> {
  const { owner, reading, chapter, signal } = input;
  const paragraphs = await chapterParagraphs(owner, reading, chapter);
  if (!paragraphs) return undefined;
  const saved = await savedChapterTranslations(owner, reading, chapter);
  const hashes = paragraphs.map(paragraphSourceHash);
  const translations: Record<number, string> = {};
  saved.forEach(({ hash, text }, index) => {
    if (hashes[index] === hash) translations[index] = text;
  });
  const first = chapterIntroCount(paragraphs);
  const done = (index: number) =>
    index in translations || !needsTranslation(paragraphs[index]);
  const slice = (retry = false): ChapterTranslationSlice => ({
    translations,
    next: firstMissing(paragraphs.length, done, input.from, first),
    total: paragraphs.length,
    ...(retry ? { retry } : {}),
  });

  const start = input.limit
    ? done(input.from)
      ? null
      : input.from
    : firstMissing(paragraphs.length, done, input.from, first);
  if (!input.translate || start === null) return slice();

  const batch = planBatch(paragraphs, done, start, input.limit);
  try {
    const result = await translateParagraphs({
      owner,
      reading,
      batch: batch.map((index) => ({ index, text: paragraphs[index] })),
      context: paragraphs
        .slice(Math.max(first, start - CONTEXT_PARAGRAPHS), start)
        .filter(needsTranslation),
      previous: translations[start - 1],
      foreground: Boolean(input.limit),
      signal,
    });
    const items = [...result].map(([paragraph, text]) => ({
      paragraph,
      hash: hashes[paragraph],
      text,
    }));
    await saveChapterTranslations(owner, reading, chapter, items);
    for (const { paragraph, text } of items) translations[paragraph] = text;
    return slice();
  } catch (error) {
    if (signal.aborted || transient(error)) return slice(true);
    throw error;
  }
}
