// Maintainer replay. Whitelist measurements, never learner text or generated sentences.
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { loadDevSubset } from "../datasets/load.ts";
import { scoreCase } from "../metrics/scoring.ts";
import { responsesFor, type CapturedAttempt } from "../runners/live-score.ts";
import { comparisonCandidates } from "../runners/live-compare.ts";
import { replayDeck } from "../runners/occurrence-ablation.ts";
import { repairInputs, scoreRepair } from "./repair.ts";
import { loadLanguageCases } from "./language.ts";
import {
  screenOccurrence,
  compatibleVariant,
  assessEnvelope,
} from "./occurrence-checks.ts";
import { combinedSchema } from "../../src/workflow/generation/model-requests.ts";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const language = await loadLanguageCases();
type Capture = CapturedAttempt & {
  commit: string;
  inputHash: string;
  datasetHash?: string;
};
for (const study of ["matched-2026-v1", "reader-2026-v1"]) {
  const raw = await readFile(
    "evals/results/local/" + study + "/attempts.jsonl",
    "utf8",
  );
  const rows = [];
  const attempts = raw
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line) as Capture);
  if (
    study === "matched-2026-v1" &&
    digest(raw) !==
      "507636884cf0ae50a93d166eaa225f2e9476ff8dc5d8493d462195382688c81f"
  )
    throw Error("Changed matched captures");
  for (const [i, r] of attempts.entries()) {
    if (
      !r.provider ||
      r.attemptNumber !== i + 1 ||
      ((!r.traceMatch ||
        r.assembledHash !== r.expectedAssembledHash ||
        r.transmittedModel !== r.requestedModel) &&
        !(
          r.taskId === "readerSentences" &&
          !r.ok &&
          r.errorKind === "invalid"
        )) ||
      r.promptVersion !== "v2"
    )
      throw Error("Invalid trace");
    const common = {
      commit: r.commit,
      slot: i + 1,
      at: r.timestamp,
      provider: r.provider,
      harness: r.harness,
      version: r.harnessVersion,
      requested: r.requestedModel,
      transmitted: r.transmittedModel,
      reported: r.effectiveModelId ?? r.effectiveModel,
      preference: r.requestedPreference,
      flag: r.transmittedEffort,
      level: r.reportedEffort,
      task: r.taskId,
      prompt: r.promptVersion,
      templateHash: r.templateHash,
      assembledHash: r.assembledHash,
      batch: r.batch,
      inputHash: r.inputHash,
      ms: r.latencyMs,
      ok: r.ok,
      error: r.errorKind,
      input: r.inputTokens,
      output: r.outputTokens,
      tokens: r.totalTokens,
      cached: r.cachedInputTokens,
      reasoning: r.reasoningOutputTokens,
    };
    const check = (data: unknown) => {
      if (digest(JSON.stringify(data)) !== r.inputHash)
        throw Error("Changed inputs");
    };
    if (r.taskId === "readerSentences") {
      const batch = r.caseIds.map((id) => language.find((c) => c.id === id)!);
      check({
        alignments: false,
        sentences: batch.map((c, j) => ({ id: j + 1, text: c.text })),
      });
      const answers = r.ok
        ? (r.rawData as { sentences: { id: number; translation: string }[] })
            .sentences
        : [];
      const grades = batch.map((c, j) => {
        const matches = answers.filter((e) => e.id === j + 1);
        const text =
          matches.length === 1
            ? matches[0].translation.trim().toLocaleLowerCase("es")
            : "";
        const cues = c.expected.translationMustPreserve ?? [];
        return {
          id: c.id,
          covered: !!text && text !== c.text.toLowerCase(),
          hits: cues.filter((t) => text.includes(t)).length,
          cues: cues.length,
          flags: (c.expected.translationMustNotInvent ?? []).filter((t) =>
            text.includes(t),
          ).length,
        };
      });
      rows.push({ ...common, grades });
      continue;
    }
    if (r.taskId === "translations") {
      check(repairInputs);
      rows.push({
        ...common,
        explicitSheath: scoreRepair(repairInputs, r.rawData).explicitSheath,
      });
      continue;
    }
    const { cases, subsetHash } = await loadDevSubset(r.caseIds);
    if (subsetHash !== r.datasetHash) throw Error("Changed corpus");
    check({
      level: "B2",
      candidates: comparisonCandidates(cases, "occurrence"),
    });
    const valid = combinedSchema.safeParse(r.rawData);
    if (valid.success !== r.ok) throw Error("Validation drift");
    const responses = responsesFor([r], r.provider, cases);
    const replay = r.ok ? await replayDeck(r, cases) : null;
    const grades = cases.map((c, j) => {
      const entry = valid.data?.entries.find((e) => e.candidate === j + 1);
      const grade = scoreCase(c, responses[j]);
      const card = replay?.published[j];
      const selected = responses[j]?.pronunciation;
      const check =
        entry && c.expectedPronunciation
          ? {
              ...screenOccurrence(
                c.id,
                entry.visualDescription,
                entry.spanishOriginal,
              ),
              key: selected?.entryKey ?? null,
              selected: selected?.ipa ?? null,
              rendered: card?.ipa ?? null,
              compatible: compatibleVariant(
                c.id,
                selected?.entryKey,
                selected?.ipa,
                grade.linguistic.contextualPronunciation === "correct",
              ),
            }
          : null;
      return {
        id: c.id,
        sense: grade.linguistic.senseMatch,
        check,
        ipa: grade.linguistic.contextualPronunciation,
        example: grade.linguistic.exampleCoherence.autoParticleOrRootOk,
        identity: grade.deterministic.candidateIdentityValid,
        duplicate: grade.deterministic.duplicateDetected,
        published: card?.published ?? false,
        exact: card?.cited ?? false,
        description: !!entry?.visualDescription.trim(),
        query: !!entry?.visualQuery.trim(),
        strategy: entry?.visualStrategy ?? null,
      };
    });
    rows.push({
      ...common,
      subsetHash,
      association: assessEnvelope(
        r.rawData,
        cases.map((_, j) => j + 1),
      ),
      grades,
    });
  }
  await writeFile(
    "docs/benchmark/2026/" + study + ".json",
    JSON.stringify({ study, digest: digest(raw), rows }, null, 2) + "\n",
  );
  console.log(study, rows.length);
  if (process.argv.includes("--matched-only")) break;
}
