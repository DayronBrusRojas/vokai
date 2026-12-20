import { readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { isDeepStrictEqual as equal } from "node:util";
import { z } from "zod";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import { combinedOutputSchema } from "../../src/workflow/generation/model-requests.ts";
import { loadDevSubset } from "../datasets/load.ts";
import { compareManifestSchema } from "./live-compare.ts";
import { importHumanReview } from "./human-review.ts";
import { reviewCard, traceReviewCard } from "./review-trace.ts";

const [input, output] = process.argv.slice(2);
if (!input || !output)
  throw Error("Provide private review export and new output paths");
const read = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, "utf8"));
const dir = ".private/review";
if (dirname(resolve(output)) !== resolve(dir))
  throw Error("Keep traces in .private/review");
const experiments = z.enum([
  "provider-compare-v1",
  "effort-balanced-v1",
  "effort-advanced-v1",
  "h03-legacy-v1",
  "h03-occurrence-v1",
]);
const identity = z.object({
  blindId: z.string(),
  experiment: experiments,
  provider: z.string(),
  requestedPreference: z.string(),
  caseId: z.string(),
  batch: z.number().int().positive(),
  attemptNumber: z.number().int().positive(),
});
const key = await read(dir + "/answer-key.json");
const imported = importHumanReview(await read(input), key);
const { entries } = z.object({ entries: z.array(identity) }).parse(key);
const source = (await readFile(dir + "/cards.js", "utf8")).trim();
if (!source.startsWith("const cards=") || !source.endsWith(";"))
  throw Error("Unexpected review bundle");
const cards = z
  .array(reviewCard)
  .parse(JSON.parse(source.slice("const cards=".length, -1)));
if (
  cards.length !== 54 ||
  cards.length !== entries.length ||
  new Set(cards.map((c) => c.blindId)).size !== cards.length
)
  throw Error("Ambiguous review bundle");
const capture = z.object({
  attemptNumber: z.number().int().positive(),
  provider: z.string(),
  requestedPreference: z.string(),
  batch: z.number().int().positive(),
  caseIds: z.array(z.string()),
  ok: z.literal(true),
  traceMatch: z.literal(true),
  schemaValid: z.literal(true),
  templateHash: z.string(),
  assembledHash: z.string(),
  expectedAssembledHash: z.string(),
  taskId: z.string(),
  promptVersion: z.string(),
  rawData: z.unknown(),
});
const rows = [];
const seen = new Set<string>();
for (const experiment of experiments.options) {
  const manifest = compareManifestSchema.parse(
    await read("evals/experiments/" + experiment + ".json"),
  );
  const folder = "evals/results/local/" + experiment + "/";
  const files = (await readdir(folder)).filter((f) => /^run-.*\.json$/.test(f));
  if (files.length !== 1) throw Error("Expected a single run per experiment");
  const meta = z
    .object({
      experiment: experiments,
      commit: z.string(),
      plan: z.array(
        z.object({
          batch: z.number(),
          provider: z.string(),
          preference: z.string(),
        }),
      ),
      caseIds: z.array(z.string()),
      candidateShape: z.enum(["legacy", "occurrence"]).default("legacy"),
      subsetHash: z.string(),
      templateHash: z.string(),
      assembledHash: z.string(),
    })
    .parse(await read(folder + files[0]));
  const { cases, subsetHash } = await loadDevSubset(manifest.caseIds);
  const spec = resolvePromptSpec("combined", { expectedVersion: "v2" });
  const prompt = assembleAuthoritativePrompt({
    taskId: spec.taskId,
    requestedVersion: spec.version,
    requestedTemplateHash: spec.templateHash,
    outputSchema: combinedOutputSchema,
    serializedInput: "",
  });
  if (
    !prompt.ok ||
    manifest.id !== experiment ||
    meta.experiment !== experiment ||
    manifest.taskId !== spec.taskId ||
    manifest.promptVersion !== spec.version ||
    !equal(meta.caseIds, manifest.caseIds) ||
    meta.subsetHash !== subsetHash ||
    meta.candidateShape !== (manifest.candidateShape ?? "legacy") ||
    meta.assembledHash !== prompt.trace.assembledHash ||
    meta.templateHash !== spec.templateHash
  )
    throw Error("Unverified run metadata");
  const attempts = (await readFile(folder + "attempts.jsonl", "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => capture.parse(JSON.parse(line)));
  const bindings = entries.filter((e) => e.experiment === experiment);
  if (
    attempts.length !== meta.plan.length ||
    attempts.some(
      (a, i) =>
        a.provider !== meta.plan[i].provider ||
        a.batch !== meta.plan[i].batch ||
        a.requestedPreference !== meta.plan[i].preference,
    ) ||
    bindings.length !== attempts.reduce((n, a) => n + a.caseIds.length, 0)
  )
    throw Error("Incomplete capture set");
  for (const id of bindings) {
    const card = cards.find((c) => c.blindId === id.blindId);
    const matches = attempts.filter(
      (a) => a.attemptNumber === id.attemptNumber,
    );
    const a = matches[0];
    const batch = cases.slice(
      (id.batch - 1) * manifest.batchSize,
      id.batch * manifest.batchSize,
    );
    const binding = JSON.stringify([experiment, id.attemptNumber, id.caseId]);
    if (
      !card ||
      !manifest.providers.some(
        (p) => p.id === id.provider && p.preference === id.requestedPreference,
      ) ||
      seen.has(binding) ||
      matches.length !== 1 ||
      a.provider !== id.provider ||
      a.requestedPreference !== id.requestedPreference ||
      a.batch !== id.batch ||
      !equal(
        a.caseIds,
        batch.map((c) => c.id),
      ) ||
      a.templateHash !== spec.templateHash ||
      a.assembledHash !== meta.assembledHash ||
      a.expectedAssembledHash !== meta.assembledHash ||
      a.taskId !== spec.taskId ||
      a.promptVersion !== spec.version
    )
      throw Error("Unverified capture binding");
    seen.add(binding);
    const review = imported.reviews.find((r) => r.blindId === id.blindId);
    rows.push({
      position: cards.indexOf(card) + 1,
      reviewed: review?.complete ?? false,
      experiment,
      commit: meta.commit,
      attempt: id.attemptNumber,
      batch: id.batch,
      level: manifest.level,
      ...traceReviewCard(
        batch,
        meta.candidateShape,
        id.caseId,
        a.rawData,
        card,
      ),
    });
  }
}
const differences = rows.filter((r) => r.presentationDifferences.length).length;
await writeFile(
  output,
  JSON.stringify(
    {
      source: "offline_reconstruction",
      rows: rows.sort((a, b) => a.position - b.position),
    },
    null,
    2,
  ) + "\n",
  { flag: "wx", mode: 0o600 },
);
console.log({
  proposals: rows.length,
  reviewed: rows.filter((r) => r.reviewed).length,
  differences,
});
if (differences) process.exitCode = 1;
