import { z } from "zod";
import { AgentFailure } from "../domain/agent-runtime.ts";
import {
  DEFAULT_MEDIA_MAX_ATTEMPTS,
  hasPreparedReadingPlan,
  isCardMediaRecoverable,
  studyCardSchema,
  type DeckInput,
  type DeckMetrics,
  type DeckProgress,
  type Stage,
  type StudyCard,
  type VisualMetrics,
} from "../domain/decks.ts";
import { candidateKey } from "../domain/document.ts";
import type { Accent } from "../domain/phonetics.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import { vocabularySentences } from "../domain/stages.ts";
import { speechLocale } from "../providers/kokoro.ts";
import { assembleValidatedBatchCards } from "./generation/card-assembly.ts";
import {
  filterRemainingCandidates,
  partitionCandidateBatches,
  prepareGenerationCandidates,
  resolveSourceAndPassage,
} from "./generation/candidate-preparation.ts";
import type { GenerateHooks } from "./generation/contracts.ts";
import { enrichAndTranslateBatch } from "./generation/linguistic-batch.ts";
import { completeAudio } from "./generation/media-audio.ts";
import { completeImages } from "./generation/media-images.ts";
import { createGenerationMetricsTracker } from "./generation/metrics.ts";
import { loadPromptsV2 } from "./generation/model-requests.ts";
import { minePassage } from "./generation/vocabulary-mining.ts";

export type { GenerateHooks } from "./generation/contracts.ts";
export {
  COMMON_SYSTEM_PROMPT,
  loadPromptsV2,
  parseCombinedEntry,
  requestCombinedEntries,
  runStructured,
} from "./generation/model-requests.ts";
export { minePassage, mineVocabulary } from "./generation/vocabulary-mining.ts";

function resolveGenerationProvider(
  hooks?: GenerateHooks,
): LanguageModelProvider {
  const provider: LanguageModelProvider | undefined =
    hooks?.languageModel ??
    (hasPreparedReadingPlan(hooks?.plan)
      ? ({
          id: "reader-cache",
          capabilities: [],
          requiresApiKey: false,
          billingMode: "local" as const,
          combinedLearning: true,
          async generate() {
            throw new AgentFailure("session");
          },
        } satisfies LanguageModelProvider)
      : undefined);
  if (!provider) throw new AgentFailure("session");
  return provider;
}

async function resolveCandidatesAndPlan(params: {
  input: DeckInput;
  provider: LanguageModelProvider;
  sentences: ReturnType<typeof vocabularySentences>;
  passageText: string;
  sourceUrl: string | null;
  hooks?: GenerateHooks;
  signal: AbortSignal;
  metrics: DeckMetrics;
  warnings: string[];
}) {
  const {
    input,
    provider,
    sentences,
    passageText,
    sourceUrl,
    hooks,
    signal,
    metrics,
    warnings,
  } = params;
  const miningStart = performance.now();
  const prepared = hooks?.analysis;
  const sourceCredits = prepared
    ? {
        author: prepared.author,
        translator: prepared.translator,
        attributions: prepared.attributions ?? [],
      }
    : hooks?.plan?.sourceCredits;
  const selected =
    hooks?.plan?.candidates ??
    (prepared
      ? input.selectedCandidates
        ? input.selectedCandidates.flatMap((key) => {
            const candidate = prepared.candidates.find(
              (item) => candidateKey(item) === key,
            );
            return candidate ? [candidate] : [];
          })
        : prepared.candidates
      : await minePassage(
          provider,
          sentences,
          input.level,
          input.maxCards,
          signal,
          false,
          undefined,
          (message) => warnings.push(message),
        ));
  if (!prepared && !hooks?.plan) {
    metrics.miningMs =
      (metrics.miningMs ?? 0) + Math.round(performance.now() - miningStart);
  }
  if (!hooks?.plan && selected.length) {
    await hooks?.savePlan?.({
      text: passageText,
      sourceUrl,
      candidates: selected,
      sourceCredits,
      providerId: provider.id,
    });
  }
  return { selected, sourceCredits };
}

function createMediaPipeline(params: {
  input: DeckInput;
  accent: Accent;
  sourceUrl: string | null;
  cards: StudyCard[];
  hooks?: GenerateHooks;
  signal: AbortSignal;
  metrics: DeckMetrics;
  visualMetrics: VisualMetrics;
  mediaWork: NonNullable<DeckProgress["mediaWork"]>;
  elapsed: () => number;
  currentProgress: () => DeckProgress;
  report: (
    stage: Stage,
    progress?: DeckProgress,
    cards?: StudyCard[],
    sourceUrl?: string | null,
  ) => Promise<void>;
  enqueueUpdate: (run: () => Promise<void>) => Promise<void>;
}) {
  const {
    input,
    accent,
    sourceUrl,
    cards,
    hooks,
    signal,
    metrics,
    visualMetrics,
    mediaWork,
    elapsed,
    currentProgress,
    report,
    enqueueUpdate,
  } = params;

  async function completeMedia(
    pending: StudyCard[],
    medium?: "image" | "audio",
  ) {
    function markResource(card: StudyCard, resource: "image" | "audio") {
      delete mediaWork[resource];
      card.mediaCheckpoint = {
        image: false,
        audio: false,
        ...card.mediaCheckpoint,
      };
      signal.throwIfAborted();
      const stage = resource === "image" ? "images" : "audio";
      const progress = currentProgress();
      const saveMedia = hooks?.saveMedia;
      if (!saveMedia) return report(stage, progress, cards, sourceUrl);
      const snapshot = structuredClone(card);
      return enqueueUpdate(() => saveMedia(stage, progress, snapshot));
    }

    const media = {
      pending,
      hooks,
      signal,
      metrics,
      mediaWork,
      elapsed,
      markResource,
      now: hooks?.now ?? Date.now(),
      mediaMaxAttempts: hooks?.mediaMaxAttempts ?? DEFAULT_MEDIA_MAX_ATTEMPTS,
    };
    if (medium !== "audio") {
      await completeImages({
        ...media,
        visualMetrics,
        reportImages: () => report("images", currentProgress()),
      });
    }
    if (medium !== "image") {
      await completeAudio({
        ...media,
        input,
        accent,
        reportAudio: () => report("audio", currentProgress()),
      });
    }
  }

  let imageTail = Promise.resolve();
  let audioTail = Promise.resolve();

  function queueMedia(batch: StudyCard[]) {
    const serial = process.env.VOKAI_MEDIA_PARALLEL === "0";
    imageTail = imageTail.then(() =>
      completeMedia(batch, serial ? undefined : "image"),
    );
    if (!serial) {
      audioTail = audioTail.then(() => completeMedia(batch, "audio"));
    }
    void imageTail.catch(() => {});
    void audioTail.catch(() => {});
  }

  return {
    queueMedia,
    awaitAll: () => Promise.all([imageTail, audioTail]),
    settleAll: () => Promise.allSettled([imageTail, audioTail]),
  };
}

export async function generateDeck(
  input: DeckInput,
  persist: (
    stage: Stage,
    progress?: DeckProgress,
    cards?: StudyCard[],
    sourceUrl?: string | null,
  ) => Promise<void>,
  signal: AbortSignal,
  hooks?: GenerateHooks,
) {
  let updates = Promise.resolve();
  const enqueueUpdate = (run: () => Promise<void>) => {
    updates = updates.then(run);
    return updates;
  };
  const report = (
    stage: Stage,
    progress?: DeckProgress,
    cards?: StudyCard[],
    sourceUrl?: string | null,
  ) => {
    const snapshot = cards && structuredClone(cards);
    return enqueueUpdate(() => persist(stage, progress, snapshot, sourceUrl));
  };

  const overallStarted = performance.now() - (hooks?.sourceAnalysisMs ?? 0);
  const warnings: string[] = [];
  const existingCards = [...(hooks?.existingCards ?? [])];
  const cards: StudyCard[] = [...existingCards];
  const destination = hooks?.destinationCards ?? [];
  let knownSenses = 0;
  let skippedKnown = 0;

  const provider = resolveGenerationProvider(hooks);
  const {
    metrics,
    visualMetrics,
    failedCandidates,
    mediaWork,
    elapsed,
    makeProgress,
    recordBatchPublished,
  } = createGenerationMetricsTracker({
    provider,
    existingCards,
    cards,
    warnings,
    hooks,
    overallStarted,
  });

  if (hooks?.sourceAnalysisMs === undefined) {
    await report("extracting", makeProgress(0, input.maxCards));
  }
  const { source, passage, request, sentences } = await resolveSourceAndPassage(
    { input, hooks, signal, metrics },
  );

  await report(
    "mining",
    makeProgress(existingCards.length, input.maxCards),
    existingCards.length ? existingCards : undefined,
    source.sourceUrl,
  );
  const { selected, sourceCredits } = await resolveCandidatesAndPlan({
    input,
    provider,
    sentences,
    passageText: passage.text,
    sourceUrl: source.sourceUrl,
    hooks,
    signal,
    metrics,
    warnings,
  });

  const unique = prepareGenerationCandidates({
    selected,
    sentences,
    passage,
    hooks,
    maxCards: input.maxCards,
    warnings,
  });
  metrics.candidatesSelected = unique.length;
  metrics.meaningsValidated = existingCards.length;
  metrics.translationsValidated = existingCards.length;
  metrics.phoneticsResolved = existingCards.length;

  if (!unique.length) {
    throw new Error(
      "No encontramos vocabulario con una cita válida. Prueba otro fragmento.",
    );
  }

  const remaining = filterRemainingCandidates({
    unique,
    existingCards,
    retryCandidates: hooks?.retryCandidates,
    maxCards: input.maxCards,
  });
  const batches = partitionCandidateBatches(
    remaining,
    existingCards.length,
    provider.combinedLearning,
  );

  let enrichmentPromptsPromise: Promise<string[]> | undefined;
  let translationPromptPromise: Promise<string[]> | undefined;
  const getEnrichmentPrompts = () =>
    (enrichmentPromptsPromise ??= loadPromptsV2([
      "context",
      "examples",
      "visual",
      "validation",
    ]));
  const getTranslationPrompt = () =>
    (translationPromptPromise ??= loadPromptsV2(["translation"]));
  const accent = speechLocale(input.voice);

  let processedCount = existingCards.length;
  const totalCandidates = existingCards.length + remaining.length;

  const mediaPipeline = createMediaPipeline({
    input,
    accent,
    sourceUrl: source.sourceUrl,
    cards,
    hooks,
    signal,
    metrics,
    visualMetrics,
    mediaWork,
    elapsed,
    currentProgress: () => makeProgress(processedCount, totalCandidates),
    report,
    enqueueUpdate,
  });

  const unfinished = existingCards.filter(
    (card) =>
      isCardMediaRecoverable(card, "image") ||
      isCardMediaRecoverable(card, "audio"),
  );
  if (unfinished.length) mediaPipeline.queueMedia(unfinished);

  try {
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      await report("enriching", makeProgress(processedCount, totalCandidates));

      const batchStarted = performance.now();
      const outcome = await enrichAndTranslateBatch({
        batch,
        provider,
        level: input.level,
        signal,
        metrics,
        warnings,
        getEnrichmentPrompts,
        getTranslationPrompt,
      });

      if (outcome.status === "split") {
        const middle = Math.ceil(batch.length / 2);
        batches.splice(
          batchIndex,
          1,
          batch.slice(0, middle),
          batch.slice(middle),
        );
        batchIndex--;
        continue;
      }

      if (outcome.status === "failed") {
        for (const candidate of batch) {
          failedCandidates.add(candidateKey(candidate));
        }
        processedCount += batch.length;
        continue;
      }

      if (outcome.acceptedCandidates.size) {
        await report(
          "phonetics",
          makeProgress(processedCount, totalCandidates),
        );
      }

      const assembled = await assembleValidatedBatchCards({
        batch,
        acceptedCandidates: outcome.acceptedCandidates,
        localizedByCandidate: outcome.localizedByCandidate,
        cards,
        destination,
        request,
        passageText: passage.text,
        sourceUrl: source.sourceUrl,
        sourceCredits,
        input,
        accent,
        hooks,
        metrics,
        warnings,
      });

      skippedKnown += assembled.skippedKnown;
      knownSenses += assembled.knownSenses;
      metrics.cardPreparationMs =
        (metrics.cardPreparationMs ?? 0) +
        Math.round(performance.now() - batchStarted);

      if (assembled.batchCards.length) {
        cards.push(...assembled.batchCards);
        recordBatchPublished(assembled.batchCards, cards.length);
      }

      processedCount += batch.length;
      for (const candidate of batch) {
        const key = candidateKey(candidate);
        if (assembled.resolvedCandidates.has(key)) failedCandidates.delete(key);
        else failedCandidates.add(key);
      }

      const publicationStarted = performance.now();
      await report(
        "saving",
        makeProgress(processedCount, totalCandidates),
        cards,
        source.sourceUrl,
      );
      metrics.publicationMs =
        (metrics.publicationMs ?? 0) +
        Math.round(performance.now() - publicationStarted);
      if (assembled.batchCards.length) {
        mediaPipeline.queueMedia(assembled.batchCards);
      }
    }

    if (
      metrics.linguisticCompletedMs === undefined ||
      cards.length > existingCards.length
    ) {
      metrics.linguisticCompletedMs = elapsed();
    }
    await report(
      "saving",
      makeProgress(processedCount, totalCandidates),
      cards,
      source.sourceUrl,
    );
    await mediaPipeline.awaitAll();
  } finally {
    await mediaPipeline.settleAll();
  }

  if (!cards.length) {
    if (skippedKnown) {
      throw new Error(
        "Los significados validados ya están marcados como conocidos o guardados en el mazo de destino.",
      );
    }
    if (knownSenses) {
      throw new Error(
        "Los significados validados ya están en el mazo de destino.",
      );
    }
    throw new Error(
      "El modelo no produjo tarjetas que cumplieran la validación.",
    );
  }

  if (skippedKnown) {
    warnings.push(
      `Sentidos omitidos por estar marcados como conocidos: ${skippedKnown}.`,
    );
  }
  const finalProgress = makeProgress(processedCount, totalCandidates);
  await report("saving", finalProgress, cards, source.sourceUrl);
  return {
    cards: z.array(studyCardSchema).parse(cards),
    sourceUrl: source.sourceUrl,
    progress: { ...finalProgress, retryCandidates: undefined },
  };
}

export function safeGenerationMessage(error: unknown) {
  if (error instanceof AgentFailure) return error.message;
  if (
    error instanceof Error &&
    /^(Ese sitio|No pudimos|El artículo|No encontramos|El texto|El modelo|El proveedor|El análisis confirmado|Los significados validados|Se alcanzó|La clave|OpenRouter|Gemini)/.test(
      error.message,
    )
  ) {
    return error.message;
  }
  return "No se pudo terminar el deck. Comprueba los servicios e inténtalo de nuevo.";
}
