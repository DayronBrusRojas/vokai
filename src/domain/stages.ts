import { z } from "zod";
import {
  cardSchema,
  maxPastedCharacters,
  requestSchema,
  visualDirectionSchema,
} from "./contracts.ts";

export const passageSchema = z.object({
  text: z.string().min(1).max(maxPastedCharacters),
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
const englishHonorifics = /\b(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev|Hon|St)\.$/i;
const nameInitials = /^(?:[A-Z]\.[ \t]*)+$/;
const sameLineGap = /^[ \t]+$/;

export function normalizePassage(value: string) {
  const text = value.replace(/\r\n?/g, "\n").trim();
  const sentences: z.infer<typeof passageSchema>["sentences"] = [];

  for (const { segment, index } of englishSentences.segment(text)) {
    const content = segment.trim();
    if (!content) continue;

    const start = index + segment.length - segment.trimStart().length;
    const previous = sentences.at(-1);
    if (
      previous &&
      (englishHonorifics.test(previous.text) ||
        nameInitials.test(previous.text)) &&
      sameLineGap.test(
        text.slice(previous.start + previous.text.length, start),
      ) &&
      /^\p{Lu}/u.test(content)
    ) {
      previous.text = text.slice(previous.start, start + content.length);
    } else {
      sentences.push({ id: `s${sentences.length + 1}`, start, text: content });
    }
  }

  return passageSchema.parse({ text, sentences });
}
