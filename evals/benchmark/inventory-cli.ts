// Maintainer-only replay. Never publish raw captures, caller fields or review keys.
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import { combinedOutputSchema } from "../../src/workflow/generation/model-requests.ts";
import { loadDevSubset } from "../datasets/load.ts";
import { aggregateEvaluations } from "../metrics/aggregate.ts";
import { scoreCase } from "../metrics/scoring.ts";
import { responsesFor, type CapturedAttempt } from "../runners/live-score.ts";
import { compareManifestSchema } from "../runners/live-compare.ts";
import {
  miningPlan,
  scoreMining,
  miningDatasetHash,
} from "../runners/mining-comparison.ts";
import {
  repairHash,
  repairPlan,
  repairStudy,
  repairSchema,
  scoreRepair,
} from "./repair.ts";

// The 2026 release is frozen. New studies need their own reviewed fingerprints.
const sources: Record<string, [string, string]> = {
  "provider-compare-v1": [
    "354f55a",
    "8b35b619e06700edff5076b0d33a6a8cd111f5758491c9333e5440dc7c98aa09",
  ],
  "effort-balanced-v1": [
    "354f55a",
    "960c0e0cfc201eb45169424f0e25a8e51726d5e22bf2390a76b500be622e588c",
  ],
  "effort-advanced-v1": [
    "f6e2dfc",
    "e3223e8b301deb3eafad03c6982ede5b33d9a6e6ee0bbe360f5f0cad218b74c5",
  ],
  "h03-legacy-v1": [
    "0e985f8",
    "0cdb70549aa9ace0ffad3064e63796ee0b2b514e56d464d7b2988bdd51336e3f",
  ],
  "h03-occurrence-v1": [
    "0e985f8",
    "de6da3990c6615cac277590d55d1a72cff233ceb6a32afb189c5142e395fa255",
  ],
  "mining-schema-v1": [
    "4835529",
    "bad8580d45ba430c262975f13499b81f5a94dea030cce177fb7f4e94aa5f2c6b",
  ],
  [repairStudy]: [
    "2a9fa8e",
    "d9691d37051069ffe6063a570d684d548b4366c3e9a26ad1c1fe038cb40afb98",
  ],
};
const rows = [];
const mining = miningPlan(false);
for (const [study, [commit, digest]] of Object.entries(sources)) {
  const dir = "evals/results/local/" + study + "/";
  const raw = await readFile(dir + "attempts.jsonl");
  if (createHash("sha256").update(raw).digest("hex") !== digest)
    throw Error("Unrecognized private capture: " + study);
  const attempts: CapturedAttempt[] = raw
    .toString("utf8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  const combined = study !== repairStudy && study !== "mining-schema-v1";
  const manifest = combined
    ? compareManifestSchema.parse(
        JSON.parse(
          await readFile("evals/experiments/" + study + ".json", "utf8"),
        ),
      )
    : null;
  const subset = manifest ? await loadDevSubset(manifest.caseIds) : null;
  if (subset) {
    const runs = (await readdir(dir)).filter((f) => /^run-.*\.json$/.test(f));
    if (runs.length !== 1) throw Error("Missing run metadata");
    const meta = JSON.parse(await readFile(dir + runs[0], "utf8"));
    if (
      !meta.commit.startsWith(commit) ||
      meta.subsetHash !== subset.subsetHash
    )
      throw Error("Changed reference set");
  }
  for (const [index, a] of attempts.entries()) {
    if (!a.ok || a.attemptNumber !== index + 1 || !a.provider || !a.traceMatch)
      throw Error("Invalid capture");
    const schema = combined
      ? combinedOutputSchema
      : study === repairStudy
        ? repairSchema
        : mining[index].outputSchema;
    const spec = resolvePromptSpec(a.taskId, {
      expectedVersion: a.promptVersion,
    });
    const prompt = assembleAuthoritativePrompt({
      taskId: spec.taskId,
      requestedVersion: spec.version,
      requestedTemplateHash: spec.templateHash,
      outputSchema: schema,
      serializedInput: "",
    });
    if (
      !prompt.ok ||
      prompt.trace.assembledHash !== a.assembledHash ||
      a.templateHash !== spec.templateHash
    )
      throw Error("Prompt drift: " + study);
    const common = {
      study,
      commit,
      attempt: a.attemptNumber,
      timestamp: a.timestamp,
      provider: a.provider,
      protocol: a.provider === "codex" ? "exec JSONL" : "ACP",
      harness: a.harness,
      harnessVersion: a.harnessVersion,
      requestedModel: a.requestedModel,
      effectiveModel: a.effectiveModel,
      requestedPreference: a.requestedPreference,
      reportedEffort: a.reportedEffort,
      taskId: a.taskId,
      promptVersion: a.promptVersion,
      templateHash: a.templateHash,
      assembledHash: a.assembledHash,
      latencyMs: a.latencyMs,
      tokenSource: a.tokenSource,
      inputTokens: a.inputTokens,
      outputTokens: a.outputTokens,
      totalTokens: a.totalTokens,
      cachedInputTokens: a.cachedInputTokens ?? null,
      reasoningTokens: a.reasoningOutputTokens ?? null,
      errors: 0,
      retries: 0,
    };
    if (subset) {
      const cases = a.caseIds.map((id) =>
        subset.cases.find((c) => c.id === id)!,
      );
      const responses = responsesFor([a], a.provider, cases);
      const scored = cases.map((c, i) => scoreCase(c, responses[i]));
      const metrics = aggregateEvaluations(scored);
      const l = metrics.linguistic;
      const entries = (a.rawData as { entries: Record<string, unknown>[] })
        .entries;
      const filled = (key: string) =>
        entries.filter((e) => typeof e[key] === "string" && e[key].trim())
          .length;
      const presentation = {
        descriptions: filled("visualDescription"),
        queries: filled("visualQuery"),
        glosses: filled("gloss"),
        examples: filled("example"),
        translations: filled("spanishOriginal"),
      };
      rows.push({
        ...common,
        arm: manifest?.candidateShape ?? "legacy",
        datasetHash: subset.subsetHash,
        ...presentation,
        requested: cases.length,
        accepted: cases.length - metrics.unpublishedCandidates,
        identity: metrics.deterministic.candidateIdentityIntegrity.numerator,
        matches: l.contextualSenseMatchTriage.numerator,
        bad: l.knownBadTranslationRate.numerator,
        ipaMatches: l.contextualPronunciationAccuracy.numerator,
        ipaExpected: l.contextualPronunciationAccuracy.denominator,
      });
    } else if (study === repairStudy) {
      const p = repairPlan[index];
      const result = scoreRepair(p.items, a.rawData);
      if (!result.valid || a.label !== p.label)
        throw Error("Repair plan mismatch");
      rows.push({
        ...common,
        arm: p.arm,
        datasetHash: repairHash,
        round: p.round,
        requested: p.items.length,
        accepted: result.matched,
        explicitSheath: result.explicitSheath,
      });
    } else {
      const p = mining[index];
      const score = scoreMining(p.passage, p.arm, a.rawData);
      if (!score.valid || a.label !== p.passage.id + "-" + p.arm)
        throw Error("Invalid mining response");
      rows.push({
        ...common,
        arm: p.arm,
        datasetHash: miningDatasetHash,
        expected: score.expected,
        hits: score.matched,
        returned: score.returned,
        accepted: score.accepted,
      });
    }
  }
}
const result = { edition: "2026.1", date: "2026-12-20", sources, rows };
if (process.argv.includes("--check")) {
  const frozen = JSON.parse(
    await readFile("docs/benchmark/2026/captures.json", "utf8"),
  );
  if (JSON.stringify(frozen) !== JSON.stringify(result))
    throw Error("Stored metrics differ from replay");
  console.log("Matched all " + rows.length + " archived requests.");
} else console.log(JSON.stringify(result, null, 2));
