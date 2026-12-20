import assert from "node:assert/strict";
import test from "node:test";
import { loadDevSubset } from "../evals/datasets/load.ts";
import {
  ablationMarkdown,
  replayAblation,
} from "../evals/runners/ablation-replay.ts";
import type { CapturedAttempt } from "../evals/runners/live-score.ts";

const ids = ["dev-poly-01", "dev-phr-01", "dev-het-01", "dev-het-02"];

// Clearly synthetic captures: no provider produced any of these answers.
function attempt(
  provider: string,
  batch: number,
  entries: unknown[] | null,
  extra: Partial<CapturedAttempt> = {},
): CapturedAttempt {
  return {
    attemptNumber: batch,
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
  gloss: "synthetic gloss",
  example: "A synthetic example sentence.",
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
  spanishMeaning: "significado sintetico",
  spanishOriginal: "Una oracion sintetica de prueba.",
  spanishExample: "Un ejemplo sintetico.",
  ...overrides,
});

// Candidate 2 is dev-phr-01 ("broke down"), which requires the particle "down".
const phrasal = (overrides: Record<string, unknown> = {}) =>
  entry(2, { example: "She broke down at the news.", ...overrides });
const valid = () => [entry(1), phrasal(), entry(3), entry(4)];

test("arms separate schema, identity and particle failures; requests count per batch", async () => {
  const { cases } = await loadDevSubset(ids);
  const attempts = [
    attempt("alpha", 1, valid()),
    attempt("alpha", 1, valid(), { label: "repeat" }),
    attempt("alpha", 2, [entry(1), entry(1), phrasal(), entry(3), entry(4)]),
    attempt("alpha", 3, [
      entry(1, { gloss: "" }),
      phrasal(),
      entry(3),
      entry(4),
    ]),
    attempt("alpha", 4, [
      entry(1),
      entry(2, { example: "She broke the vase.", spanishMeaning: "rompio" }),
      entry(3),
      entry(4),
    ]),
    attempt("alpha", 5, null),
    attempt("beta", 1, null),
  ];
  const result = replayAblation(attempts, cases, ["alpha", "beta", "gamma"]);
  const alpha = result.providers.find((item) => item.provider === "alpha")!;
  assert.equal(alpha.requests, 6, "every attempt once, not per case");
  assert.deepEqual([alpha.succeeded, alpha.failed], [5, 1]);
  assert.equal(alpha.batchesWithEntries, 4, "the repeat is not double counted");
  assert.equal(alpha.entriesReturned, 17);

  const [a, b, c] = alpha.arms;
  assert.deepEqual([a.accepted, a.rejected], [17, 0]);
  assert.deepEqual([b.accepted, b.rejected], [16, 1]);
  assert.deepEqual(b.rejectedByReason, { schema_invalid: 1 });
  assert.deepEqual([c.accepted, c.rejected], [13, 4]);
  assert.deepEqual(c.rejectedByReason, {
    schema_invalid: 1,
    duplicate_candidate_id: 2,
    missing_phrasal_particle: 1,
  });
  assert.ok(a.heuristicKnownBad >= 1, "the literal 'rompio' is flagged");
  assert.ok(c.heuristicKnownBad < a.heuristicKnownBad);
});

test("failed attempts and providers without a success still report", async () => {
  const { cases } = await loadDevSubset(ids);
  const result = replayAblation(
    [attempt("beta", 1, null), attempt("beta", 2, null)],
    cases,
    ["beta", "gamma"],
  );
  const beta = result.providers.find((item) => item.provider === "beta")!;
  assert.deepEqual(
    [beta.requests, beta.succeeded, beta.failed, beta.entriesReturned],
    [2, 0, 2, 0],
  );
  assert.ok(beta.arms.every((arm) => arm.accepted === 0 && arm.rejected === 0));
  const gamma = result.providers.find((item) => item.provider === "gamma")!;
  assert.equal(gamma.requests, 0);
  const table = ablationMarkdown(result);
  assert.match(table, /\| beta \| 2 \|/);
  assert.match(table, /not a ground-truth/);
});
