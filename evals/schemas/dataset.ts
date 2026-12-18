import { z } from "zod";

export const evalCategorySchema = z.enum([
  "polysemy",
  "phrasal_verb",
  "idiom",
  "homograph",
  "heteronym",
  "contextual_vocabulary",
  "narrative",
  "ambiguous",
  "control",
]);
export type EvalCategory = z.infer<typeof evalCategorySchema>;

export const evalSplitSchema = z.enum(["dev", "holdout"]);
export type EvalSplit = z.infer<typeof evalSplitSchema>;

/**
 * Explicitly separates reference provenance so AI-proposed drafts are never
 * mistaken for independent human ground truth.
 */
export const labelReviewStatusSchema = z.enum([
  "source_verified",
  "manually_reviewed",
  "ai_proposed",
  "pending_review",
]);
export type LabelReviewStatus = z.infer<typeof labelReviewStatusSchema>;

export const acceptableSenseSchema = z.object({
  id: z.string().min(1).max(60),
  englishGloss: z.string().min(1).max(200),
  /** Multiple valid Spanish renderings (never restricted to one exact string). */
  spanishMeanings: z.array(z.string().min(1).max(100)).min(1).max(12),
  /** Optional stem/concept keywords supporting non-brittle automatic triaging. */
  senseKeywords: z.array(z.string().min(1).max(60)).max(12).optional(),
  note: z.string().max(240).optional(),
});

export const badInterpretationSchema = z.object({
  spanishTerms: z.array(z.string().min(1).max(100)).min(1).max(8),
  reason: z.string().min(1).max(220),
});

export const evalCaseSchema = z
  .object({
    id: z.string().regex(/^[a-z]+-[a-z]+-\d{2}$/),
    split: evalSplitSchema,
    category: evalCategorySchema,
    text: z.string().min(5).max(1000),
    context: z.string().max(1000).optional(),
    targetForm: z.string().min(1).max(100),
    lemma: z.string().min(1).max(100),
    /** Sentence/text-local UTF-16 start offset (inclusive). */
    startOffset: z.number().int().nonnegative(),
    /** Sentence/text-local UTF-16 end offset (exclusive). */
    endOffset: z.number().int().positive(),
    expectedPartOfSpeech: z.union([
      z.enum(["noun", "verb", "adjective", "adverb", "phrase", "other"]),
      z.array(
        z.enum(["noun", "verb", "adjective", "adverb", "phrase", "other"]),
      ),
    ]),
    acceptableSenses: z.array(acceptableSenseSchema).min(1).max(6),
    knownBadInterpretations: z.array(badInterpretationSchema).max(6),
    expectedPronunciation: z
      .object({
        accent: z.enum(["en-US", "en-GB"]),
        entryKey: z.string().min(1).max(60),
        ipa: z.string().min(1).max(100),
        source: z.string().min(1).max(120),
      })
      .optional(),
    /** Required particle(s) for multiword phrasal verbs, e.g. ["down"]. */
    requiredParticles: z.array(z.string().min(1).max(30)).max(4).optional(),
    acceptanceCriteria: z.array(z.string().min(1).max(240)).min(1).max(8),
    provenance: z.object({
      origin: z.enum(["original", "public_domain", "synthetic"]),
      author: z.string().min(1).max(100),
      license: z.string().min(1).max(100),
      notes: z.string().max(240).optional(),
    }),
    reviewStatus: labelReviewStatusSchema,
    reviewNotes: z.string().max(300).optional(),
  })
  .refine((c) => c.endOffset > c.startOffset && c.endOffset <= c.text.length, {
    message:
      "UTF-16 offsets must satisfy 0 <= startOffset < endOffset <= text.length",
  });

export type EvalCase = z.infer<typeof evalCaseSchema>;

export const PILOT_CATEGORY_QUOTAS: Readonly<
  Record<EvalCategory, { total: number; dev: number; holdout: number }>
> = {
  polysemy: { total: 6, dev: 3, holdout: 3 },
  phrasal_verb: { total: 6, dev: 3, holdout: 3 },
  idiom: { total: 4, dev: 2, holdout: 2 },
  homograph: { total: 4, dev: 2, holdout: 2 },
  heteronym: { total: 6, dev: 3, holdout: 3 },
  contextual_vocabulary: { total: 4, dev: 2, holdout: 2 },
  narrative: { total: 4, dev: 2, holdout: 2 },
  ambiguous: { total: 3, dev: 2, holdout: 1 },
  control: { total: 3, dev: 1, holdout: 2 },
};
