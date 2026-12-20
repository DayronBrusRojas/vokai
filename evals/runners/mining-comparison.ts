import { z } from "zod";
import { createHash } from "node:crypto";
import {
  PILOT_B_PASSAGES,
  vocabularyV3OutputSchema,
} from "../experiments/vocabulary-v3-contract.ts";
import { wordsSchema } from "../../src/workflow/generation/model-requests.ts";
import { candidateKey } from "../../src/domain/document.ts";
import { resolveCandidateOccurrence } from "../../src/domain/study-evidence.ts";

export type MiningArm = "v2" | "indexed-schema" | "v3";
type Passage = (typeof PILOT_B_PASSAGES)[number];
export const miningDatasetHash = createHash("sha256")
  .update(JSON.stringify(PILOT_B_PASSAGES))
  .digest("hex");

// Reverse the order for the second passage. Never include annotations in input.
export function miningPlan(fullPrompt: boolean) {
  const treatment: MiningArm = fullPrompt ? "v3" : "indexed-schema";
  return PILOT_B_PASSAGES.flatMap((passage, index) => {
    const order: MiningArm[] =
      index % 2 ? [treatment, "v2"] : ["v2", treatment];
    return order.map((arm) => ({
      passage,
      arm,
      taskId: arm === "v3" ? "vocabularyIndexed" : "vocabulary",
      expectedVersion: arm === "v3" ? "v3" : "v2",
      data: {
        level: "B2",
        limit: 8,
        documentPreview: false,
        sentences: passage.sentences.map(({ id, text }) => ({ id, text })),
      },
      outputSchema: z.toJSONSchema(
        arm === "v2" ? wordsSchema : vocabularyV3OutputSchema,
        { target: "draft-07" },
      ),
    }));
  });
}

export function scoreMining(passage: Passage, arm: MiningArm, raw: unknown) {
  const result = (
    arm === "v2" ? wordsSchema : vocabularyV3OutputSchema
  ).safeParse(raw);
  if (!result.success) return { valid: false as const };
  const accepted = new Set<string>();
  const hits = new Set<number>();
  const rejected: Record<string, number> = {};
  function reject(reason: string) {
    rejected[reason] = (rejected[reason] ?? 0) + 1;
  }
  for (const candidate of result.data.candidates) {
    const sentence = passage.sentences.find(
      (s) => s.id === candidate.sentenceId,
    );
    if (!sentence) {
      reject("unknown_sentence");
      continue;
    }
    const resolved = resolveCandidateOccurrence(sentence, candidate);
    if (resolved.status !== "resolved") {
      reject(resolved.status);
      continue;
    }
    const lemma = candidate.lemma.toLowerCase().trim();
    if (!lemma) {
      reject("empty_lemma");
      continue;
    }
    const key = candidateKey({
      ...candidate,
      lemma,
      startOffset: resolved.startOffset,
      endOffset: resolved.endOffset,
    });
    if (accepted.has(key)) {
      reject("duplicate");
      continue;
    }
    if (accepted.size >= 8) {
      reject("limit");
      continue;
    }
    accepted.add(key);
    const match = passage.expectedOccurrences.findIndex(
      (e) =>
        e.sentenceId === sentence.id &&
        e.lemma === lemma &&
        e.startOffset === resolved.startOffset &&
        e.endOffset === resolved.endOffset,
    );
    if (match >= 0) hits.add(match);
  }
  return {
    valid: true as const,
    returned: result.data.candidates.length,
    accepted: accepted.size,
    rejected,
    matched: hits.size,
    expected: passage.expectedOccurrences.length,
    omitted: passage.expectedOccurrences.length - hits.size,
  };
}
