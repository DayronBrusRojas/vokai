import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { loadDevSubset } from "../datasets/load.ts";
import { compareManifestSchema } from "./live-compare.ts";
import { replayOccurrenceAblation } from "./occurrence-ablation.ts";
import type { CapturedAttempt } from "./live-score.ts";

const manifestPath = resolve(
  process.argv[2] ?? "evals/experiments/h03-occurrence-v1.json",
);
const manifest = compareManifestSchema.parse(
  JSON.parse(await readFile(manifestPath, "utf8")),
);
const dir = resolve("evals/results/local", manifest.id);
const attempts = (await readFile(join(dir, "attempts.jsonl"), "utf8"))
  .split(/\r?\n/)
  .filter(Boolean)
  .map((line) => JSON.parse(line) as CapturedAttempt);
const { cases } = await loadDevSubset(manifest.caseIds);
const result = await replayOccurrenceAblation(attempts, cases);
const report = JSON.stringify(result, null, 2);
await writeFile(join(dir, "occurrence-ablation.json"), report + "\n");
console.log(report);
