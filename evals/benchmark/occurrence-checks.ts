// Post-hoc screens for the three dev heteronyms. Never infer listening or image quality.
import { indexCombinedBatch } from "../../src/workflow/generation/entry-association.ts";

const targets = new Map([
  [
    "dev-het-01",
    {
      visual: /microphone|recording|recorder|sound studio/i,
      other: /vinyl|trophy/i,
      sentence: [/grab|registr|anot/i, /disco|récord|registro/i],
    },
  ],
  [
    "dev-het-02",
    {
      visual: /clock|timepiece/i,
      other: /weather|breeze|windy/i,
      sentence: [/viento/i, /cuerda/i],
    },
  ],
  [
    "dev-het-03",
    {
      visual: /pipe|plumbing/i,
      other: /guide|leader|team/i,
      sentence: [/guiar|dirigir|liderar/i, /plomo/i],
    },
  ],
]);

export function screenOccurrence(
  id: string,
  description: string,
  sentence: string,
) {
  const t = targets.get(id);
  if (!t) return null;
  return {
    visual: t.visual.test(description),
    conflict: t.other.test(description),
    both: t.sentence.every((c) => c.test(sentence)),
  };
}

export function compatibleVariant(
  id: string,
  key: string | undefined,
  ipa: string | undefined,
  strict: boolean,
) {
  return (
    strict ||
    (id === "dev-het-01" && key === "record(3)" && ipa === "/rɪ.ˈkɔrd/")
  );
}

export function assessEnvelope(data: unknown, allowed: number[]) {
  const entries = (data as { entries?: unknown } | null)?.entries;
  const indexed = indexCombinedBatch({
    cachedEntries: [],
    freshEntries: Array.isArray(entries) ? entries : [],
    allowedFreshCandidates: new Set(allowed),
  });
  return {
    pairs: indexed.pairs.size,
    invalid: indexed.invalidIds,
    unknown: indexed.unknownIds,
    duplicates: indexed.duplicateIds,
    missing: allowed.filter((id) => !indexed.pairs.has(id)),
  };
}
