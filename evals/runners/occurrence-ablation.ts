import { scoreCase } from "../metrics/scoring.ts";
import type { EvalCase } from "../schemas/dataset.ts";
import { firstPass, type CapturedAttempt } from "./live-score.ts";
import {
  PILOT_B_PASSAGES,
  vocabularyV3CandidateSchema,
} from "../experiments/vocabulary-v3-contract.ts";
import { resolveCandidateOccurrence } from "../../src/domain/study-evidence.ts";
import { generateDeck } from "../../src/workflow/generate.ts";
import { parseCombinedEntry } from "../../src/workflow/generation/model-requests.ts";
import { indexCombinedBatch } from "../../src/workflow/generation/entry-association.ts";

// Contract fixtures only. No provider is credited with generating the index.
export function checkMiningContracts() {
  return PILOT_B_PASSAGES.flatMap((passage) =>
    passage.expectedOccurrences.map((expected) => {
      const { lemma, form, sentenceId, occurrenceIndex } = expected;
      const sentence = passage.sentences.find((s) => s.id === sentenceId)!;
      const plain = { lemma, form, sentenceId };
      const indexed = vocabularyV3CandidateSchema.parse({
        ...plain,
        occurrenceIndex,
      });
      const result = resolveCandidateOccurrence(sentence, indexed);
      return {
        passage: passage.id,
        form,
        occurrenceIndex,
        withoutIndex: resolveCandidateOccurrence(sentence, plain).status,
        indexedMatch:
          result.status === "resolved" &&
          result.startOffset === expected.startOffset &&
          result.endOffset === expected.endOffset,
        invalidIndex: resolveCandidateOccurrence(sentence, {
          ...indexed,
          occurrenceIndex: 99,
        }).status,
      };
    }),
  );
}

/** Replay one validated batch. An optional duplicate exercises real repair dispatch.
 * Repair responses reuse the original entry, never the expected sense. */
export async function replayDeck(
  attempt: CapturedAttempt,
  cases: readonly EvalCase[],
  duplicate?: number,
) {
  if (
    !attempt.ok ||
    !attempt.traceMatch ||
    attempt.taskId !== "combined" ||
    attempt.promptVersion !== "v2"
  )
    throw new Error("Unverified combined capture");
  const ordered = attempt.caseIds.map((id) =>
    cases.find((c) => c.id === id && c.split === "dev"),
  );
  if (!ordered.length || ordered.length > 4 || ordered.some((c) => !c))
    throw new Error("Expected one complete dev batch");
  const items = ordered as EvalCase[];
  const raw = (attempt.rawData as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(raw)) throw new Error("Missing entries");
  const entries = raw.map((entry) => {
    const parsed = parseCombinedEntry(entry);
    if (!parsed.success)
      throw new Error("Expected schema-valid capture for replay");
    return parsed.data;
  });
  const allowedFreshCandidates = new Set(items.map((_, i) => i + 1));
  const index = (freshEntries: unknown[]) =>
    indexCombinedBatch({
      freshEntries,
      cachedEntries: [],
      allowedFreshCandidates,
    });
  const originals = index(entries).pairs;
  if (entries.length !== items.length || originals.size !== items.length)
    throw new Error("Expected one entry per candidate");
  if (duplicate !== undefined && !allowedFreshCandidates.has(duplicate))
    throw new Error("Invalid fault target");
  const batch =
    duplicate === undefined
      ? entries
      : [...entries, entries.find((e) => e.candidate === duplicate)!];
  const validated = index(batch);
  const text = items.map((c) => c.text).join(" ");
  const dispatches: string[] = [];
  const { cards } = await generateDeck(
    {
      requestId: crypto.randomUUID(),
      title: "H03 replay",
      level: "B2",
      maxCards: items.length,
      source: { kind: "text", text },
      voice: "af_heart",
      speed: 1,
    },
    async () => {},
    new AbortController().signal,
    {
      searches: [],
      skipAudio: true,
      plan: {
        text,
        sourceUrl: null,
        candidates: items.map((c, i) => ({
          sentenceId: "s" + (i + 1),
          form: c.targetForm,
          lemma: c.lemma,
          startOffset: c.startOffset,
          endOffset: c.endOffset,
        })),
      },
      languageModel: {
        id: "offline-capture",
        capabilities: ["structuredOutput"],
        billingMode: "local",
        requiresApiKey: false,
        combinedLearning: true,
        async generate(input) {
          const task = input.prompt?.taskId;
          dispatches.push(task ?? "unknown");
          if (task === "combined") return { entries: batch };
          const original =
            duplicate === undefined ? undefined : originals.get(duplicate);
          if (original && task === "meanings")
            return { entries: [{ ...original.meaning, candidate: 1 }] };
          if (original && task === "translations")
            return { entries: [original.translation] };
          throw new Error("No recorded response for " + task);
        },
      },
    },
  );
  const published = items.map((c, i) => {
    const card = cards.find(
      (card) => card.evidence.sentenceId === "s" + (i + 1),
    );
    const entry = entries.find((e) => e.candidate === i + 1)!;
    return {
      caseId: c.id,
      cited:
        card?.evidence.text === c.text &&
        card.evidence.targetOffset === c.startOffset,
      published: Boolean(card),
      sense: card
        ? scoreCase(c, {
            caseId: c.id,
            output: { ...entry, spanishMeaning: card.translation },
          }).linguistic.senseMatch
        : null,
      ipa: card?.phonetics?.ipa ?? null,
    };
  });
  return {
    direct: batch.length,
    structured: batch.filter((e) => parseCombinedEntry(e).success).length,
    validated: validated.pairs.size,
    dispatches,
    published,
  };
}

export async function replayOccurrenceAblation(
  attempts: readonly CapturedAttempt[],
  cases: readonly EvalCase[],
) {
  const results = [];
  for (const attempt of firstPass(attempts)) {
    results.push({
      provider: attempt.provider,
      model: attempt.effectiveModel,
      batch: attempt.batch,
      original: await replayDeck(attempt, cases),
      injectedDuplicate: await replayDeck(
        attempt,
        cases,
        Math.min(2, attempt.caseIds.length),
      ),
    });
  }
  return { mining: checkMiningContracts(), results };
}
