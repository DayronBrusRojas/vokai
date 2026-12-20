import { readFile, access, mkdir, appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
} from "../runners/live-pilot.ts";
import { checkoutState, providerUrl } from "../runners/live-compare.ts";
import {
  repairStudy,
  repairHash,
  repairSchema,
  repairPlan,
  scoreRepair,
} from "./repair.ts";

const root = resolve("evals/results/local");
const parentPath = resolve(root, "live-requests.budget.json");
const dir = resolve(root, repairStudy);
const file = resolve(dir, "attempts.jsonl");
if (!process.argv.includes("--execute")) {
  console.log({
    study: repairStudy,
    datasetHash: repairHash,
    requests: repairPlan.length,
    order: repairPlan.map((p) => p.label),
    retries: 0,
  });
} else {
  const state = checkoutState();
  const pilotUrl = providerUrl("antigravity");
  const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";
  if (
    !pilotUrl ||
    pilotToken.length < 32 ||
    !state.commit ||
    state.dirty !== false
  )
    throw Error("A clean checkout and an authorized pilot are required.");
  const config = { pilotUrl, pilotToken, preference: "fast" as const };
  await access(parentPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, {
    ledgerPath: parentPath,
  });
  try {
    if (
      parent.pending().length ||
      parent.snapshot().consumed !== 41 ||
      parent.snapshot().remaining < repairPlan.length
    )
      throw Error(
        "Require reconciled shared ledger at the pre-registered checkpoint (41).",
      );
    await mkdir(dir, { recursive: true });
    if (
      await readFile(file, "utf8").catch((e) => {
        if (e.code !== "ENOENT") throw e;
        return "";
      })
    )
      throw Error("Existing capture");
    const budget = createRequestBudget(repairPlan.length, {
      parent,
      ledgerPath: resolve(dir, "budget.json"),
    });
    try {
      if (budget.snapshot().consumed) throw Error("Never replay spent slots.");
      let model: string | null = null;
      for (const step of repairPlan) {
        if (
          (await checkPilotAvailability(config)).busy !== false ||
          !(await checkPilotSession(config)).connected
        )
          throw Error("Pilot busy or disconnected.");
        const record = await capturePilotLearnCall({
          config,
          budget,
          label: step.label,
          provider: "antigravity",
          taskId: "translations",
          expectedVersion: "v2",
          data: step.items,
          outputSchema: repairSchema,
          validate: (raw) => scoreRepair(step.items, raw).valid,
        });
        await appendFile(
          file,
          JSON.stringify({
            ...state,
            experiment: repairStudy,
            datasetHash: repairHash,
            round: step.round,
            arm: step.arm,
            ...record,
          }) + "\n",
          { mode: 0o600 },
        );
        console.log({
          attempt: record.attemptNumber,
          ok: record.ok,
          ms: record.latencyMs,
          remaining: parent.snapshot().remaining,
        });
        if (
          !record.ok ||
          !record.effectiveModel ||
          (model && model !== record.effectiveModel)
        )
          throw Error("Stopped on error or model change.");
        model = record.effectiveModel;
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
