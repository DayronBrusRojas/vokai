import { z } from "zod";
import {
  evalCategorySchema,
  evalSplitSchema,
  labelReviewStatusSchema,
} from "./dataset.ts";

export const evaluationSourceKindSchema = z.enum([
  "synthetic_offline_fixture",
  "recorded_provider_output",
]);

export const candidateBatchResponseSchema = z.object({
  /** Expected candidate IDs mapped to case IDs inside this fixture record. */
  caseId: z.string().min(1),
  /** Optional raw batch payload to test duplicate/out-of-order/invalid association (H01). */
  rawCombinedBatch: z
    .object({
      requestedCandidates: z.array(
        z.object({
          candidate: z.number().int().positive(),
          caseId: z.string().min(1),
        }),
      ),
      entries: z.array(z.unknown()),
    })
    .optional(),
  /** Single-card output when evaluating an individual case directly. */
  output: z.record(z.string(), z.unknown()).optional(),
  /** Optional cited excerpt produced by the system under test. */
  citedEvidence: z
    .object({
      text: z.string(),
      start: z.number().int().nonnegative(),
      targetOffset: z.number().int().nonnegative().optional(),
      originalForm: z.string().optional(),
    })
    .optional(),
  /** Optional declared pronunciation key/IPA returned by the system under test. */
  pronunciation: z
    .object({
      entryKey: z.string().optional(),
      ipa: z.string().optional(),
      matchedByContext: z.boolean().optional(),
      ambiguous: z.boolean().optional(),
    })
    .optional(),
  /** Marks ambiguity caution expressed explicitly by the system under test. */
  flaggedAmbiguous: z.boolean().optional(),
  /** Optional operational counters measured for this case. */
  operational: z
    .object({
      requests: z.number().int().nonnegative().optional(),
      repairsAttempted: z.number().int().nonnegative().optional(),
      repairsStructurallyAccepted: z.number().int().nonnegative().optional(),
      repairsSemanticallyCorrect: z.number().int().nonnegative().optional(),
      latencyMs: z.number().nonnegative().optional(),
      inputTokens: z.number().int().nonnegative().nullable().optional(),
      outputTokens: z.number().int().nonnegative().nullable().optional(),
      totalTokens: z.number().int().nonnegative().nullable().optional(),
      tokenSource: z.enum(["provider", "unavailable"]).default("unavailable"),
    })
    .optional(),
  /** Optional synthetic/human rubric annotations (0, 1, or 2). */
  rubricRating: z
    .object({
      raterKind: z.enum(["human", "synthetic_fixture", "ai_triage"]),
      contextualSense: z.number().int().min(0).max(2).optional(),
      translationFidelity: z.number().int().min(0).max(2).optional(),
      exampleCoherence: z.number().int().min(0).max(2).optional(),
      naturalness: z.number().int().min(0).max(2).optional(),
      ambiguityHandling: z.number().int().min(0).max(2).optional(),
      notes: z.string().max(300).optional(),
    })
    .optional(),
  /** Synthetic label documenting the intended fixture failure mode (not used by scorers!). */
  fixtureNote: z.string().max(240).optional(),
});
export type RecordedCaseResponse = z.infer<typeof candidateBatchResponseSchema>;

export const rejectionReasonSchema = z.enum([
  "missing_response",
  "schema_invalid",
  "duplicate_candidate_id",
  "unknown_candidate_id",
  "citation_mismatch",
  "offset_mismatch",
  "missing_phrasal_particle",
  "known_bad_translation",
  "untranslated_echo",
  "wrong_pronunciation",
  "unhandled_ambiguity",
]);
export type RejectionReason = z.infer<typeof rejectionReasonSchema>;

export const caseEvaluationSchema = z.object({
  caseId: z.string(),
  split: evalSplitSchema,
  category: evalCategorySchema,
  reviewStatus: labelReviewStatusSchema,
  published: z.boolean(),
  deterministic: z.object({
    hasResponse: z.boolean(),
    structurallyValid: z.boolean(),
    citationIntegrity: z.boolean().nullable(),
    offsetAccuracy: z.boolean().nullable(),
    candidateIdentityValid: z.boolean().nullable(),
    duplicateDetected: z.boolean(),
    phrasalParticleIntact: z.boolean().nullable(),
    rejectionReasons: z.array(rejectionReasonSchema),
  }),
  linguistic: z.object({
    senseMatch: z.enum([
      "acceptable",
      "known_bad",
      "needs_human_review",
      "missing",
    ]),
    matchedSenseId: z.string().nullable(),
    translationFidelity: z.object({
      autoFlag: z.enum([
        "pass_candidate",
        "known_bad",
        "untranslated",
        "needs_human_review",
        "missing",
      ]),
      rubricScore: z.number().int().min(0).max(2).nullable(),
      rubricSource: z
        .enum(["human", "synthetic_fixture", "ai_triage"])
        .nullable(),
    }),
    exampleCoherence: z.object({
      autoParticleOrRootOk: z.boolean().nullable(),
      rubricScore: z.number().int().min(0).max(2).nullable(),
      rubricSource: z
        .enum(["human", "synthetic_fixture", "ai_triage"])
        .nullable(),
    }),
    naturalness: z.object({
      rubricScore: z.number().int().min(0).max(2).nullable(),
      rubricSource: z
        .enum(["human", "synthetic_fixture", "ai_triage"])
        .nullable(),
    }),
    contextualPronunciation: z.enum([
      "correct",
      "wrong",
      "ambiguous_flagged",
      "not_applicable",
      "missing",
    ]),
    ambiguityHandling: z.enum([
      "appropriate",
      "overconfident",
      "not_applicable",
      "needs_human_review",
    ]),
    requiresHumanJudgment: z.boolean(),
  }),
  operational: z.object({
    requests: z.number().int().nonnegative().nullable(),
    repairsAttempted: z.number().int().nonnegative().nullable(),
    repairsStructurallyAccepted: z.number().int().nonnegative().nullable(),
    repairsSemanticallyCorrect: z.number().int().nonnegative().nullable(),
    latencyMs: z.number().nonnegative().nullable(),
    totalTokens: z.number().int().nonnegative().nullable(),
    tokenSource: z.enum(["provider", "unavailable"]),
  }),
});
export type CaseEvaluation = z.infer<typeof caseEvaluationSchema>;

export const metricValueSchema = z.object({
  value: z.number().nullable(),
  numerator: z.number(),
  denominator: z.number(),
  missing: z.number().int().nonnegative(),
  evaluationKind: z.enum([
    "deterministic",
    "heuristic_triage",
    "rubric",
    "operational",
  ]),
  note: z.string(),
});
export type MetricValue = z.infer<typeof metricValueSchema>;

export const evalRunTraceSchema = z.object({
  experimentId: z.string().min(1).max(120),
  sourceKind: evaluationSourceKindSchema,
  datasetVersion: z.string().min(1),
  datasetHash: z.string().regex(/^[a-f0-9]{64}$/),
  rubricVersion: z.string().min(1),
  gitCommit: z.string().min(1),
  gitDirty: z.boolean(),
  provider: z.string().min(1),
  effectiveModel: z.string().nullable(),
  promptId: z.string().nullable(),
  promptVersion: z.string().nullable(),
  templateHash: z.string().nullable(),
  assembledHash: z.string().nullable(),
  config: z.record(z.string(), z.unknown()),
  timestamp: z.string(),
  caseCount: z.number().int().nonnegative(),
});

export const evalRunSchema = z.object({
  trace: evalRunTraceSchema,
  disclaimer: z.string(),
  summary: z.object({
    deterministic: z.record(z.string(), metricValueSchema),
    linguistic: z.record(z.string(), metricValueSchema),
    operational: z.record(z.string(), metricValueSchema),
    rejectionReasons: z.record(z.string(), z.number().int().nonnegative()),
    byReviewStatus: z.record(z.string(), z.number().int().nonnegative()),
    bySplit: z.record(z.string(), z.number().int().nonnegative()),
    unpublishedCandidates: z.number().int().nonnegative(),
    requiresHumanJudgmentCount: z.number().int().nonnegative(),
  }),
  cases: z.array(caseEvaluationSchema),
});
export type EvalRun = z.infer<typeof evalRunSchema>;
