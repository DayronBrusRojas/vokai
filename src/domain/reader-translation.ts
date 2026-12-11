import { z } from "zod";
import {
  readingWords,
  resolutionSchema,
  type ReadingLocation,
} from "./reading.ts";
import { normalizePassage, vocabularySentences } from "./stages.ts";

export const translationVersion = 1;
export const translationBatchSize = 12;

export function readerSentences(value: string, paragraph: number) {
  const text = value.trim();
  if (!text || text.length > 60_000) return [];
  const offset = value.length - value.trimStart().length;
  return vocabularySentences(normalizePassage(value)).map((sentence) => ({
    paragraph,
    start: sentence.start + offset,
    text: sentence.text,
  }));
}

export type ReaderSentence = ReturnType<typeof readerSentences>[number];

export const readerAlignmentSchema = z.object({
  form: z.string().trim().min(1).max(90),
  ...resolutionSchema.pick({
    lemma: true,
    meaning: true,
    partOfSpeech: true,
  }).shape,
  gloss: z.string().trim().min(1).max(90),
});

export const preparedSentenceSchema = z.object({
  translation: z.string().trim().min(1).max(1200),
  alignments: z.array(readerAlignmentSchema).max(8),
});
export type PreparedSentence = z.infer<typeof preparedSentenceSchema>;

export function alignedResolution(
  sentence: ReaderSentence,
  result: PreparedSentence,
  where: ReadingLocation,
) {
  const text = sentence.text;
  const start = where.start - sentence.start;
  const end = where.end - sentence.start;
  const form = text.slice(start, end);
  const match = result.alignments.find(
    (entry) =>
      entry.form === form && alignmentStart(text, entry.form) === start,
  );
  if (!match) return;
  const parsed = resolutionSchema.safeParse({
    ...match,
    translation: result.translation,
    otherMeanings: [],
  });
  if (parsed.success) return parsed.data;
}

export function alignmentStart(source: string, form: string) {
  const start = source.indexOf(form);
  if (start < 0 || source.indexOf(form, start + 1) !== -1) return -1;
  const words = readingWords(source);
  return words.some((word) => word.start === start) &&
    words.some((word) => word.end === start + form.length)
    ? start
    : -1;
}
