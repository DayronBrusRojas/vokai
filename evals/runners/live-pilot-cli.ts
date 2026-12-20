import { requireBenchmarkCheckpoint } from "./budget-ledger.ts";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import {
  combinedOutputSchema,
  combinedSchema,
} from "../../src/workflow/generation/model-requests.ts";
import { loadDevSubset } from "../datasets/load.ts";
import {
  BudgetExhaustedError,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
} from "./budget-ledger.ts";
import {
  checkoutState,
  compareManifestSchema,
  planComparison,
  comparisonCandidates,
  providerUrl,
} from "./live-compare.ts";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
} from "./live-pilot.ts";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const manifestPath = resolve(
  args.find((arg) => arg.endsWith(".json")) ??
    "evals/experiments/provider-compare-v1.json",
);
const manifest = compareManifestSchema.parse(
  JSON.parse(await readFile(manifestPath, "utf8")),
);
const localDir = resolve("evals/results/local");
const outDir = resolve(localDir, manifest.id);
const globalLedger = resolve(localDir, "live-requests.budget.json");
const studyLedger = resolve(outDir, "budget.json");
const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";

// Environment overrides may lower the ceiling, never raise it.
const override = Number(process.env.VOKAI_EVAL_MAX_REQUESTS);
const ceiling = Number.isInteger(override)
  ? Math.min(override, manifest.maxRequests)
  : manifest.maxRequests;

function print(value: unknown, stream: "out" | "err" = "out") {
  const line = JSON.stringify(value, null, 2);
  if (stream === "err") console.error(line);
  else console.log(line);
}

const reconcileAt = args.indexOf("--reconcile");
if (reconcileAt >= 0) {
  const attempt = Number(args[reconcileAt + 1]);
  const note = args[reconcileAt + 2] ?? "operator reconciled without replay";
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, {
    ledgerPath: globalLedger,
  });
  const budget = createRequestBudget(ceiling, {
    ledgerPath: studyLedger,
    parent,
  });
  budget.reconcile(attempt, note);
  print({
    reconciled: attempt,
    pending: budget.pending(),
    globalPending: parent.pending(),
  });
  budget.release();
  parent.release();
  process.exit(0);
}

const spec = resolvePromptSpec(manifest.taskId, {
  expectedVersion: manifest.promptVersion,
});
const assembled = assembleAuthoritativePrompt({
  taskId: spec.taskId,
  requestedVersion: spec.version,
  requestedTemplateHash: spec.templateHash,
  outputSchema: combinedOutputSchema as {
    properties?: Record<string, unknown>;
  },
  serializedInput: "",
});
if (!assembled.ok)
  throw new Error(`Prompt assembly failed: ${assembled.reason}`);
const { cases, subsetHash } = await loadDevSubset(manifest.caseIds);

// Availability uses GET /activity only: no inference is consumed.
interface Availability {
  configured: boolean;
  reachable: boolean;
  busy: boolean | null;
  status?: number | null;
  /** Session reported by `POST /check`; never an inference request. */
  session?: boolean;
}
const availability: Record<string, Availability> = Object.fromEntries(
  await Promise.all(
    manifest.providers.map(async (item): Promise<[string, Availability]> => {
      const pilotUrl = providerUrl(item.id);
      if (!pilotUrl || pilotToken.length < 32)
        return [item.id, { configured: false, reachable: false, busy: null }];
      const state = await checkPilotAvailability({ pilotUrl, pilotToken });
      const session =
        state.reachable && !state.busy
          ? (await checkPilotSession({ pilotUrl, pilotToken })).connected
          : false;
      return [item.id, { configured: true, ...state, session }];
    }),
  ),
);
// `--providers=codex,claude` limits a controlled repeat to some arms.
const only = args
  .find((arg) => arg.startsWith("--providers="))
  ?.slice("--providers=".length)
  .split(",");
const ready = new Set(
  Object.entries(availability)
    // An arm without a session would only spend budget on 401 answers.
    .filter(([, state]) => state.reachable && !state.busy && state.session)
    .map(([id]) => id)
    .filter((id) => !only || only.includes(id)),
);
const plan = planComparison(manifest, ready);
const meta = {
  experiment: manifest.id,
  startedAt: new Date().toISOString(),
  ...checkoutState(),
  node: process.version,
  taskId: spec.taskId,
  promptVersion: spec.version,
  templateHash: spec.templateHash,
  assembledHash: assembled.trace.assembledHash,
  subsetHash,
  candidateShape: manifest.candidateShape ?? "legacy",
  caseIds: manifest.caseIds,
  ceiling,
  globalCeiling: GLOBAL_REQUEST_CEILING,
  availability,
  plan: plan.map((item) => ({
    batch: item.batch,
    provider: item.provider.id,
    preference: item.provider.preference,
    model: item.provider.model ?? null,
  })),
};

if (!execute) {
  print({ mode: "dry_run", consumedRequests: 0, ...meta });
  process.exit(0);
}
if (!plan.length) {
  print(
    { status: "blocked", reason: "no_ready_provider", availability },
    "err",
  );
  process.exit(2);
}

await mkdir(outDir, { recursive: true });
const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, {
  ledgerPath: globalLedger,
});
requireBenchmarkCheckpoint(parent);
const budget = createRequestBudget(ceiling, {
  ledgerPath: studyLedger,
  parent,
});
const attemptsFile = resolve(outDir, "attempts.jsonl");
await writeFile(
  resolve(outDir, `run-${meta.startedAt.replace(/[:.]/g, "-")}.json`),
  JSON.stringify(meta, null, 2) + "\n",
);

const failedArms = new Set<string>();
try {
  for (const item of plan) {
    if (failedArms.has(item.provider.id)) continue;
    const batch = item.caseIds.map((id) => cases.find((c) => c.id === id)!);
    const record = await capturePilotLearnCall({
      config: {
        pilotUrl: providerUrl(item.provider.id)!,
        pilotToken,
        preference: item.provider.preference,
        model: item.provider.model,
      },
      budget,
      provider: item.provider.id,
      label: `${manifest.id}-batch-${item.batch}-${item.provider.id}`,
      taskId: spec.taskId,
      expectedVersion: spec.version,
      data: {
        level: manifest.level,
        candidates: comparisonCandidates(batch, manifest.candidateShape),
      },
      outputSchema: combinedOutputSchema,
      validate: (data) => combinedSchema.safeParse(data).success,
    });
    // Saved before the next request so a crash keeps every outcome.
    await appendFile(
      attemptsFile,
      JSON.stringify({ ...record, batch: item.batch, caseIds: item.caseIds }) +
        "\n",
    );
    print({
      attempt: record.attemptNumber,
      provider: record.provider,
      ok: record.ok,
      errorKind: record.errorKind,
      latencyMs: record.latencyMs,
    });
    // No automatic retry: a failed arm stops and the reason is reported.
    if (!record.ok) failedArms.add(item.provider.id);
  }
} catch (error) {
  if (!(error instanceof BudgetExhaustedError)) throw error;
  print({ status: "stopped", reason: error.message }, "err");
} finally {
  print({
    saved: attemptsFile,
    budget: budget.snapshot(),
    failedArms: [...failedArms],
  });
  budget.release();
  parent.release();
}
