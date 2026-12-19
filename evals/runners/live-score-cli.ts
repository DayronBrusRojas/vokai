import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadDevSubset, PILOT_DATASET_VERSION } from "../datasets/load.ts";
import { compareManifestSchema } from "./live-compare.ts";
import {
  armOperations,
  blindReview,
  firstPass,
  responsesFor,
  type CapturedAttempt,
} from "./live-score.ts";
import { runOfflineEvaluation } from "./offline.ts";

// Offline only: reads captured attempts and never contacts a provider.
const manifestPath = resolve(
  process.argv.find((arg) => arg.endsWith(".json")) ??
    "evals/experiments/provider-compare-v1.json",
);
const manifest = compareManifestSchema.parse(
  JSON.parse(await readFile(manifestPath, "utf8")),
);
const dir = resolve("evals/results/local", manifest.id);
const attempts = (await readFile(resolve(dir, "attempts.jsonl"), "utf8"))
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line) as CapturedAttempt);
const { cases, subsetHash } = await loadDevSubset(manifest.caseIds);
const pass = firstPass(attempts);

const metric = (value: {
  value: number | null;
  numerator: number;
  denominator: number;
}) => (value.value === null ? "—" : `${value.numerator}/${value.denominator}`);
const arms = [];
const responses = new Map();
for (const provider of manifest.providers.map((item) => item.id)) {
  const own = responsesFor(pass, provider, cases);
  responses.set(provider, own);
  const ops = armOperations(attempts, provider);
  const run = await runOfflineEvaluation({
    experimentId: `${manifest.id}-${provider}`,
    sourceKind: "recorded_provider_output",
    cases,
    datasetVersion: PILOT_DATASET_VERSION,
    datasetHash: subsetHash,
    responses: own,
    provider,
    effectiveModel: ops.effectiveModels.join(", ") || null,
    config: { firstPassOnly: true, manifest: manifest.id },
  });
  await writeFile(
    resolve(dir, `eval-${provider}.json`),
    JSON.stringify(run, null, 2) + "\n",
  );
  const d = run.summary.deterministic;
  const l = run.summary.linguistic;
  arms.push({
    provider,
    operations: ops,
    firstPass: {
      requests: pass.filter((item) => item.provider === provider).length,
      published: cases.length - run.summary.unpublishedCandidates,
      structuralValidity: metric(d.structuralValidity),
      candidateIdentity: metric(d.candidateIdentityIntegrity),
      phrasalParticles: metric(d.phrasalParticleRetention),
      senseTriage: metric(l.contextualSenseMatchTriage),
      knownBad: metric(l.knownBadTranslationRate),
      pronunciation: metric(l.contextualPronunciationAccuracy),
      rejectionReasons: run.summary.rejectionReasons,
      requiresHumanJudgment: run.summary.requiresHumanJudgmentCount,
    },
  });
}

const { sheet, key } = blindReview(responses, cases, subsetHash);
const summary = {
  experiment: manifest.id,
  scoredAt: new Date().toISOString(),
  subsetHash,
  attempts: attempts.length,
  note: "Sense triage uses synonym lists over ai_proposed labels; it is not human ground truth. Citation and offsets are built by Vokai in combined@v2 and are not provider outputs.",
  arms,
};
await writeFile(
  resolve(dir, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
await writeFile(
  resolve(dir, "review-sheet.json"),
  JSON.stringify(sheet, null, 2) + "\n",
);
// The key stays in the ignored local directory until the review is complete.
await writeFile(
  resolve(dir, "review-key.private.json"),
  JSON.stringify(key, null, 2) + "\n",
);

console.log(
  [
    "| Arm | Requests | Published | Schema | Identity | Sense triage | Known bad | Pronunciation | Median latency |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...arms.map((arm) => {
      const sorted = [...arm.operations.latenciesMs].sort((a, b) => a - b);
      const median = sorted.length
        ? sorted[Math.floor((sorted.length - 1) / 2)]
        : null;
      const f = arm.firstPass;
      return `| ${arm.provider} | ${arm.operations.requests} | ${f.published}/${cases.length} | ${f.structuralValidity} | ${f.candidateIdentity} | ${f.senseTriage} | ${f.knownBad} | ${f.pronunciation} | ${median === null ? "—" : `${(median / 1000).toFixed(1)} s`} |`;
    }),
  ].join("\n"),
);
