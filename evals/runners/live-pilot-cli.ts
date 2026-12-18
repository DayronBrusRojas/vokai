import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import { combinedOutputSchema } from "../../src/workflow/generation/model-requests.ts";
import { loadPilotDataset } from "../datasets/load.ts";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  createRequestBudget,
  type LiveCaptureRecord,
} from "./live-pilot.ts";

const maxRequestsArg = Number(process.env.VOKAI_EVAL_MAX_REQUESTS ?? 12);
const ledgerPath = resolve(
  process.env.VOKAI_EVAL_BUDGET_LEDGER ??
    "evals/results/local/pilot-a.budget.json",
);
const execute = process.argv.includes("--execute");

const pilotUrl = process.env.VOKAI_AGENT_PILOT_URL ?? "";
const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";

const combinedSpec = resolvePromptSpec("combined");
const assembledCheck = assembleAuthoritativePrompt({
  taskId: combinedSpec.taskId,
  requestedVersion: combinedSpec.version,
  requestedTemplateHash: combinedSpec.templateHash,
  outputSchema: combinedOutputSchema as {
    properties?: Record<string, unknown>;
  },
  serializedInput: "",
});
if (!assembledCheck.ok) {
  throw new Error(
    `Combined prompt assembly check failed: ${assembledCheck.reason}`,
  );
}

if (!execute) {
  console.log(
    JSON.stringify(
      {
        mode: "dry_run",
        maxRequests: maxRequestsArg,
        budgetMode: "persistent",
        ledgerPath,
        taskId: combinedSpec.taskId,
        promptVersion: combinedSpec.version,
        templateHash: combinedSpec.templateHash,
        assembledHash: assembledCheck.trace.assembledHash,
        note: "Pass --execute when the authorized Antigravity pilot service is running and you explicitly approve spending up to maxRequests.",
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

if (!pilotUrl || pilotToken.length < 32) {
  console.error(
    JSON.stringify({
      status: "blocked",
      reason: "pilot_env_missing",
      consumedRequests: 0,
    }),
  );
  process.exit(2);
}

const availability = await checkPilotAvailability({ pilotUrl, pilotToken });
if (!availability.reachable || availability.busy) {
  console.error(
    JSON.stringify({
      status: "blocked",
      reason: availability.reachable ? "pilot_busy" : "pilot_unreachable",
      httpStatus: availability.status,
      consumedRequests: 0,
    }),
  );
  process.exit(2);
}

const budget = createRequestBudget(maxRequestsArg, { ledgerPath });
const manifest = JSON.parse(
  await readFile(resolve("evals/experiments/pilot-a-dev-8.json"), "utf8"),
) as { caseIds: string[]; batchSize: number };
const dataset = await loadPilotDataset({ checkPilotQuotas: true });
const devCases = dataset.cases.filter(
  (item) => item.split === "dev" && manifest.caseIds.includes(item.id),
);

const records: LiveCaptureRecord[] = [];
for (let i = 0; i < devCases.length; i += manifest.batchSize) {
  const batch = devCases.slice(i, i + manifest.batchSize);
  const candidates = batch.map((c, idx) => ({
    candidate: idx + 1,
    lemma: c.lemma,
    form: c.targetForm,
    sentence: c.text,
  }));
  const record = await capturePilotLearnCall({
    config: { pilotUrl, pilotToken, preference: "fast" },
    budget,
    label: `pilot-a-batch-${Math.floor(i / manifest.batchSize) + 1}`,
    taskId: "combined",
    data: { level: "B2", candidates },
    outputSchema: combinedOutputSchema,
  });
  records.push(record);
  if (!record.ok) break;
}

// Keep raw live captures out of Git under evals/results/local/.
const outDir = resolve("evals/results/local");
await mkdir(outDir, { recursive: true });
const outFile = resolve(outDir, `pilot-a-${Date.now()}.json`);
const payloadSchema = z.object({
  budget: z.object({
    limit: z.number(),
    consumed: z.number(),
    remaining: z.number(),
    mode: z.enum(["memory", "persistent"]),
    ledgerPath: z.string().optional(),
  }),
  datasetHash: z.string(),
  records: z.array(z.unknown()),
});
const payload = payloadSchema.parse({
  budget: budget.snapshot(),
  datasetHash: dataset.hash,
  records,
});
await writeFile(outFile, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(
  JSON.stringify({ saved: outFile, budget: payload.budget }, null, 2),
);
