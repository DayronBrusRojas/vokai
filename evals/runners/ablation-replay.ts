import { indexCombinedBatch } from "../../src/workflow/generation/entry-association.ts";
import { parseCombinedEntry } from "../../src/workflow/generation/model-requests.ts";
import { scoreCase } from "../metrics/scoring.ts";
import type { EvalCase } from "../schemas/dataset.ts";
import { firstPass, type CapturedAttempt } from "./live-score.ts";

export type ArmId = "A" | "B" | "C";

export const ARM_LABELS: Record<ArmId, string> = {
  A: "structured only",
  B: "envelope schema",
  C: "full validators",
};

export interface ArmResult {
  arm: ArmId;
  label: string;
  accepted: number;
  rejected: number;
  rejectedByReason: Record<string, number>;
  /** Accepted entries the heuristic triage flags as known_bad. Not ground truth. */
  heuristicKnownBad: number;
  /** Accepted entries with no matching eval case, so triage could not run. */
  triageUnscored: number;
}

export interface ProviderAblation {
  provider: string;
  /** Batch-level requests: every attempt counted once, never per case. */
  requests: number;
  succeeded: number;
  failed: number;
  /** First-pass batches whose answer contained an entries array. */
  batchesWithEntries: number;
  entriesReturned: number;
  arms: ArmResult[];
}

export interface AblationResult {
  heuristicNote: string;
  providers: ProviderAblation[];
}

export const HEURISTIC_NOTE =
  "known_bad comes from the dataset's term lists (scoreCase heuristic triage). It is not a ground-truth error rate.";

interface Verdict {
  reason: string | null;
  knownBad: boolean;
  scored: boolean;
}

function entriesOf(data: unknown): unknown[] | null {
  const entries = (data as { entries?: unknown } | null)?.entries;
  return Array.isArray(entries) ? entries : null;
}

const candidateOf = (entry: unknown) =>
  (entry as { candidate?: unknown } | null)?.candidate;

/** Arm decisions for one batch: A, B and C verdicts per returned entry. */
function judgeBatch(
  attempt: CapturedAttempt,
  entries: readonly unknown[],
  byId: ReadonlyMap<string, EvalCase>,
) {
  const allowed = new Set(attempt.caseIds.map((_, index) => index + 1));
  const indexed = indexCombinedBatch({
    cachedEntries: [],
    freshEntries: entries,
    allowedFreshCandidates: allowed,
  });
  const unknown = new Set(indexed.unknownIds);
  const duplicate = new Set(indexed.duplicateIds);

  return entries.map((entry) => {
    const candidate = candidateOf(entry);
    const isObject =
      typeof entry === "object" && entry !== null && !Array.isArray(entry);
    const evalCase =
      typeof candidate === "number"
        ? byId.get(attempt.caseIds[candidate - 1] ?? "")
        : undefined;
    const scored =
      isObject && evalCase
        ? scoreCase(evalCase, {
            caseId: evalCase.id,
            output: entry as Record<string, unknown>,
          })
        : undefined;
    const knownBad = scored?.linguistic.senseMatch === "known_bad";
    const base = { knownBad, scored: Boolean(scored) };

    const a: Verdict = {
      ...base,
      reason: !isObject
        ? "not_an_object"
        : typeof candidate !== "number"
          ? "no_numeric_candidate"
          : null,
    };
    const b: Verdict = {
      ...base,
      reason:
        a.reason ??
        (parseCombinedEntry(entry).success ? null : "schema_invalid"),
    };
    const c: Verdict = {
      ...base,
      reason:
        b.reason ??
        (unknown.has(candidate as number)
          ? "unknown_candidate_id"
          : duplicate.has(candidate as number)
            ? "duplicate_candidate_id"
            : scored?.deterministic.phrasalParticleIntact === false
              ? "missing_phrasal_particle"
              : null),
    };
    return { A: a, B: b, C: c };
  });
}

function summarize(arm: ArmId, verdicts: readonly Verdict[]): ArmResult {
  const accepted = verdicts.filter((item) => item.reason === null);
  const rejectedByReason: Record<string, number> = {};
  for (const item of verdicts)
    if (item.reason)
      rejectedByReason[item.reason] = (rejectedByReason[item.reason] ?? 0) + 1;
  return {
    arm,
    label: ARM_LABELS[arm],
    accepted: accepted.length,
    rejected: verdicts.length - accepted.length,
    rejectedByReason,
    heuristicKnownBad: accepted.filter((item) => item.knownBad).length,
    triageUnscored: accepted.filter((item) => !item.scored).length,
  };
}

/**
 * Replays captured answers through three acceptance policies without any new
 * request. Entries come from each provider's first pass per batch (repeats are
 * not double counted); requests count every attempt once.
 */
export function replayAblation(
  attempts: readonly CapturedAttempt[],
  cases: readonly EvalCase[],
  providers: readonly string[] = [],
): AblationResult {
  const byId = new Map(cases.map((item) => [item.id, item]));
  const ids = new Set(providers);
  for (const attempt of attempts) ids.add(attempt.provider ?? "unknown");
  const pass = firstPass(attempts);

  const results = [...ids].map((provider): ProviderAblation => {
    const own = attempts.filter(
      (attempt) => (attempt.provider ?? "unknown") === provider,
    );
    const verdicts: Record<ArmId, Verdict[]> = { A: [], B: [], C: [] };
    let batchesWithEntries = 0;
    for (const attempt of pass) {
      if ((attempt.provider ?? "unknown") !== provider) continue;
      const entries = entriesOf(attempt.rawData);
      if (!entries) continue;
      batchesWithEntries += 1;
      for (const judged of judgeBatch(attempt, entries, byId))
        for (const arm of ["A", "B", "C"] as const)
          verdicts[arm].push(judged[arm]);
    }
    return {
      provider,
      requests: own.length,
      succeeded: own.filter((attempt) => attempt.ok).length,
      failed: own.filter((attempt) => !attempt.ok).length,
      batchesWithEntries,
      entriesReturned: verdicts.A.length,
      arms: (["A", "B", "C"] as const).map((arm) =>
        summarize(arm, verdicts[arm]),
      ),
    };
  });
  return { heuristicNote: HEURISTIC_NOTE, providers: results };
}

/** Markdown table: one row per provider and arm. */
export function ablationMarkdown(result: AblationResult) {
  const rows = result.providers.flatMap((item) =>
    item.arms.map((arm) => {
      const reasons = Object.entries(arm.rejectedByReason)
        .map(([reason, count]) => `${reason}=${count}`)
        .join(", ");
      return `| ${item.provider} | ${item.requests} | ${arm.arm} ${arm.label} | ${item.entriesReturned} | ${arm.accepted} | ${arm.rejected} (${reasons || "-"}) | ${arm.heuristicKnownBad} |`;
    }),
  );
  return [
    "| Provider | Requests | Arm | Returned | Accepted | Rejected (by reason) | Heuristic known_bad among accepted |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
    `_${result.heuristicNote}_`,
  ].join("\n");
}
