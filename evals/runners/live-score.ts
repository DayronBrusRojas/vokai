import { createHash } from "node:crypto";
import {
  arpabetToPhonetics,
  lookupCmuVariants,
} from "../../src/domain/phonetics.ts";
import type { EvalCase } from "../schemas/dataset.ts";
import type { RecordedCaseResponse } from "../schemas/run.ts";
import type { LiveCaptureRecord } from "./live-pilot.ts";

export type CapturedAttempt = LiveCaptureRecord & {
  batch: number;
  caseIds: string[];
};

/** First attempt per provider and batch: the first pass, kept apart from repeats. */
export function firstPass(attempts: readonly CapturedAttempt[]) {
  const seen = new Set<string>();
  return attempts.filter((attempt) => {
    const key = `${attempt.provider}:${attempt.batch}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function entriesOf(data: unknown): unknown[] {
  const entries = (data as { entries?: unknown } | null)?.entries;
  return Array.isArray(entries) ? entries : [];
}

/**
 * Pronunciation Vokai would render for the chosen CMUdict variant. The model
 * only picks a variant number; the IPA comes from the bundled dictionary.
 */
function renderedPronunciation(evalCase: EvalCase, entry: unknown) {
  const variant = (entry as { pronunciationVariant?: unknown } | undefined)
    ?.pronunciationVariant;
  const cmu = lookupCmuVariants(evalCase.targetForm);
  if (cmu.length < 2 || !Number.isInteger(variant)) return undefined;
  const chosen = cmu[(variant as number) - 1];
  if (!chosen) return { entryKey: "out_of_range" };
  return {
    entryKey: chosen.entryKey,
    ipa: arpabetToPhonetics(chosen.arpabet, chosen.entryKey).ipa,
  };
}

/**
 * Turns captured batches into one recorded response per case. Citation and
 * offsets are left out: in combined@v2 Vokai, not the model, builds the
 * excerpt from the sentence and the form it sent.
 */
export function responsesFor(
  attempts: readonly CapturedAttempt[],
  provider: string,
  cases: readonly EvalCase[],
): RecordedCaseResponse[] {
  const byId = new Map(cases.map((item) => [item.id, item]));
  return attempts
    .filter((attempt) => attempt.provider === provider && attempt.ok)
    .flatMap((attempt) => {
      const entries = entriesOf(attempt.rawData);
      const requestedCandidates = attempt.caseIds.map((caseId, index) => ({
        candidate: index + 1,
        caseId,
      }));
      return attempt.caseIds.map((caseId, index) => {
        const evalCase = byId.get(caseId)!;
        const entry = entries.find(
          (item) =>
            (item as { candidate?: unknown } | null)?.candidate === index + 1,
        );
        const pronunciation = evalCase.expectedPronunciation
          ? renderedPronunciation(evalCase, entry)
          : undefined;
        return {
          caseId,
          rawCombinedBatch: { requestedCandidates, entries },
          ...(pronunciation ? { pronunciation } : {}),
        };
      });
    });
}

export interface ArmOperations {
  provider: string;
  requests: number;
  succeeded: number;
  errors: Record<string, number>;
  latenciesMs: number[];
  /** Sum over attempts that reported tokens; `null` if none did. */
  totalTokens: number | null;
  tokenAttempts: number;
  harness: string | null;
  harnessVersions: string[];
  effectiveModels: string[];
  reportedEfforts: string[];
}

/** Batch-level operations: each request counted once, never per case. */
export function armOperations(
  attempts: readonly CapturedAttempt[],
  provider: string,
): ArmOperations {
  const own = attempts.filter((attempt) => attempt.provider === provider);
  const unique = (values: (string | null)[]) => [
    ...new Set(values.filter((value): value is string => Boolean(value))),
  ];
  const tokens = own.filter((attempt) => attempt.totalTokens !== null);
  return {
    provider,
    requests: own.length,
    succeeded: own.filter((attempt) => attempt.ok).length,
    errors: own.reduce<Record<string, number>>((all, attempt) => {
      if (attempt.errorKind)
        all[attempt.errorKind] = (all[attempt.errorKind] ?? 0) + 1;
      return all;
    }, {}),
    latenciesMs: own.map((attempt) => attempt.latencyMs),
    totalTokens: tokens.length
      ? tokens.reduce((sum, attempt) => sum + (attempt.totalTokens ?? 0), 0)
      : null,
    tokenAttempts: tokens.length,
    harness: unique(own.map((attempt) => attempt.harness))[0] ?? null,
    harnessVersions: unique(own.map((attempt) => attempt.harnessVersion)),
    effectiveModels: unique(own.map((attempt) => attempt.effectiveModel)),
    reportedEfforts: unique(own.map((attempt) => attempt.reportedEffort)),
  };
}

export interface ReviewRow {
  reviewId: string;
  caseId: string;
  sentence: string;
  target: string;
  gloss: string;
  spanishMeaning: string;
  spanishOriginal: string;
  example: string;
  spanishExample: string;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Blind review rows: the provider is replaced by a stable opaque ID and rows
 * are ordered by a hash, so reviewers cannot infer the arm from position. The
 * key linking IDs to providers is returned separately and stays private.
 */
export function blindReview(
  responses: Map<string, RecordedCaseResponse[]>,
  cases: readonly EvalCase[],
  salt: string,
) {
  const byId = new Map(cases.map((item) => [item.id, item]));
  const digest = (value: string) =>
    createHash("sha256").update(`${salt}:${value}`).digest("hex");
  const rows: (ReviewRow & { provider: string })[] = [];
  for (const [provider, items] of responses)
    for (const item of items) {
      const evalCase = byId.get(item.caseId)!;
      const index =
        item.rawCombinedBatch?.requestedCandidates.find(
          (req) => req.caseId === item.caseId,
        )?.candidate ?? 0;
      const entry = (item.rawCombinedBatch?.entries ?? []).find(
        (candidate) =>
          (candidate as { candidate?: unknown } | null)?.candidate === index,
      ) as Record<string, unknown> | undefined;
      if (!entry) continue;
      rows.push({
        provider,
        reviewId: "",
        caseId: item.caseId,
        sentence: evalCase.text,
        target: evalCase.targetForm,
        gloss: text(entry.gloss),
        spanishMeaning: text(entry.spanishMeaning),
        spanishOriginal: text(entry.spanishOriginal),
        example: text(entry.example),
        spanishExample: text(entry.spanishExample),
      });
    }
  rows.sort((a, b) =>
    digest(`${a.provider}:${a.caseId}`).localeCompare(
      digest(`${b.provider}:${b.caseId}`),
    ),
  );
  rows.forEach((row, index) => {
    row.reviewId = `R${String(index + 1).padStart(2, "0")}`;
  });
  const key = rows.map(({ reviewId, provider, caseId }) => ({
    reviewId,
    provider,
    caseId,
  }));
  const sheet: ReviewRow[] = rows.map((row) => {
    const copy: Partial<typeof row> = { ...row };
    delete copy.provider;
    return copy as ReviewRow;
  });
  return { sheet, key };
}
