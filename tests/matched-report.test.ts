import assert from "node:assert/strict";
import test from "node:test";
import data from "../docs/benchmark/2026/matched-2026-v1.json" with { type: "json" };
import { matchedRows } from "../evals/benchmark/matched-report.ts";
test("paired results count failed attempts, distinguish missing targets and keep unknown counters", () => {
  const rows = matchedRows();
  assert.equal(
    rows.reduce((n, r) => n + r.calls, 0),
    24,
  );
  assert.equal(
    rows.reduce((n, r) => n + r.measured, 0),
    45,
  );
  assert.equal(
    rows.reduce((n, r) => n + r.errors, 0),
    1,
  );
  assert.equal(
    rows.reduce((n, r) => n + r.cards, 0),
    92,
  );
  for (const row of rows) {
    if (row.name.startsWith("gemini")) assert.equal(row.perCard, null);
    else assert.equal(row.confirmed, null);
  }
});
test("paired comparison fails on changed inputs or repeated slots", () => {
  const rows = structuredClone(data.rows.filter((r) => r.task === "combined"));
  rows[0].inputHash = "changed";
  assert.throws(() => matchedRows(rows), /Mismatched/);
  rows[0] = rows[1];
  assert.throws(() => matchedRows(rows), /Changed/);
});
