import { requireBenchmarkCheckpoint } from "./budget-ledger.ts";
import { mkdir, appendFile, readFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
  type LiveCaptureRecord,
} from "./live-pilot.ts";
import { checkoutState, providerUrl } from "./live-compare.ts";
import {
  miningPlan,
  miningDatasetHash,
  scoreMining,
} from "./mining-comparison.ts";

import {
  resolvePromptSpec,
  assembleAuthoritativePrompt,
  MINING_EVAL_TASKS,
} from "../../prompts/registry.mjs";
const args = process.argv.slice(2);
const full = args.includes("--indexed-prompt");
const id = full ? "mining-prompt-v1" : "mining-schema-v1";
const plan = miningPlan(full);
const root = resolve("evals/results/local");
const dir = resolve(root, id);
const file = resolve(dir, "attempts.jsonl");
const parentPath = resolve(root, "live-requests.budget.json");
const provider = "antigravity";
const log = (data: unknown) => console.log(JSON.stringify(data));
const state = checkoutState();
const meta = {
  experiment: id,
  dataset: "pilot-b-v1",
  datasetHash: miningDatasetHash,
  ...state,
};
if (args.includes("--score")) {
  const records = (await readFile(file, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line) as LiveCaptureRecord & typeof meta);
  for (const [index, r] of records.entries()) {
    const item = plan[r.attemptNumber - 1];
    if (
      !item ||
      r.attemptNumber !== index + 1 ||
      r.provider !== provider ||
      r.dataset !== meta.dataset ||
      r.requestedPreference !== "fast" ||
      r.experiment !== id ||
      r.datasetHash !== miningDatasetHash ||
      r.label !== item.passage.id + "-" + item.arm ||
      r.taskId !== item.taskId ||
      r.promptVersion !== item.expectedVersion
    )
      throw new Error("Capture does not match the mining plan.");
    const tasks = MINING_EVAL_TASKS;
    const spec = resolvePromptSpec(item.taskId, {
      tasks,
      expectedVersion: item.expectedVersion,
    });
    const expected = assembleAuthoritativePrompt({
      tasks,
      taskId: item.taskId,
      requestedVersion: spec.version,
      requestedTemplateHash: spec.templateHash,
      outputSchema: item.outputSchema,
      serializedInput: "",
    });
    if (
      !expected.ok ||
      spec.templateHash !== r.templateHash ||
      expected.trace.assembledHash !== r.expectedAssembledHash ||
      (r.traceMatch && r.assembledHash !== expected.trace.assembledHash)
    )
      throw Error("Mining trace differs from the registered instructions.");
    log({
      label: r.label,
      model: r.effectiveModel,
      ok: r.ok,
      latencyMs: r.latencyMs,
      score: r.traceMatch
        ? scoreMining(item.passage, item.arm, r.rawData)
        : null,
    });
  }
} else if (!args.includes("--execute")) {
  log({
    ...meta,
    mode: "dry_run",
    plan: plan.map((i) => [i.passage.id, i.arm, i.taskId, i.expectedVersion]),
  });
} else {
  const pilotUrl = providerUrl(provider);
  const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";
  if (!pilotUrl || pilotToken.length < 32)
    throw new Error("Missing authorized pilot");
  const config = { pilotUrl, pilotToken, preference: "fast" as const };
  // A new machine must never silently start a second global allowance.
  await access(parentPath);
  await mkdir(dir, { recursive: true });
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, {
    ledgerPath: parentPath,
  });
  requireBenchmarkCheckpoint(parent);
  try {
    const budget = createRequestBudget(plan.length, {
      ledgerPath: resolve(dir, "budget.json"),
      parent,
    });
    try {
      if (
        budget.snapshot().consumed ||
        parent.snapshot().remaining < plan.length
      )
        throw new Error(
          "Study already started or insufficient shared budget. Do not replay.",
        );
      let model: string | null = null;
      for (const {
        passage,
        arm,
        taskId,
        expectedVersion,
        data,
        outputSchema,
      } of plan) {
        const activity = await checkPilotAvailability(config);
        if (
          activity.busy !== false ||
          !(await checkPilotSession(config)).connected
        )
          throw new Error("Service unavailable, busy or signed out.");
        const record = await capturePilotLearnCall({
          config,
          budget,
          provider,
          label: passage.id + "-" + arm,
          taskId,
          expectedVersion,
          data,
          outputSchema,
          validate: (value) => scoreMining(passage, arm, value).valid,
        });
        const score = record.traceMatch
          ? scoreMining(passage, arm, record.rawData)
          : null;
        await appendFile(
          file,
          JSON.stringify({ ...meta, ...record, arm, score }) + "\n",
          { mode: 0o600 },
        );
        log({
          label: record.label,
          model: record.effectiveModel,
          ok: record.ok,
          error: record.errorKind,
          latencyMs: record.latencyMs,
          score,
          global: parent.snapshot().consumed,
        });
        if (
          !record.ok ||
          !record.effectiveModel ||
          (model && model !== record.effectiveModel)
        )
          throw new Error(
            "Incomplete or incomparable arm. No automatic retry.",
          );
        model = record.effectiveModel;
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
