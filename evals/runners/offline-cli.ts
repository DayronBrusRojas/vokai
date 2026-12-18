import { mkdir, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { loadValidatedResponsesFile, runOfflineEvaluation } from "./offline.ts";

const args = process.argv.slice(2);
const inputPath =
  args[0] ?? resolve("evals/fixtures/synthetic-baseline-responses.jsonl");
const outputPath = args[1] ?? resolve("evals/results/local/baseline-run.json");
const experimentId = args[2] ?? "synthetic-offline-baseline-v1";

const responses = await loadValidatedResponsesFile(inputPath);
const run = await runOfflineEvaluation({
  experimentId,
  sourceKind: "synthetic_offline_fixture",
  responses,
  provider: "synthetic-offline-fixture",
  effectiveModel: null,
  promptTaskId: "combined",
  config: {
    inputFile: basename(inputPath),
    note: "Controlled synthetic fixture demonstrating all 10 evaluation failure/success modes.",
  },
});

await mkdir(resolve(outputPath, ".."), { recursive: true });
await writeFile(outputPath, JSON.stringify(run, null, 2) + "\n", "utf8");
console.log(
  JSON.stringify(
    {
      saved: outputPath,
      experimentId: run.trace.experimentId,
      sourceKind: run.trace.sourceKind,
      caseCount: run.trace.caseCount,
      unpublishedCandidates: run.summary.unpublishedCandidates,
      rejectionReasons: run.summary.rejectionReasons,
    },
    null,
    2,
  ),
);
