import { z } from "zod";
import { combinedSchema } from "../../src/workflow/generation/model-requests.ts";
import { occurrenceHint } from "../../src/domain/study-evidence.ts";
import type { EvalCase } from "../schemas/dataset.ts";
import { comparisonCandidates, type CompareManifest } from "./live-compare.ts";

export const reviewCard = z.object({
  blindId: z.string().min(1),
  before: z.string(),
  target: z.string(),
  after: z.string(),
  meaning: z.string(),
  gloss: z.string(),
  translation: z.string(),
  example: z.string(),
  translated: z.string(),
  ipa: z.string().nullable(),
});

// The archived request is reconstructed, not read from a wire log.
// Keep observable fields separate from any linguistic judgments.
export function traceReviewCard(
  cases: readonly EvalCase[],
  shape: CompareManifest["candidateShape"],
  caseId: string,
  rawData: unknown,
  card: z.infer<typeof reviewCard>,
) {
  const index = cases.findIndex((c) => c.id === caseId);
  const source = cases[index];
  if (!source || new Set(cases.map((c) => c.id)).size !== cases.length)
    throw Error("Ambiguous case identity");
  const { text, startOffset: start, endOffset: end, targetForm } = source;
  if (start < 0 || end > text.length || text.slice(start, end) !== targetForm)
    throw Error("Invalid source span");
  const request = comparisonCandidates(cases, shape)[index]!;
  const { entries } = combinedSchema.parse(rawData);
  const matches = entries.filter((e) => e.candidate === request.candidate);
  if (matches.length !== 1) throw Error("Missing or duplicate candidate");
  const entry = matches[0]!;
  const option = request.phoneticOptions?.find(
    (o) => o.variant === entry.pronunciationVariant,
  );
  if (request.phoneticOptions && !option)
    throw Error("Unknown pronunciation variant");
  const expected = {
    before: text.slice(0, start),
    target: targetForm,
    after: text.slice(end),
    meaning: entry.spanishMeaning,
    gloss: entry.gloss,
    translation: entry.spanishOriginal,
    example: entry.example,
    translated: entry.spanishExample,
    ipa: option?.ipa ?? null,
  };
  const differences = (
    Object.keys(expected) as (keyof typeof expected)[]
  ).filter((k) => card[k] !== expected[k]);
  return {
    caseId,
    source: { span: [start, end], ...occurrenceHint(text, targetForm, start) },
    reconstructedCandidate: request,
    capturedEntry: entry,
    presentationDifferences: differences,
  };
}
