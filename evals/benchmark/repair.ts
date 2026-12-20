import { z } from "zod";
import { translationsSchema } from "../../src/workflow/generation/model-requests.ts";
import { createHash } from "node:crypto";

export const repairStudy = "translation-batch-2026-v1";
export const repairInputs = [
  {
    candidate: 1,
    dictionaryWord: "lantern",
    englishMeaning: "A portable light with a protective case",
    englishOriginal:
      "Mara set the brass lantern beside the blue door before dawn.",
    englishExample: "A small lantern lit the path.",
  },
  {
    candidate: 2,
    dictionaryWord: "draw",
    englishMeaning: "Pull a sword out of its sheath",
    englishOriginal: "The guard drew his sword from the scabbard.",
    englishExample: "The knight drew his sword to defend the gate.",
  },
];
export const repairHash = createHash("sha256")
  .update(JSON.stringify(repairInputs))
  .digest("hex");
export const repairSchema = z.toJSONSchema(translationsSchema, {
  target: "draft-07",
});
export const repairPlan = [1, 2].flatMap((round) => {
  const arms = round === 1 ? ["single", "group"] : ["group", "single"];
  return arms.flatMap((arm) =>
    (arm === "single" ? repairInputs.map((i) => [i]) : [repairInputs]).map(
      (items) => ({
        arm,
        round,
        items,
        label: [round, arm, ...items.map((i) => i.candidate)].join("-"),
      }),
    ),
  );
});
export function scoreRepair(items: typeof repairInputs, data: unknown) {
  const result = translationsSchema.safeParse(data);
  if (!result.success)
    return { valid: false, matched: 0, explicitSheath: null };
  const entries = result.data.entries;
  const matched = items.filter(
    (i) => entries.filter((e) => e.candidate === i.candidate).length === 1,
  ).length;
  const valid = matched === items.length && entries.length === items.length;
  const sword = entries.find((e) => e.candidate === 2);
  return {
    valid,
    matched,
    explicitSheath:
      valid && sword
        ? /\b(?:vaina|funda|estuche)\b/iu.test(sword.spanishOriginal)
        : null,
  };
}
