import assert from "node:assert/strict";
import test from "node:test";
import { loadDevSubset } from "../evals/datasets/load.ts";
import {
  comparisonCandidates,
  productionCandidate,
} from "../evals/runners/live-compare.ts";
import {
  armOperations,
  blindReview,
  firstPass,
  responsesFor,
  type CapturedAttempt,
} from "../evals/runners/live-score.ts";
import { runOfflineEvaluation } from "../evals/runners/offline.ts";

const ids = ["dev-poly-01", "dev-phr-01", "dev-het-01", "dev-het-02"];

// Synthetic captures shaped like `attempts.jsonl`; no provider produced them.
function attempt(
  provider: string,
  batch: number,
  entries: unknown[] | null,
  extra: Partial<CapturedAttempt> = {},
): CapturedAttempt {
  return {
    attemptNumber: 1,
    label: `${provider}-${batch}`,
    provider,
    harness: "stub",
    harnessVersion: "1.0.0",
    taskId: "combined",
    promptVersion: "v2",
    templateHash: "a".repeat(64),
    expectedAssembledHash: "b".repeat(64),
    assembledHash: "b".repeat(64),
    requestedPreference: "fast",
    requestedModel: null,
    effectiveModel: null,
    reportedEffort: "low",
    latencyMs: 1000,
    httpStatus: 200,
    transportOk: true,
    traceMatch: entries !== null,
    schemaValid: entries !== null,
    ok: entries !== null,
    errorKind: entries === null ? "quota" : null,
    rawData: entries && { entries },
    tokenSource: "unavailable",
    inputTokens: null,
    outputTokens: null,
    totalTokens: null,
    timestamp: "2026-12-19T00:00:00.000Z",
    batch,
    caseIds: ids,
    ...extra,
  };
}

const entry = (candidate: number, overrides: Record<string, unknown> = {}) => ({
  candidate,
  partOfSpeech: "verb",
  gloss: "capture sound",
  example: "She will record the lecture.",
  difficulty: "medium",
  cefr: "B2",
  register: "neutral",
  pronunciationVariant: 1,
  visualStrategy: "none",
  concept: "",
  visualDescription: "",
  visualQuery: "",
  confidence: 0.8,
  suitability: "omit",
  spanishMeaning: "grabar",
  spanishOriginal: "Tuvieron que grabar el disco.",
  spanishExample: "Ella grabará la clase.",
  ...overrides,
});

test("live candidates preserve the historical payload and carry no expected labels", async () => {
  const { cases } = await loadDevSubset(ids);
  const record = productionCandidate(cases[2], 2);
  assert.deepEqual(Object.keys(record).sort(), [
    "candidate",
    "form",
    "lemma",
    "phoneticOptions",
    "sentence",
  ]);
  assert.deepEqual(record.phoneticOptions?.[0], {
    variant: 1,
    ipa: "/rə.ˈkɔrd/",
  });
  assert.equal("phoneticOptions" in productionCandidate(cases[0], 0), false);
  const serialized = JSON.stringify(cases.map(productionCandidate));
  assert.equal(
    JSON.stringify(comparisonCandidates(cases, undefined)),
    serialized,
  );
  const targeted = comparisonCandidates(cases, "occurrence");
  assert.deepEqual(targeted[0], productionCandidate(cases[0], 0));
  assert.deepEqual(targeted[3], {
    ...productionCandidate(cases[3], 3),
    targetOffset: 18,
    targetOccurrence: { number: 2, of: 2 },
  });
  for (const leaked of [
    "acceptableSenses",
    "grabar",
    "startOffset",
    "expectedPronunciation",
  ]) {
    assert.equal(JSON.stringify(targeted).includes(leaked), false, leaked);
    assert.equal(serialized.includes(leaked), false, leaked);
  }
});

test("captures score per case, count each request once and blind the review", async () => {
  const { cases, subsetHash } = await loadDevSubset(ids);
  const attempts = [
    attempt("codex", 1, [
      entry(1),
      entry(2),
      entry(3),
      entry(4, { pronunciationVariant: 2 }),
    ]),
    attempt("codex", 1, [entry(1)], { label: "repeat" }),
    attempt("claude", 1, null),
  ];
  const pass = firstPass(attempts);
  assert.equal(pass.length, 2, "the repeat is not part of the first pass");
  const codex = responsesFor(pass, "codex", cases);
  assert.equal(codex.length, 4);
  assert.deepEqual(codex[2].pronunciation, {
    entryKey: "record",
    ipa: "/rə.ˈkɔrd/",
  });
  assert.equal(codex[3].pronunciation?.entryKey, "wind(2)");
  assert.equal(responsesFor(pass, "claude", cases).length, 0);

  const ops = armOperations(attempts, "codex");
  assert.deepEqual(
    [ops.requests, ops.succeeded, ops.totalTokens],
    [2, 2, null],
  );
  assert.deepEqual(armOperations(attempts, "claude").errors, { quota: 1 });

  const run = await runOfflineEvaluation({
    experimentId: "synthetic-live-score",
    sourceKind: "recorded_provider_output",
    cases,
    datasetVersion: "pilot-v1",
    datasetHash: subsetHash,
    responses: codex,
  });
  assert.equal(run.summary.deterministic.structuralValidity.numerator, 4);
  assert.match(run.disclaimer, /4 cases \(4 dev \/ 0 holdout\)/);
  const het2 = run.cases.find((item) => item.caseId === "dev-het-02")!;
  assert.equal(het2.linguistic.contextualPronunciation, "wrong");

  const { sheet, key } = blindReview(
    new Map([["codex", codex]]),
    cases,
    "salt",
  );
  assert.equal(sheet.length, 4);
  assert.ok(sheet.every((row) => !("provider" in row)));
  assert.deepEqual(new Set(key.map((row) => row.provider)), new Set(["codex"]));
  assert.ok(sheet.every((row, index) => row.reviewId === `R0${index + 1}`));
});
