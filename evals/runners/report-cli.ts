import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { compareRuns } from "../metrics/compare.ts";
import { evalRunSchema } from "../schemas/run.ts";
import { renderEvalReport } from "./report.ts";

const args = process.argv.slice(2);
const basePath = args[0] ?? resolve("evals/results/local/baseline-run.json");
const candPath = args[1];
const outputPath = args[2] ?? resolve("evals/results/local/baseline-report.md");

const baseline = evalRunSchema.parse(
  JSON.parse(await readFile(basePath, "utf8")),
);
let comparison;
let targetRun = baseline;
if (candPath) {
  const candidate = evalRunSchema.parse(
    JSON.parse(await readFile(candPath, "utf8")),
  );
  comparison = compareRuns(baseline, candidate);
  targetRun = candidate;
}

const markdown = renderEvalReport(targetRun, comparison);
await mkdir(resolve(outputPath, ".."), { recursive: true });
await writeFile(outputPath, markdown, "utf8");
console.log(`Wrote report to ${outputPath}`);
