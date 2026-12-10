import { z } from "zod";
import {
  cardSchema,
  requestSchema,
  visualDirectionSchema,
} from "./contracts.ts";

export const passageSchema = z.object({
  text: z.string().min(1).max(7000),
  sentences: z
    .array(
      z.object({
        id: z.string().min(1),
        start: z.number().int().nonnegative(),
        text: z.string().min(1),
      }),
    )
    .min(1),
});

export const languageContextSchema = z.object({
  request: requestSchema,
  passage: passageSchema,
});

const selectionPriority = z.enum(["high", "medium", "low"]);
export const candidateSchema = z.object({
  lemma: z.string().min(1).max(120),
  originalForm: z.string().min(1).max(120),
  partOfSpeech: z.string().min(1).max(60),
  sentenceId: z.string().min(1),
  start: z.number().int().nonnegative(),
  priority: selectionPriority,
});
export const vocabularyResultSchema = z.array(candidateSchema).max(12);
export const disambiguationInputSchema = languageContextSchema.extend({
  candidates: vocabularyResultSchema,
});
export const resolvedSenseSchema = z
  .object(cardSchema.shape)
  .pick({
    id: true,
    senseId: true,
    lemma: true,
    originalForm: true,
    partOfSpeech: true,
    gloss: true,
    classification: true,
  })
  .extend({
    evidence: cardSchema.shape.evidence.omit({ translation: true }),
  });
export const disambiguationResultSchema = z.array(resolvedSenseSchema).max(12);
export const examplesInputSchema = z.object({
  request: requestSchema,
  sense: resolvedSenseSchema,
});
export const examplesResultSchema = cardSchema.shape.examples;
export const translationInputSchema = examplesInputSchema.extend({
  examples: z.array(z.string().min(1).max(600)).min(1).max(3),
});
export const translationResultSchema = z.object({
  translation: cardSchema.shape.translation,
  originalSentenceTranslation: z.string().min(1).max(600),
  examples: examplesResultSchema,
});
export const visualInputSchema = resolvedSenseSchema.pick({
  senseId: true,
  gloss: true,
  evidence: true,
});
export const visualResultSchema = visualDirectionSchema;

const englishSentences = new Intl.Segmenter("en", { granularity: "sentence" });
export function normalizePassage(value: string) {
  const text = value.replace(/\r\n?/g, "\n").trim();
  const sentences = [...englishSentences.segment(text)]
    .map(({ segment, index }, count) => ({
      id: "s" + (count + 1),
      start: index + segment.length - segment.trimStart().length,
      text: segment.trim(),
    }))
    .filter((sentence) => sentence.text.length > 0);
  return passageSchema.parse({ text, sentences });
}
