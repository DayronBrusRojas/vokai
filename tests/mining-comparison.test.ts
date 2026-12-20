import assert from "node:assert/strict";
import test from "node:test";
import { miningPlan, scoreMining } from "../evals/runners/mining-comparison.ts";
import {
  capturePilotLearnCall,
  createRequestBudget,
} from "../evals/runners/live-pilot.ts";
import { MINING_EVAL_TASKS, resolvePromptSpec } from "../prompts/registry.mjs";
import { createAgentHandler } from "../deploy/shared/pilot-handler.mjs";
import { serve, TOKEN } from "./support/agent-services.ts";
test("mining arms balance order, keep targets private and count only unique grounded hits", () => {
  const [a, b, c, d] = miningPlan(false);
  assert.deepEqual(
    [a.arm, b.arm, c.arm, d.arm],
    ["v2", "indexed-schema", "indexed-schema", "v2"],
  );
  assert.deepEqual(a.data, b.data);
  assert.deepEqual(Object.keys(a.data.sentences[0]), ["id", "text"]);
  assert.equal(JSON.stringify(a.data).includes("expectedOccurrences"), false);
  const candidate = { form: "wind", lemma: "wind", sentenceId: "s2" };
  const raw = { candidates: [candidate] };
  assert.deepEqual(scoreMining(a.passage, a.arm, raw), {
    valid: true,
    returned: 1,
    accepted: 0,
    rejected: { ambiguous: 1 },
    matched: 0,
    expected: 4,
    omitted: 4,
  });
  assert.equal(scoreMining(b.passage, b.arm, raw).valid, false);
  const indexed = { ...candidate, occurrenceIndex: 1 };
  assert.deepEqual(
    scoreMining(b.passage, b.arm, {
      candidates: [indexed, indexed, { ...indexed, occurrenceIndex: 4 }],
    }),
    {
      valid: true,
      returned: 3,
      accepted: 1,
      rejected: { duplicate: 1, invalid_offset: 1 },
      matched: 1,
      expected: 4,
      omitted: 3,
    },
  );
});
test("the v3 prompt requires an opt-in service and a distinct trace", async (t) => {
  assert.throws(() => resolvePromptSpec("vocabularyIndexed"), /Unknown/);
  const [a, b] = miningPlan(true);
  const budget = createRequestBudget(2);
  const pilotUrl = await serve(
    t,
    createAgentHandler({
      token: Buffer.from(TOKEN),
      templates: undefined,
      startLogin: undefined,
      confirmLogin: undefined,
      readQuota: undefined,
      harness: undefined,
      tasks: MINING_EVAL_TASKS,
      runTurn: async () => ({ data: { candidates: [] } }),
    }),
  );
  const run = (i: typeof a) =>
    capturePilotLearnCall({
      config: { pilotUrl, pilotToken: TOKEN },
      budget,
      label: i.arm,
      taskId: i.taskId,
      expectedVersion: i.expectedVersion,
      data: i.data,
      outputSchema: i.outputSchema,
      validate: (v) => scoreMining(i.passage, i.arm, v).valid,
    });
  const first = await run(a),
    second = await run(b);
  assert.ok(first.ok && second.ok);
  assert.notEqual(first.templateHash, second.templateHash);
  assert.notEqual(first.assembledHash, second.assembledHash);
  assert.equal(second.promptVersion, "v3");
});
