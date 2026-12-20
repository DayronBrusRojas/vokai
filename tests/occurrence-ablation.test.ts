import assert from "node:assert/strict";
import test from "node:test";
import {
  checkMiningContracts,
  replayOccurrenceAblation,
} from "../evals/runners/occurrence-ablation.ts";
import type { EvalCase } from "../evals/schemas/dataset.ts";
import type { CapturedAttempt } from "../evals/runners/live-score.ts";

const sample = {
  id: "dev-het-02",
  split: "dev",
  category: "heteronym",
  text: "The wind made her wind the clock.",
  targetForm: "wind",
  lemma: "wind",
  startOffset: 18,
  endOffset: 22,
  expectedPartOfSpeech: "verb",
  acceptableSenses: [
    { id: "wind-verb", englishGloss: "coil", spanishMeanings: ["dar cuerda"] },
  ],
  knownBadInterpretations: [{ spanishTerms: ["viento"], reason: "noun sense" }],
  acceptanceCriteria: ["verb sense"],
  provenance: { origin: "original", author: "test", license: "CC0-1.0" },
  reviewStatus: "source_verified",
} as EvalCase;

const attempt = {
  attemptNumber: 1,
  label: "fixture",
  provider: "fixture",
  harness: null,
  harnessVersion: null,
  taskId: "combined",
  promptVersion: "v2",
  templateHash: "x",
  expectedAssembledHash: "x",
  assembledHash: "x",
  requestedPreference: "fast",
  requestedModel: null,
  effectiveModel: null,
  reportedEffort: null,
  latencyMs: 1,
  httpStatus: 200,
  transportOk: true,
  traceMatch: true,
  schemaValid: true,
  ok: true,
  errorKind: null,
  rawData: {
    entries: [
      {
        candidate: 1,
        partOfSpeech: "verb",
        gloss: "coil",
        example: "She will wind the clock.",
        difficulty: "medium",
        cefr: "B1",
        register: "neutral",
        pronunciationVariant: 2,
        visualStrategy: "none",
        concept: "",
        visualDescription: "",
        visualQuery: "",
        confidence: 0.8,
        suitability: "recommended",
        spanishMeaning: "dar cuerda",
        spanishOriginal: "Ella dio cuerda al reloj.",
        spanishExample: "Ella dio cuerda al reloj.",
      },
    ],
  },
  tokenSource: "unavailable",
  inputTokens: null,
  outputTokens: null,
  totalTokens: null,
  timestamp: "2026-01-01T00:00:00Z",
  batch: 1,
  caseIds: [sample.id],
} as CapturedAttempt;

test("draft mining contract resolves all eight repeated targets and rejects bogus indices", () => {
  const rows = checkMiningContracts();
  assert.equal(rows.length, 8);
  for (const row of rows) {
    assert.equal(row.withoutIndex, "ambiguous");
    assert.equal(row.indexedMatch, true);
    assert.equal(row.invalidIndex, "invalid_offset");
  }
});
test("offline replay exercises bounded repair without changing the selected occurrence", async () => {
  const {
    results: [{ original, injectedDuplicate }],
  } = await replayOccurrenceAblation([attempt], [sample]);
  assert.deepEqual(original.dispatches, ["combined"]);
  assert.equal(original.published[0].cited, true);
  assert.equal(injectedDuplicate.structured, 2);
  assert.equal(injectedDuplicate.validated, 0);
  assert.deepEqual(injectedDuplicate.dispatches, [
    "combined",
    "meanings",
    "translations",
  ]);
  assert.deepEqual(injectedDuplicate.published, original.published);
  await assert.rejects(
    replayOccurrenceAblation([{ ...attempt, traceMatch: false }], [sample]),
    /Unverified/,
  );
});
