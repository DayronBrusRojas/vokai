import assert from "node:assert/strict";
import test from "node:test";
import { runSyntheticMediaBenchmark } from "../evals/benchmark/media.ts";

test("offline media fixtures enforce visual and pronunciation boundaries", async () => {
  const report = await runSyntheticMediaBenchmark();
  assert.equal(report.visual.passed, report.visual.total);
  assert.equal(report.pronunciation.passed, report.pronunciation.total);
  assert.equal(report.pronunciation.ambiguousHeteronym.flagged, true);
  assert.equal(report.pronunciation.ambiguousHeteronym.speechPlanRefused, true);
  assert.equal(
    report.pronunciation.contextualSpeechPlan.usesContextualPhonemes,
    true,
  );
  assert.equal(report.recovery.preservesExistingClip, true);
  assert.equal(report.recovery.dueBeforeBackoff, false);
  assert.equal(report.recovery.dueAfterBackoff, true);
});
