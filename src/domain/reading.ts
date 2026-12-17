import { z } from "zod";
import type { AccessState, AnalysisStage } from "./document.ts";
import { normalizePassage, vocabularySentences } from "./stages.ts";
import { citeStudyExcerpt } from "./study-evidence.ts";

export const maxReadingCharacters = 500_000;
export const maxReadingFileBytes = 8_000_000;
export const readingFileFormats = ["epub", "pdf", "docx", "txt"] as const;

export function readingFileFormat(name: string) {
  const ext = name.split(".").at(-1)?.toLowerCase();
  return name.includes(".")
    ? readingFileFormats.find((format) => format === ext)
    : undefined;
}

export type ReadingIllustration = {
  /** Shown immediately BEFORE paragraphs[paragraph]; paragraphs.length means after the last paragraph. */
  paragraph: number;
  /** Media key such as "<sha256>.webp", served by /api/readings/[id]/media/[key]. */
  assetKey: string;
  alt: string;
  caption?: string;
  sourceUrl: string;
  width?: number;
  height?: number;
};
export type ReadingNovel = {
  title: string;
  /** Evidence: which signal produced the title. */
  titleSource:
    "toc" | "jsonld" | "og" | "title-pattern" | "breadcrumb" | "chapter";
  cover?: {
    assetKey: string;
    alt: string;
    sourceUrl: string;
    width?: number;
    height?: number;
  };
  description?: string;
  author?: string;
  /** Page where the novel data was found (TOC page or chapter page). */
  pageUrl?: string;
};

export type ReadingChapter = {
  title: string;
  /** Extra heading next to the title, e.g. "Epilogue 1" beside "Chapter 270". */
  subtitle?: string;
  illustrations?: ReadingIllustration[];
  paragraphs: string[];
  url?: string;
  loaded?: boolean;
  nextUrl?: string;
  prevUrl?: string;
  tocUrl?: string;
};
export type ReadingMetadata = {
  coverage: AccessState;
  recoveredWords: number;
  words: number;
  uniqueWords: number;
  paragraphs: number;
  sentences: number;
  excludedBlocks: number;
  credits: string[];
  notes?: string[];
  warnings: string[];
  series?: {
    tocUrl?: string;
    totalDiscovered?: number;
  };
  novel?: ReadingNovel;
};

export type ReadingPosition = {
  chapter: number;
  paragraph: number;
  offset: number;
  fraction: number;
  version: number;
  activeMs?: number;
};
export type ReadingSummary = {
  id: string;
  title: string;
  author: string | null;
  sourceUrl: string | null;
  format: string;
  stage?: AnalysisStage;
  error?: string;
  createdAt: string;
  lastReadAt: string | null;
  /** Title of the chapter at the saved position, for the library list. */
  chapterTitle?: string;
  metadata?: ReadingMetadata;
  position: ReadingPosition;
  deckId: string | null;
  consulted: number;
  unclassified?: number;
  known: number;
  saved: number;
  generated: number;
  activeMs: number;
};
export type ReadingChapterOutline = {
  title: string;
  subtitle?: string;
  count: number;
  url?: string;
  loaded?: boolean;
};
export type ReadingView = ReadingSummary & {
  chapters: ReadingChapterOutline[];
  chapter?: ReadingChapter;
  terms: ReadingTerm[];
  linkedDecks: ReadingDeck[];
};
export type ReadingDeck = {
  id: string;
  title: string;
  total: number;
  stage: string;
};

export const resolutionSchema = z.object({
  lemma: z.string().trim().min(1).max(100),
  partOfSpeech: z.enum([
    "noun",
    "verb",
    "adjective",
    "adverb",
    "phrase",
    "other",
  ]),
  meaning: z.string().trim().min(1).max(140),
  gloss: z.string().trim().min(1).max(220),
  translation: z.string().trim().min(1).max(520),
  otherMeanings: z.array(z.string().trim().min(1).max(100)).max(3),
  expression: z.string().trim().max(90).optional(),
  source: z.enum(["dictionary", "agent", "prepared", "context"]).optional(),
  dictionarySenses: z
    .array(
      z.object({
        partOfSpeech: z.enum([
          "noun",
          "verb",
          "adjective",
          "adverb",
          "phrase",
          "other",
        ]),
        meaning: z.string().trim().min(1).max(140),
        gloss: z.string().trim().max(220),
      }),
    )
    .max(6)
    .optional(),
});
export type ReaderResolution = z.infer<typeof resolutionSchema>;
export const readerLookupOutcomeSchema = z.enum([
  "prepared_meaning",
  "cached_meaning",
  "dictionary_meaning",
  "context_meaning",
  "sentence_only",
  "agent_meaning",
  "unavailable",
  "abandoned",
]);
export type ReaderLookupOutcome = z.infer<typeof readerLookupOutcomeSchema>;
export type ReadingTerm = {
  pronunciations?: import("./pronunciation.ts").Pronunciation[];
  id: string;
  chapter: number;
  paragraph: number;
  start: number;
  end: number;
  form: string;
  quote: string;
  offset: number;
  resolution?: ReaderResolution;
  ipa?: string;
  status: "consulted" | "known" | "saved" | "learning" | "learned";
  senseKey?: string;
  savedOccurrence?: boolean;
  deckIds?: string[];
  meaning?: string;
  audio?: boolean;
  prepared?: boolean;
  cached?: boolean;
};

export const locationSchema = z.object({
  chapter: z.number().int().min(0),
  paragraph: z.number().int().min(0),
  start: z.number().int().min(0),
  end: z.number().int().min(1),
});
export type ReadingLocation = z.infer<typeof locationSchema>;

export function readingWords(text: string) {
  return Array.from(
    text.matchAll(/\p{L}[\p{L}\p{M}]*(?:[’'-][\p{L}\p{M}]+)*/gu),
    (match) => ({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    }),
  );
}

export function readingCitation(text: string, start: number, end: number) {
  if (start >= end || end > text.length || end - start > 90) return;
  const form = text.slice(start, end);
  const words = readingWords(form);
  if (
    !words.length ||
    words.length > 8 ||
    words[0].start !== 0 ||
    words.at(-1)?.end !== form.length ||
    !/^[\p{L}\p{M}’'\- ]+$/u.test(form)
  )
    return;
  if (
    /[\p{L}\p{M}]/u.test(text[start - 1] ?? "") ||
    /[\p{L}\p{M}]/u.test(text[end] ?? "")
  )
    return;
  if (text.length > 60_000) return;
  const sentence = vocabularySentences(normalizePassage(text)).find(
    (item) => item.start <= start && item.start + item.text.length >= end,
  );
  if (!sentence) return;
  const excerpt = citeStudyExcerpt(
    sentence,
    form,
    sentence,
    start - sentence.start,
  );
  return { form, quote: excerpt.text, offset: excerpt.start };
}

export function lemmaKey(text: string) {
  return text.toLowerCase().normalize("NFC").replaceAll("’", "'").trim();
}

export function readerSense(
  resolution: Pick<ReaderResolution, "lemma" | "partOfSpeech" | "meaning">,
) {
  return [
    lemmaKey(resolution.lemma),
    resolution.partOfSpeech,
    resolution.meaning
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim(),
  ].join(":");
}

function senseText(text: string) {
  return lemmaKey(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function contextualSenseKey(
  resolution: Pick<ReaderResolution, "lemma" | "partOfSpeech" | "gloss">,
) {
  return [
    "v2",
    lemmaKey(resolution.lemma),
    resolution.partOfSpeech,
    senseText(resolution.gloss),
  ].join(":");
}

export function cardMatchesReadingSense(
  card: {
    lemma: string;
    partOfSpeech: string;
    gloss: string;
    translation: string;
    readingReference?: {
      senseKey?: string;
      id: string;
      chapter: number;
      paragraph: number;
      offset: number;
    };
  },
  term: {
    resolution: ReaderResolution;
    senseKey: string;
    readingId: string;
    chapter: number;
    paragraph: number;
    offset: number;
  },
) {
  const reference = card.readingReference;
  if (reference?.senseKey) return reference.senseKey === term.senseKey;
  if (
    lemmaKey(card.lemma) !== lemmaKey(term.resolution.lemma) ||
    card.partOfSpeech !== term.resolution.partOfSpeech
  )
    return false;
  if (
    reference?.id === term.readingId &&
    reference.chapter === term.chapter &&
    reference.paragraph === term.paragraph &&
    reference.offset === term.offset
  )
    return true;
  return (
    senseText(card.gloss) === senseText(term.resolution.gloss) ||
    (reference?.id === term.readingId &&
      senseText(card.translation) === senseText(term.resolution.meaning))
  );
}

export function readingMetadata(
  chapters: ReadingChapter[],
  fields: Partial<ReadingMetadata> = {},
): ReadingMetadata {
  const paragraphs = chapters.flatMap((chapter) => chapter.paragraphs);
  const words = paragraphs.flatMap(readingWords);
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  return {
    coverage: "SUCCESS",
    recoveredWords: words.length,
    words: words.length,
    uniqueWords: new Set(words.map(({ text }) => lemmaKey(text))).size,
    paragraphs: paragraphs.length,
    sentences: paragraphs.reduce(
      (total, p) => total + [...segmenter.segment(p)].length,
      0,
    ),
    excludedBlocks: 0,
    credits: [],
    warnings: [],
    ...fields,
  };
}

/**
 * Combines freshly detected novel data with what a reading already stores, so that a
 * refresh never loses a better title source or an already downloaded cover.
 */
export function mergeNovel(
  existing: ReadingNovel | undefined,
  detected: ReadingNovel,
): ReadingNovel {
  const weaker =
    existing &&
    detected.titleSource === "chapter" &&
    existing.titleSource !== "chapter";
  const base = weaker ? existing : detected;
  return {
    ...base,
    cover: detected.cover ?? existing?.cover,
    description: detected.description ?? existing?.description,
    author: detected.author ?? existing?.author,
    pageUrl: base.pageUrl ?? detected.pageUrl ?? existing?.pageUrl,
  } satisfies ReadingNovel;
}

/** True when a reading title was derived automatically, so a novel title may replace it. */
export function replaceableTitle(
  current: string,
  previousNovelTitle: string | undefined,
  chapterTitles: string[],
) {
  const title = current.trim();
  return (
    title === previousNovelTitle ||
    chapterTitles.some((chapter) => chapter.trim() === title) ||
    /^(?:chapter|ch\.?|episode|ep\.?|cap[ií]tulo)\s*#?\d+/iu.test(title) ||
    (!/\s/u.test(title) && title.includes("."))
  );
}
/** URL of an illustration or cover stored for a reading. */
export const readingMediaUrl = (readingId: string, assetKey: string) =>
  `/api/readings/${readingId}/media/${assetKey}`;

/** Novel title shown in the library and reader; falls back to the reading title. */
export const readingNovelTitle = (
  reading: Pick<ReadingSummary, "title" | "metadata">,
) => reading.metadata?.novel?.title?.trim() || reading.title;
