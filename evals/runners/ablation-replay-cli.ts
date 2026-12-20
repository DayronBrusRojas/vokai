import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { loadDevSubset } from "../datasets/load.ts";
import { ablationMarkdown, replayAblation } from "./ablation-replay.ts";
import { compareManifestSchema } from "./live-compare.ts";
import type { CapturedAttempt } from "./live-score.ts";

/** Offline only: reads captured attempts, makes no request of any kind. */
async function main() {
  const manifestPath = resolve(
    process.argv[2] ?? "evals/experiments/provider-compare-v1.json",
  );
  const manifest = compareManifestSchema.parse(
    JSON.parse(await readFile(manifestPath, "utf8")),
  );
  const dir = resolve("evals/results/local", manifest.id);
  const raw = await readFile(join(dir, "attempts.jsonl"), "utf8");
  const attempts = raw
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as CapturedAttempt);
  const { cases } = await loadDevSubset(manifest.caseIds);
  const result = replayAblation(
    attempts,
    cases,
    manifest.providers.map((item) => item.id),
  );
  const out = join(dir, "ablation.json");
  await writeFile(out, JSON.stringify(result, null, 2) + "\n");
  console.log(ablationMarkdown(result));
  console.log(`\nWrote ${out} (manifest ${dirname(manifestPath)})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
