import test from "node:test";
import assert from "node:assert/strict";
import {
  repairInputs,
  repairPlan,
  scoreRepair,
} from "../evals/benchmark/repair.ts";
test("repair pilot counterbalances the same candidate IDs without retry", () => {
  assert.deepEqual(
    repairPlan.map((p) => p.label),
    [
      "1-single-1",
      "1-single-2",
      "1-group-1-2",
      "2-group-1-2",
      "2-single-1",
      "2-single-2",
    ],
  );
  for (const arm of ["single", "group"])
    assert.deepEqual(
      repairPlan.filter((p) => p.arm === arm).flatMap((p) => p.items),
      [...repairInputs, ...repairInputs],
    );
});
test("repair metrics reject lost IDs and separate explicit wording from validity", () => {
  const rows = repairInputs.map((i) => ({
    candidate: i.candidate,
    spanishMeaning: "algo",
    spanishOriginal: "Desenvainó la espada.",
    spanishExample: "Una frase de ejemplo.",
  }));
  assert.deepEqual(scoreRepair(repairInputs, { entries: rows }), {
    matched: 2,
    valid: true,
    explicitSheath: false,
  });
  assert.equal(
    scoreRepair(repairInputs, { entries: [rows[0], rows[0]] }).valid,
    false,
  );
  rows[1].spanishOriginal = "Sacó la espada de la vaina.";
  assert.equal(
    scoreRepair(repairInputs, { entries: rows.reverse() }).explicitSheath,
    true,
  );
});
