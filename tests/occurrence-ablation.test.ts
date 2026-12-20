import assert from "node:assert/strict";
import test from "node:test";
import {
  checkMiningContracts,
  replayOccurrenceAblation,
} from "../evals/runners/occurrence-ablation.ts";
import { traceReviewCard } from "../evals/runners/review-trace.ts";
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

test("review trace separates legacy input loss from a wrong highlight or swapped response", () => {
  const card = {
    blindId: "test",
    before: "The wind made her ",
    target: "wind",
    after: " the clock.",
    meaning: "viento",
    gloss: "moving air",
    ipa: "/ˈwɪnd/",
    translation: "El viento le hizo dar cuerda al reloj.",
    example: "The wind blew.",
    translated: "Sopló el viento.",
  };
  const base = (attempt.rawData as { entries: object[] }).entries[0]!;
  const noun = {
    ...base,
    candidate: 2,
    partOfSpeech: "noun",
    gloss: card.gloss,
    example: card.example,
    spanishMeaning: card.meaning,
    spanishOriginal: card.translation,
    spanishExample: card.translated,
  };
  const batch = [
    { ...sample, id: "first", startOffset: 4, endOffset: 8 },
    sample,
  ];
  const raw = { entries: [noun, base] };
  const legacy = traceReviewCard(batch, undefined, sample.id, raw, card);
  assert.equal(legacy.reconstructedCandidate.candidate, 2);
  assert.equal("targetOffset" in legacy.reconstructedCandidate, false);
  assert.deepEqual(legacy.source.span, [18, 22]);
  assert.equal(legacy.capturedEntry.partOfSpeech, "noun");
  assert.deepEqual(legacy.presentationDifferences, []);
  const targeted = traceReviewCard(batch, "occurrence", sample.id, raw, {
    ...card,
    before: "The ",
    after: " made her wind the clock.",
    ipa: "/ˈwaɪnd/",
  });
  assert.equal(targeted.reconstructedCandidate.targetOffset, 18);
  assert.deepEqual(targeted.reconstructedCandidate.targetOccurrence, {
    number: 2,
    of: 2,
  });
  assert.deepEqual(targeted.presentationDifferences, [
    "before",
    "after",
    "ipa",
  ]);
  for (const entries of [[base], [noun, noun]])
    assert.throws(
      () => traceReviewCard(batch, "legacy", sample.id, { entries }, card),
      /Missing or duplicate/,
    );
});
