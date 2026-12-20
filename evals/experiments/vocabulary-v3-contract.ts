import { z } from "zod";
import { candidateSchema } from "../../src/domain/document.ts";

/**
 * Experimental v3 candidate contract requiring explicit occurrence coordinates
 * or an explicit 0-based occurrence index inside the sentence so repeated words
 * (e.g. "They had to record the record.") are never ambiguously anchored.
 *
 * Kept strictly under evals/experiments/ until approved for production.
 */
export const vocabularyV3CandidateSchema = candidateSchema.extend({
  occurrenceIndex: z
    .number()
    .int()
    .nonnegative()
    .describe(
      "Zero-based index of this exact form among its word-boundary matches in this sentence, from left to right.",
    ),
  startOffset: z.number().int().nonnegative().optional(),
  endOffset: z.number().int().positive().optional(),
});

export const vocabularyV3OutputSchema = z.object({
  candidates: z.array(vocabularyV3CandidateSchema).max(12),
});

export const VOCABULARY_V3_DRAFT_INSTRUCTIONS = [
  "Experimental vocabulary@v3 draft (NOT active in production).",
  "For every selected vocabulary occurrence, return lemma, exact surface form, sentenceId, and the 0-based occurrenceIndex of that exact surface form inside the sentence (count word-boundary matches from left to right starting at 0).",
  "If a repeated word occurs with two distinct grammatical roles or meanings in the same sentence (e.g. 'They had to record the record.'), emit two entries with distinct occurrenceIndex values (0 and 1).",
  "Do not guess offsets if uncertain; emit occurrenceIndex and optionally exact UTF-16 startOffset and endOffset only when verified against the sentence string.",
].join("\n");

export const PILOT_B_PASSAGES = Object.freeze([
  {
    id: "pilot-b-p1",
    sentences: [
      { id: "s1", start: 0, text: "They had to record the record." },
      { id: "s2", start: 31, text: "The wind made her wind the clock." },
    ],
    expectedOccurrences: [
      {
        sentenceId: "s1",
        lemma: "record",
        form: "record",
        startOffset: 12,
        endOffset: 18,
        occurrenceIndex: 0,
      },
      {
        sentenceId: "s1",
        lemma: "record",
        form: "record",
        startOffset: 23,
        endOffset: 29,
        occurrenceIndex: 1,
      },
      {
        sentenceId: "s2",
        lemma: "wind",
        form: "wind",
        startOffset: 4,
        endOffset: 8,
        occurrenceIndex: 0,
      },
      {
        sentenceId: "s2",
        lemma: "wind",
        form: "wind",
        startOffset: 18,
        endOffset: 22,
        occurrenceIndex: 1,
      },
    ],
  },
  {
    id: "pilot-b-p2",
    sentences: [
      {
        id: "s1",
        start: 0,
        text: "He will lead the team away from the lead pipes.",
      },
      {
        id: "s2",
        start: 48,
        text: "I saw a bat near the baseball bat.",
      },
    ],
    expectedOccurrences: [
      {
        sentenceId: "s1",
        lemma: "lead",
        form: "lead",
        startOffset: 8,
        endOffset: 12,
        occurrenceIndex: 0,
      },
      {
        sentenceId: "s1",
        lemma: "lead",
        form: "lead",
        startOffset: 36,
        endOffset: 40,
        occurrenceIndex: 1,
      },
      {
        sentenceId: "s2",
        lemma: "bat",
        form: "bat",
        startOffset: 8,
        endOffset: 11,
        occurrenceIndex: 0,
      },
      {
        sentenceId: "s2",
        lemma: "bat",
        form: "bat",
        startOffset: 30,
        endOffset: 33,
        occurrenceIndex: 1,
      },
    ],
  },
]);
