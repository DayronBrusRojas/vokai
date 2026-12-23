import assert from "node:assert/strict";
import test from "node:test";
import { makePassage, runDeckBenchmarkCase } from "../evals/benchmark/decks.ts";

test("controlled passage has distinct source-grounded candidates through 100", () => {
  const fixture = makePassage(100);
  assert.equal(fixture.candidates.length, 100);
  assert.equal(
    new Set(fixture.candidates.map((candidate) => candidate.lemma)).size,
    100,
  );
  for (const candidate of fixture.candidates) {
    assert.ok(candidate.sentenceId);
    assert.ok(fixture.text.includes(candidate.form));
  }
});

test("real deck generation completes every matched valid size with exact evidence", async () => {
  for (const size of [10, 25, 50, 100]) {
    const result = await runDeckBenchmarkCase({
      size,
      mode: "valid",
      delayMs: 0,
    });
    assert.equal(result.returnedCards, size);
    assert.equal(result.coverage, 1);
    assert.equal(result.evidenceExact, size);
    assert.equal(result.duplicateCards, 0);
    assert.equal(result.failures, 0);
    assert.equal(result.usefulCards, size);
    assert.ok(result.stages.includes("enriching"));
    assert.ok(result.latencyMs >= 0);
  }
});

test("omissions and invalid provider responses recover unless the translation fallback is empty", async () => {
  for (const mode of ["missing", "failed", "exhausted"] as const) {
    const result = await runDeckBenchmarkCase({ size: 10, mode, delayMs: 0 });
    assert.ok(result.repairs > 0);
    assert.equal(result.failures > 0, mode === "exhausted");
    assert.ok(result.firstCardMs !== null);
    assert.ok(result.linguisticCompletedMs !== null);
    assert.equal(result.failures, 10 - result.returnedCards);
    assert.equal(result.evidenceExact, result.returnedCards);
  }
});
