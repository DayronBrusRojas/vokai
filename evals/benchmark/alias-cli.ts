// Isolated alias probes, separate from the interrupted literary study.
import { access, appendFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import {
  repairInputs,
  repairHash,
  repairSchema,
  scoreRepair,
} from "./repair.ts";
import { checkoutState, providerUrl } from "../runners/live-compare.ts";
import {
  capturePilotLearnCall,
  checkPilotSession,
  checkPilotAvailability,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
} from "../runners/live-pilot.ts";

const root = resolve("evals/results/local");
const dir = resolve(root, "aliases-2026-v1");
const models = ["haiku", "opus", "fable"];
async function run() {
  const state = checkoutState();
  const pilotUrl = providerUrl("claude");
  const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";
  if (
    !state.commit ||
    state.dirty !== false ||
    !pilotUrl ||
    pilotToken.length < 32
  )
    throw Error("No authorized pilot");
  const ledgerPath = resolve(root, "live-requests.budget.json");
  await access(ledgerPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, { ledgerPath });
  try {
    if (parent.snapshot().consumed !== 112 || parent.pending().length)
      throw Error("Wrong checkpoint");
    await mkdir(dir, { recursive: true });
    const budget = createRequestBudget(models.length, {
      parent,
      ledgerPath: resolve(dir, "budget.json"),
    });
    try {
      if (budget.snapshot().consumed) throw Error("Spent slots");
      for (const model of models) {
        const config = {
          pilotUrl,
          pilotToken,
          model,
          preference: "fast" as const,
        };
        if (
          (await checkPilotAvailability(config)).busy !== false ||
          !(await checkPilotSession(config)).connected
        )
          throw Error("Unavailable pilot");
        const r = await capturePilotLearnCall({
          config,
          budget,
          label: "aliases-2026-" + model,
          provider: "claude",
          taskId: "translations",
          expectedVersion: "v2",
          data: repairInputs,
          outputSchema: repairSchema,
          validate: (raw) => scoreRepair(repairInputs, raw).valid,
        });
        await appendFile(
          resolve(dir, "attempts.jsonl"),
          JSON.stringify({ ...state, ...r }) + "\n",
          { mode: 0o600 },
        );
        console.log(
          JSON.stringify({
            commit: state.commit,
            at: r.timestamp,
            datasetHash: repairHash,
            model,
            flag: r.transmittedEffort,
            transmitted: r.transmittedModel,
            reported: r.effectiveModel,
            level: r.reportedEffort,
            ms: r.latencyMs,
            tokens: r.totalTokens,
            ok: r.ok,
            error: r.errorKind,
            version: r.harnessVersion,
            assembledHash: r.assembledHash,
          }),
        );
        if (r.errorKind === "invalid" || r.errorKind === "schema_invalid")
          continue;
        if (
          !r.ok ||
          r.transmittedModel !== model ||
          r.transmittedEffort !== "low"
        )
          break;
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
if (process.argv.includes("--execute")) await run();
else console.log({ models, requests: models.length });
