import { scoreRubric, efficiency } from "../evals/benchmark/rubric.ts";

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  median,
  total,
  quotaPlan,
  repairComparison,
} from "../evals/benchmark/report.ts";
import { inspectCatalog } from "../evals/benchmark/catalog.mjs";
import { codexModelArgs } from "../deploy/codex/codex.mjs";
import { verifyAcpSelection } from "../deploy/antigravity/acp.mjs";
import {
  createRequestBudget,
  requireBenchmarkCheckpoint,
} from "../evals/runners/budget-ledger.ts";

test("do not impute missing tokens, merge partial pairs or reuse stale budgets", () => {
  assert.equal(total([100, null]), null);
  assert.equal(total([0, 0]), 0);
  assert.equal(median([3, 7, 1, 2]), 2.5);
  assert.throws(() => median([]));
  assert.throws(() =>
    repairComparison([{ round: 1, arm: "group", latencyMs: 1 }]),
  );
  assert.throws(
    () => requireBenchmarkCheckpoint(createRequestBudget(52)),
    /Stale/,
  );
  assert.deepEqual(
    quotaPlan(["a", "b", "c", "d"]).stages.map((s) => s.ceiling),
    [96, 792, 1368],
  );
});
test("model selections require a safe CLI argument and confirmed ACP config", () => {
  assert.deepEqual(codexModelArgs(null), []);
  assert.throws(() => codexModelArgs("--help"));
  assert.deepEqual(codexModelArgs("m.v1"), ["--model", "m.v1"]);
  assert.throws(() => verifyAcpSelection("a", "b", "low", "low"));
  assert.throws(() => verifyAcpSelection("a", "a", "medium", "low"));
  verifyAcpSelection("a", "a", "low", "low");
});
test("catalog uses only metadata, discards account fields and stops pagination loops", async () => {
  const calls: string[] = [];
  const result = await inspectCatalog(
    "codex",
    async (method: string) => {
      calls.push(method);
      if (method === "model/list")
        return {
          data: [
            { id: "v1", private: "secret" },
            { hidden: true, id: "secret" },
          ],
        };
      return {
        email: "secret",
        rateLimits: { primary: { usedPercent: 12, windowDurationMins: 5 } },
      };
    },
    () => {},
  );
  assert.deepEqual(calls, [
    "initialize",
    "model/list",
    "account/rateLimits/read",
  ]);
  assert.equal(JSON.stringify(result).includes("secret"), false);
  await assert.rejects(
    inspectCatalog(
      "codex",
      async () => ({ data: [], nextCursor: "a" }),
      () => {},
    ),
    /truncated/,
  );
  const options = await inspectCatalog(
    "antigravity",
    async (method: string) => {
      assert.ok(["initialize", "session/new"].includes(method));
      return {
        protocolVersion: 1,
        sessionId: "secret",
        configOptions: [
          { category: "model", options: [{ value: "v", name: "test" }] },
        ],
      };
    },
    () => {},
  );
  assert.equal(JSON.stringify(options).includes("secret"), false);
});

test("lexical validity alone never passes a card or imputes a cost", () => {
  const row = {
    blindId: "a",
    ratings: { lexical: "yes", presentation: "yes" },
  };
  const input = {
    version: "2026.1",
    rows: [row, { blindId: "b", ratings: { ...row.ratings, context: "no" } }],
  };
  assert.deepEqual(scoreRubric(input).cards, {
    assessed: 2,
    failed: 1,
    accepted: 0,
    undetermined: 1,
  });
  assert.throws(() => scoreRubric({ ...input, rows: [row, row] }));
  assert.deepEqual(
    efficiency({ accepted: 0, tokens: 210, elapsedMs: 99, calls: 1 }),
    { tokensPerAccepted: null, msPerAccepted: null, acceptedPerCall: 0 },
  );
  assert.equal(
    efficiency({ accepted: 2, tokens: null, elapsedMs: 99, calls: 1 })
      .tokensPerAccepted,
    null,
  );
});
