import { z } from "zod";
const rating = z.enum(["yes", "no", "uncertain"]).nullable();
const labels = z.strictObject({
  lexical: rating,
  context: rating,
  coherence: rating,
  presentation: rating,
  fidelity: rating,
  naturalness: rating,
  details: rating,
  ambiguity: rating,
  example: rating,
  usefulVocabulary: rating,
  pronunciation: rating,
  semanticDuplicate: rating,
  description: rating,
  query: rating,
  image: rating,
  audio: rating,
});
export const rubric = z.strictObject({
  version: z.literal("2026.1"),
  rows: z
    .array(
      z.strictObject({ blindId: z.string().min(1), ratings: labels.partial() }),
    )
    .min(1),
});
export function scoreRubric(value: unknown) {
  const { rows } = rubric.parse(value);
  if (new Set(rows.map((r) => r.blindId)).size !== rows.length)
    throw Error("Duplicate blind ID");
  const flags = labels.keyof().options;
  const dimensions = Object.fromEntries(
    flags.map((key) => {
      const counts = { yes: 0, no: 0, uncertain: 0, unrated: 0 };
      for (const r of rows) counts[r.ratings[key] ?? "unrated"]++;
      return [key, counts];
    }),
  );
  const decisions = rows.map(({ ratings: r }) => {
    const values = [
      r.lexical,
      r.context,
      r.coherence,
      r.presentation,
      r.fidelity,
      r.naturalness,
      r.details,
      r.example,
      r.usefulVocabulary,
      r.pronunciation,
    ];
    if (values.includes("no") || r.semanticDuplicate === "yes") return "failed";
    return values.every((v) => v === "yes") && r.semanticDuplicate === "no"
      ? "accepted"
      : "undetermined";
  });
  return {
    dimensions,
    cards: {
      assessed: rows.length,
      accepted: decisions.filter((v) => v === "accepted").length,
      failed: decisions.filter((v) => v === "failed").length,
      undetermined: decisions.filter((v) => v === "undetermined").length,
    },
  };
}
export function efficiency(t: {
  calls: number;
  elapsedMs: number;
  tokens: number | null;
  accepted: number | null;
}) {
  const { calls, elapsedMs, tokens, accepted } = t;
  if (
    ![calls, elapsedMs, tokens, accepted].every(
      (n) => n == null || (Number.isSafeInteger(n) && n >= 0),
    )
  )
    throw Error("Invalid usage");
  return {
    tokensPerAccepted: accepted && tokens != null ? tokens / accepted : null,
    msPerAccepted: accepted ? elapsedMs / accepted : null,
    acceptedPerCall: calls && accepted != null ? accepted / calls : null,
  };
}
