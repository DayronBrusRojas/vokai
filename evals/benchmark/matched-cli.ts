import { appendFile, access, mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { loadDevSubset } from "../datasets/load.ts";
import {
  combinedSchema,
  combinedOutputSchema,
} from "../../src/workflow/generation/model-requests.ts";
import {
  comparisonCandidates,
  checkoutState,
  providerUrl,
} from "../runners/live-compare.ts";
import {
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
  requireBenchmarkCheckpoint,
} from "../runners/budget-ledger.ts";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
} from "../runners/live-pilot.ts";
import {
  repairInputs,
  repairSchema,
  scoreRepair,
  repairHash,
} from "./repair.ts";

const study = "matched-2026-v1";
const arms = [
  ["claude", "sonnet"],
  ["codex", "gpt-6.3-astra"],
  ["antigravity", "gemini-4-hydrogen"],
  ["antigravity", "gemini-helium"],
] as const;
const batches = [
  ["het-01", "het-02", "het-03", "poly-03"],
  ["phr-01", "idm-02", "amb-02", "ctrl-01"],
  ["ctx-01", "nar-02", "poly-02", "phr-02"],
].map((ids) => ids.map((id) => "dev-" + id));
const plan = [0, 0, 1, 3, 2, 3, 0, 0].flatMap((batch, i) =>
  (i % 2 ? [...arms].reverse() : arms).map(([provider, model]) => ({
    provider,
    model,
    batch,
    preference: i === 1 || i === 6 ? ("balanced" as const) : ("fast" as const),
    label: [study, i + 1, model].join("-"),
  })),
);
const root = resolve("evals/results/local");
const dir = resolve(root, study);
const state = checkoutState();
const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";
async function execute() {
  if (!state.commit || state.dirty !== false || pilotToken.length < 32)
    throw Error("Clean commit and authorized isolated pilots required");
  const ledgerPath = resolve(root, "live-requests.budget.json");
  await access(ledgerPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, { ledgerPath });
  try {
    requireBenchmarkCheckpoint(parent);
    await mkdir(dir, { recursive: true });
    const budget = createRequestBudget(plan.length, {
      parent,
      ledgerPath: resolve(dir, "budget.json"),
    });
    try {
      const file = resolve(dir, "attempts.jsonl");
      const prior = (
        await readFile(file, "utf8").catch((e) => {
          if (e.code === "ENOENT") return "";
          throw e;
        })
      )
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      const claims = budget.claims();
      if (
        prior.length !== claims.length ||
        budget.pending().length ||
        parent.snapshot().consumed !== 47 + prior.length ||
        claims.some(
          (c, i) =>
            c.label !== plan[i]?.label ||
            c.label !== prior[i]?.label ||
            c.parentAttempt !== 48 + i ||
            parent.claims()[47 + i]?.label !== c.label,
        )
      )
        throw Error("Ledger/capture mismatch");
      const stopped = new Set(
        prior
          .filter((r) => {
            // Slot 25 had a valid trace but a null verbForms on the noun.
            // Retain it as failed. Only the preplanned, distinct low-effort slot remains.
            const reviewed =
              r.attemptNumber === 25 &&
              r.label === "matched-2026-v1-7-sonnet" &&
              r.errorKind === "schema_invalid" &&
              r.traceMatch &&
              r.transmittedEffort === "medium";
            return (
              (!r.ok && !reviewed) || r.transmittedModel !== r.requestedModel
            );
          })
          .map((r) => r.requestedModel),
      );
      const end = Number(process.env.VOKAI_MATCHED_END ?? plan.length);
      for (const [index, step] of plan.entries()) {
        if (index < prior.length || index >= end) continue;
        const { provider, model, preference, batch, label } = step;
        if (stopped.has(model)) throw Error("Arm stopped. Do not replay.");
        const pilotUrl = providerUrl(provider);
        if (!pilotUrl) throw Error("Missing pilot");
        const config = { pilotUrl, pilotToken, preference, model };
        if (
          (await checkPilotAvailability(config)).busy !== false ||
          !(await checkPilotSession(config)).connected
        )
          throw Error("Unavailable pilot");
        const translation = batch === 3;
        const caseIds = batches[batch] ?? [];
        const subset = translation ? null : await loadDevSubset(caseIds);
        const data = subset
          ? {
              level: "B2",
              candidates: comparisonCandidates(subset.cases, "occurrence"),
            }
          : repairInputs;
        const record = await capturePilotLearnCall({
          config,
          budget,
          label,
          provider,
          taskId: translation ? "translations" : "combined",
          expectedVersion: "v2",
          data,
          outputSchema: translation ? repairSchema : combinedOutputSchema,
          validate: (raw) =>
            translation
              ? scoreRepair(repairInputs, raw).valid
              : combinedSchema.safeParse(raw).success,
        });
        await appendFile(
          file,
          JSON.stringify({
            ...state,
            ...record,
            caseIds,
            batch,
            datasetHash: subset?.subsetHash ?? repairHash,
            inputHash: createHash("sha256")
              .update(JSON.stringify(data))
              .digest("hex"),
          }) + "\n",
          { mode: 0o600 },
        );
        console.log(
          JSON.stringify([
            parent.snapshot().consumed,
            model,
            preference,
            record.effectiveModel,
            record.reportedEffort,
            record.latencyMs,
            record.errorKind,
          ]),
        );
        if (
          !record.ok ||
          record.transmittedModel !== model ||
          record.transmittedEffort !==
            (preference === "fast" ? "low" : "medium") ||
          (provider === "antigravity" && record.effectiveModelId !== model)
        )
          throw Error("Stopped on selection or response failure");
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
if (process.argv.includes("--execute")) await execute();
else console.log({ study, requests: plan.length, batches, arms, retries: 0 });
