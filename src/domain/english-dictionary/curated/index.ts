import type { DictionarySense } from "../contracts.ts";
import { commonPhrasalVerbs } from "./common-phrasal-verbs.ts";
import { narrativeExpressions } from "./narrative-expressions.ts";

// High-frequency phrasal verbs & narrative expressions curated for Vokai readers.
export const CURATED_SENSES: Record<string, DictionarySense[]> = {
  ...commonPhrasalVerbs,
  ...narrativeExpressions,
};
