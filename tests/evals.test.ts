import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadPilotDataset, validateCases } from "../evals/datasets/load.ts";
import { aggregateEvaluations } from "../evals/metrics/aggregate.ts";
import { compareRuns } from "../evals/metrics/compare.ts";
import {
  loadValidatedResponsesFile,
  OfflineNetworkError,
  runOfflineEvaluation,
  withOfflineNetworkGuard,
} from "../evals/runners/offline.ts";
import { renderEvalReport } from "../evals/runners/report.ts";

test("pilot-v1 dataset validates quotas, UTF-16 offsets, provenance, and zero cross-split leakage", async () => {
  const result = await loadPilotDataset({ checkPilotQuotas: true });
  assert.equal(result.valid, true, result.errors.join("; "));
  assert.equal(result.counts.total, 40);
  assert.equal(result.counts.bySplit.dev, 20);
  assert.equal(result.counts.bySplit.holdout, 20);
  assert.equal(result.warnings.length, 0);
  assert.match(result.hash, /^[a-f0-9]{64}$/);

  // Explicit honesty invariant: AI-proposed cases are never mislabeled manually_reviewed.
  assert.equal(result.counts.byReviewStatus.manually_reviewed ?? 0, 0);
  assert.equal(result.counts.byReviewStatus.source_verified, 6);
  assert.equal(result.counts.byReviewStatus.pending_review, 3);
  assert.equal(result.counts.byReviewStatus.ai_proposed, 31);
});

test("dataset validator rejects duplicate IDs, bad UTF-16 offsets, and surrogate splits", () => {
  const baseCase = {
    id: "dev-ctrl-01",
    split: "dev",
    category: "control",
    text: "😀 A lantern shone.",
    targetForm: "lantern",
    lemma: "lantern",
    startOffset: 5,
    endOffset: 12,
    expectedPartOfSpeech: "noun",
    acceptableSenses: [
      { id: "lamp", englishGloss: "lamp", spanishMeanings: ["linterna"] },
    ],
    knownBadInterpretations: [],
    acceptanceCriteria: ["Concrete noun."],
    provenance: { origin: "original", author: "test", license: "CC0-1.0" },
    reviewStatus: "ai_proposed",
  };

  const dup = validateCases([baseCase, baseCase]);
  assert.equal(dup.valid, false);
  assert.ok(dup.errors.some((e) => e.includes("duplicate case id")));

  const badSlice = validateCases([
    { ...baseCase, id: "dev-ctrl-02", startOffset: 4, endOffset: 11 },
  ]);
  assert.equal(badSlice.valid, false);
  assert.ok(
    badSlice.errors.some((e) => e.includes("does not equal targetForm")),
  );

  const splitSurrogate = validateCases([
    { ...baseCase, id: "dev-ctrl-03", startOffset: 1, endOffset: 5 },
  ]);
  assert.equal(splitSurrogate.valid, false);
  assert.ok(splitSurrogate.errors.some((e) => e.includes("surrogate pair")));
});

test("aggregateEvaluations handles empty denominators and missing token counts without fabricating values", () => {
  const empty = aggregateEvaluations([]);
  assert.equal(empty.deterministic.structuralValidity.value, null);
  assert.equal(empty.deterministic.structuralValidity.denominator, 0);
  assert.equal(empty.linguistic.translationFidelityRubric.value, null);
  assert.equal(empty.operational.verifiedTotalTokens.value, null);
  assert.equal(empty.operational.usefulCardsPerRequest.value, null);
  assert.equal(empty.unpublishedCandidates, 0);
});

test("offline runner blocks external network requests and produces reproducible synthetic results", async () => {
  await assert.rejects(
    withOfflineNetworkGuard(() => fetch("https://example.invalid")),
    (error: unknown) => error instanceof OfflineNetworkError,
  );

  const baselineResponses = await loadValidatedResponsesFile(
    "evals/fixtures/synthetic-baseline-responses.jsonl",
  );
  const improvedResponses = await loadValidatedResponsesFile(
    "evals/fixtures/synthetic-improved-responses.jsonl",
  );

  const common = {
    sourceKind: "synthetic_offline_fixture" as const,
    promptTaskId: "combined",
    timestamp: "2026-12-18T00:00:00.000Z",
  };
  const run1 = await runOfflineEvaluation({
    ...common,
    experimentId: "synthetic-base",
    responses: baselineResponses,
  });
  const run2 = await runOfflineEvaluation({
    ...common,
    experimentId: "synthetic-base",
    responses: baselineResponses,
  });
  assert.deepEqual(run1, run2);
  assert.match(run1.disclaimer, /SYNTHETIC OFFLINE FIXTURE/);
  assert.equal(run1.summary.operational.verifiedTotalTokens.value, null);

  // Verify evaluator differentiates every controlled synthetic scenario.
  const byId = new Map(run1.cases.map((c) => [c.caseId, c]));
  // Valid alternative Spanish synonym ("gestiona") passes sense triage.
  assert.equal(byId.get("dev-poly-01")?.linguistic.senseMatch, "acceptable");
  // Semantically wrong ("cargar") is caught even though structurally valid.
  assert.equal(byId.get("dev-poly-02")?.deterministic.structurallyValid, true);
  assert.equal(byId.get("dev-poly-02")?.linguistic.senseMatch, "known_bad");
  // Missing phrasal-verb particle ("down") is caught.
  assert.equal(
    byId.get("dev-phr-01")?.deterministic.phrasalParticleIntact,
    false,
  );
  // Structurally invalid response fails validation and is unpublished.
  assert.equal(byId.get("dev-ctx-01")?.published, false);
  // Duplicate candidate ID rejected.
  assert.equal(byId.get("dev-het-01")?.deterministic.duplicateDetected, true);
  assert.equal(byId.get("dev-het-01")?.published, false);
  // Out-of-order response passes cleanly.
  assert.equal(byId.get("dev-het-02")?.published, true);
  // Citation and offset mismatch rejected.
  assert.equal(byId.get("dev-hom-02")?.deterministic.citationIntegrity, false);
  assert.equal(byId.get("dev-hom-02")?.deterministic.offsetAccuracy, false);
  // Ambiguity handling distinguishes overconfident vs cautious.
  assert.equal(
    byId.get("dev-amb-01")?.linguistic.ambiguityHandling,
    "overconfident",
  );
  assert.equal(
    byId.get("dev-amb-02")?.linguistic.ambiguityHandling,
    "appropriate",
  );
  // Wrong heteronym pronunciation flagged.
  assert.equal(
    byId.get("hold-het-01")?.linguistic.contextualPronunciation,
    "wrong",
  );
  // Missing response stays in denominator (unpublishedCandidates > 0).
  assert.equal(byId.get("hold-poly-03")?.deterministic.hasResponse, false);
  assert.ok(run1.summary.unpublishedCandidates >= 4);

  // Run comparison detects improved cases and renders a readable Markdown report.
  const improvedRun = await runOfflineEvaluation({
    ...common,
    experimentId: "synthetic-improved",
    responses: improvedResponses,
  });
  const comparison = compareRuns(run1, improvedRun);
  assert.deepEqual(comparison.improvedCases, [
    "dev-het-01",
    "dev-phr-01",
    "dev-poly-02",
  ]);
  assert.deepEqual(comparison.regressedCases, []);
  const md = renderEvalReport(improvedRun, comparison);
  assert.match(md, /SYNTHETIC OFFLINE FIXTURE/);
  assert.match(md, /Improved cases \(3\)/);
});

test("ablation-v1 experiment manifest stays within the 52-request provisional cap", async () => {
  const manifest = JSON.parse(
    await readFile("evals/experiments/ablation-v1.json", "utf8"),
  ) as {
    status: string;
    provisionalMaxRequests: number;
    totalBudgetRequests: number;
    additionalSpendUsd: number;
    studies: {
      studyA_controlled_candidates: {
        variants: Array<{ totalBudget: number }>;
        subtotalRequests: number;
      };
      studyB_free_vocabulary_product: {
        variants: Array<{ totalBudget: number }>;
        subtotalRequests: number;
      };
    };
  };
  assert.equal(manifest.status, "draft_not_executed");
  assert.equal(manifest.additionalSpendUsd, 0);
  const sumA = manifest.studies.studyA_controlled_candidates.variants.reduce(
    (acc, v) => acc + v.totalBudget,
    0,
  );
  const sumB = manifest.studies.studyB_free_vocabulary_product.variants.reduce(
    (acc, v) => acc + v.totalBudget,
    0,
  );
  assert.equal(
    sumA,
    manifest.studies.studyA_controlled_candidates.subtotalRequests,
  );
  assert.equal(
    sumB,
    manifest.studies.studyB_free_vocabulary_product.subtotalRequests,
  );
  assert.equal(sumA + sumB, manifest.totalBudgetRequests);
  assert.ok(manifest.totalBudgetRequests <= manifest.provisionalMaxRequests);
});
