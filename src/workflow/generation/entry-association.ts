import { z } from "zod";
import { meaningsSchema, translationsSchema } from "./model-requests.ts";

export type MeaningEntry = z.infer<typeof meaningsSchema>["entries"][number];
export type TranslationEntry = z.infer<
  typeof translationsSchema
>["entries"][number];

export interface CombinedPair {
  readonly meaning: MeaningEntry;
  readonly translation: TranslationEntry;
  readonly source: "cached" | "fresh";
}

/**
 * Groups entries by `candidate` ID, rejecting unknown IDs and any candidate
 * that appears more than once (never arbitrarily picking the first or last).
 */
export function indexUniqueByCandidate<T extends { candidate: number }>(
  entries: readonly T[],
  allowedCandidates: ReadonlySet<number>,
) {
  const grouped = new Map<number, T[]>();
  const unknownIds = new Set<number>();

  for (const entry of entries) {
    if (!allowedCandidates.has(entry.candidate)) {
      unknownIds.add(entry.candidate);
      continue;
    }
    const list = grouped.get(entry.candidate);
    if (list) list.push(entry);
    else grouped.set(entry.candidate, [entry]);
  }

  const unique = new Map<number, T>();
  const duplicateIds: number[] = [];
  for (const [candidate, list] of grouped) {
    if (list.length > 1) duplicateIds.push(candidate);
    else unique.set(candidate, list[0]);
  }

  return {
    unique,
    duplicateIds,
    unknownIds: [...unknownIds],
  };
}

function parseCombinedPair(
  raw: unknown,
  candidateOverride?: number,
): { meaning: MeaningEntry; translation: TranslationEntry } | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const payload =
    candidateOverride === undefined
      ? raw
      : { ...raw, candidate: candidateOverride };
  const meaning = meaningsSchema.shape.entries.element.safeParse({
    altVisualQuery: "",
    generationPrompt: "",
    requiredVisualElements: [],
    sceneKeywords: [],
    avoidTerms: [],
    reasoning: "",
    ...payload,
  });
  if (!meaning.success) return undefined;
  const translation =
    translationsSchema.shape.entries.element.safeParse(payload);
  if (!translation.success) return undefined;
  if (meaning.data.candidate !== translation.data.candidate) return undefined;
  return { meaning: meaning.data, translation: translation.data };
}

/**
 * Indexes cached `preparedEntry` items and fresh combined model responses into
 * strictly disjoint candidate slots. Duplicate raw entries for a candidate ID
 * reject the entire candidate (even if one duplicate is malformed), and
 * partially invalid entries are never split across meaning and translation.
 */
export function indexCombinedBatch(input: {
  cachedEntries: readonly {
    candidate: number;
    entry: Record<string, unknown>;
  }[];
  freshEntries: readonly unknown[];
  allowedFreshCandidates: ReadonlySet<number>;
}) {
  const pairs = new Map<number, CombinedPair>();
  const duplicateIds = new Set<number>();
  const unknownIds = new Set<number>();
  const invalidIds = new Set<number>();

  for (const cached of input.cachedEntries) {
    const parsed = parseCombinedPair(cached.entry, cached.candidate);
    if (!parsed) {
      invalidIds.add(cached.candidate);
      continue;
    }
    pairs.set(cached.candidate, { ...parsed, source: "cached" });
  }

  // Group fresh raw entries by candidate ID before parsing so a valid duplicate
  // and an invalid duplicate for the same ID still trigger conflict rejection.
  const groupedFresh = new Map<number, unknown[]>();
  for (const raw of input.freshEntries) {
    const candidate =
      typeof raw === "object" && raw !== null
        ? (raw as { candidate?: unknown }).candidate
        : undefined;
    if (typeof candidate !== "number" || !Number.isInteger(candidate)) {
      continue;
    }
    if (!input.allowedFreshCandidates.has(candidate)) {
      unknownIds.add(candidate);
      continue;
    }
    const list = groupedFresh.get(candidate);
    if (list) list.push(raw);
    else groupedFresh.set(candidate, [raw]);
  }

  for (const [candidate, list] of groupedFresh) {
    if (list.length > 1) {
      duplicateIds.add(candidate);
      continue;
    }
    const parsed = parseCombinedPair(list[0]);
    if (!parsed) {
      invalidIds.add(candidate);
      continue;
    }
    pairs.set(candidate, { ...parsed, source: "fresh" });
  }

  return {
    pairs,
    duplicateIds: [...duplicateIds],
    unknownIds: [...unknownIds],
    invalidIds: [...invalidIds],
  };
}
