import { requestSchema } from "../../domain/contracts.ts";
import type {
  DeckInput,
  DeckMetrics,
  GenerationPlan,
  StudyCard,
} from "../../domain/decks.ts";
import {
  candidateKey,
  isLegacyCandidateKey,
  isUsable,
} from "../../domain/document.ts";
import { normalizePassage, vocabularySentences } from "../../domain/stages.ts";
import {
  citeStudyExcerpt,
  resolveCandidateOccurrence,
} from "../../domain/study-evidence.ts";
import { extractSource } from "../source.ts";
import type { GenerateHooks } from "./contracts.ts";

type PlanCandidate = GenerationPlan["candidates"][number];
type ReadingEntry = NonNullable<
  NonNullable<GenerationPlan["reading"]>["entries"]
>[string];
type Sentence = ReturnType<typeof vocabularySentences>[number];
type StudyExcerpt = ReturnType<typeof citeStudyExcerpt>;

export type PreparedCandidate = PlanCandidate & {
  startOffset: number;
  endOffset: number;
  documentStart: number;
  documentEnd: number;
  readingEntry: ReadingEntry | undefined;
  sentence: Sentence;
  excerpt: StudyExcerpt;
};

export async function resolveSourceAndPassage(params: {
  input: DeckInput;
  hooks?: GenerateHooks;
  signal: AbortSignal;
  metrics: DeckMetrics;
}) {
  const { input, hooks, signal, metrics } = params;
  const extractStart = performance.now();
  if (
    input.analysisId &&
    (!hooks?.analysis || !isUsable(hooks.analysis.state))
  ) {
    throw new Error("El análisis confirmado ya no está disponible.");
  }
  const source =
    hooks?.plan ??
    (hooks?.analysis
      ? {
          text: hooks.analysis.text,
          sourceUrl: hooks.analysis.sourceUrl ?? null,
          title: hooks.analysis.title ?? null,
        }
      : await extractSource(input.source, signal));
  const segmentationStarted = performance.now();
  const passage = normalizePassage(source.text);
  const request = requestSchema.parse({
    ...input,
    version: 1,
    target: "en",
    native: "es",
  });
  const sentences = vocabularySentences(passage);
  metrics.segmentationMs =
    (metrics.segmentationMs ?? 0) +
    Math.round(performance.now() - segmentationStarted);
  if (!sentences.length) {
    throw new Error(
      "El texto necesita al menos una oración de hasta 600 caracteres.",
    );
  }
  metrics.extractMs =
    (metrics.extractMs ?? 0) + Math.round(performance.now() - extractStart);
  return { source, passage, request, sentences };
}

export function prepareGenerationCandidates(params: {
  selected: PlanCandidate[];
  sentences: Sentence[];
  passage: ReturnType<typeof normalizePassage>;
  hooks?: GenerateHooks;
  maxCards: number;
  warnings: string[];
}): PreparedCandidate[] {
  const { selected, sentences, passage, hooks, maxCards, warnings } = params;

  return selected
    .flatMap((item): PreparedCandidate[] => {
      const sentence = sentences.find((value) => value.id === item.sentenceId);
      if (!sentence) return [];
      const readingEntry = hooks?.plan?.reading?.entries[candidateKey(item)];
      const normalizedLemma = item.lemma.toLowerCase().trim();
      const candidateForResolution =
        readingEntry?.sentenceOffset !== undefined
          ? {
              ...item,
              lemma: normalizedLemma,
              startOffset: readingEntry.sentenceOffset,
              endOffset: readingEntry.sentenceOffset + item.form.length,
            }
          : { ...item, lemma: normalizedLemma };
      const resolved = resolveCandidateOccurrence(
        sentence,
        candidateForResolution,
      );
      if (resolved.status === "ambiguous") {
        warnings.push(
          `Se omitió «${normalizedLemma}» por aparición ambigua sin posición explícita en ${sentence.id}.`,
        );
        return [];
      }
      if (resolved.status === "invalid_offset") {
        warnings.push(
          `Se omitió «${normalizedLemma}» por coordenadas inválidas (${resolved.reason}) en ${sentence.id}.`,
        );
        return [];
      }
      if (resolved.status !== "resolved") return [];
      const resolvedItem = {
        ...item,
        lemma: normalizedLemma,
        form: resolved.form,
        startOffset: item.startOffset ?? resolved.startOffset,
        endOffset: item.endOffset ?? resolved.endOffset,
        documentStart: resolved.documentStart,
        documentEnd: resolved.documentEnd,
      };
      return [
        {
          ...resolvedItem,
          readingEntry,
          sentence,
          excerpt: citeStudyExcerpt(
            sentence,
            resolved.form,
            passage.sentences.find(
              (original) => original.id === sentence.id.split("-")[0],
            ) ?? sentence,
            resolved.startOffset,
          ),
        },
      ];
    })
    .slice(0, maxCards);
}

export function filterRemainingCandidates(params: {
  unique: PreparedCandidate[];
  existingCards: StudyCard[];
  retryCandidates?: string[];
  maxCards: number;
}): PreparedCandidate[] {
  const { unique, existingCards, retryCandidates, maxCards } = params;

  return unique
    .filter(
      (item) =>
        !retryCandidates || retryCandidates.includes(candidateKey(item)),
    )
    .filter(
      (item) =>
        !existingCards.some((card) => {
          const itemKey = candidateKey(item);
          if (card.generationCandidateKey) {
            if (card.generationCandidateKey === itemKey) return true;
            // Compatibility with historical keys without `@start-end`:
            // match only when lemma and exact occurrence position agree,
            // never mutating the stored card or inventing offsets.
            if (
              isLegacyCandidateKey(card.generationCandidateKey) &&
              card.lemma.toLowerCase() === item.lemma.toLowerCase() &&
              card.evidence.targetOffset !== undefined &&
              item.startOffset !== undefined
            ) {
              const cardSentenceOffset =
                card.evidence.start +
                card.evidence.targetOffset -
                item.sentence.start;
              return cardSentenceOffset === item.startOffset;
            }
            return false;
          }
          if (card.lemma.toLowerCase() !== item.lemma.toLowerCase()) {
            return false;
          }
          const quote = card.evidence.originalQuote ?? card.evidence.text;
          const offset = card.evidence.start - item.sentence.start;
          return (
            offset >= 0 &&
            item.sentence.text.startsWith(quote, offset) &&
            quote.includes(item.form)
          );
        }),
    )
    .slice(
      0,
      retryCandidates?.length ?? Math.max(0, maxCards - existingCards.length),
    );
}

export function partitionCandidateBatches(
  remaining: PreparedCandidate[],
  existingCount: number,
  combinedLearning: boolean | undefined,
): PreparedCandidate[][] {
  const batches: PreparedCandidate[][] = [];
  if (!remaining.length) return batches;
  // A shorter first request prioritizes time to the first review.
  const batchSize = combinedLearning ? 8 : 3;
  const firstSize =
    existingCount === 0
      ? combinedLearning
        ? 4
        : Math.min(2, remaining.length)
      : batchSize;
  batches.push(remaining.slice(0, firstSize));
  for (let offset = firstSize; offset < remaining.length; offset += batchSize) {
    batches.push(remaining.slice(offset, offset + batchSize));
  }
  return batches;
}
