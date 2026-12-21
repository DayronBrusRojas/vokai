import type {
  DeckMetrics,
  DeckProgress,
  StudyCard,
  VisualMetrics,
} from "../../domain/decks.ts";
import type { LanguageModelProvider } from "../../domain/providers.ts";
import type { GenerateHooks } from "./contracts.ts";

export interface GenerationMetricsTracker {
  metrics: DeckMetrics;
  visualMetrics: VisualMetrics;
  failedCandidates: Set<string>;
  mediaWork: NonNullable<DeckProgress["mediaWork"]>;
  elapsed: () => number;
  makeProgress: (done: number, total: number) => DeckProgress;
  recordBatchPublished: (batchCards: StudyCard[], totalCards: number) => void;
}

export function createGenerationMetricsTracker(params: {
  provider: LanguageModelProvider;
  existingCards: StudyCard[];
  cards: StudyCard[];
  warnings: string[];
  hooks?: GenerateHooks;
  overallStarted: number;
}): GenerationMetricsTracker {
  const { provider, existingCards, cards, warnings, hooks, overallStarted } =
    params;

  const visualMetrics: VisualMetrics = {
    imagesRetrieved: 0,
    imagesGenerated: 0,
    imagesReused: 0,
    imagesPending: existingCards.filter(
      (c) => c.imageStatus === "pending" && c.mediaCheckpoint?.image !== false,
    ).length,
    imagesRejected: hooks?.previousMetrics?.visualMetrics?.imagesRejected ?? 0,
    visualCoverage: 0,
    searchMs: hooks?.previousMetrics?.visualMetrics?.searchMs ?? 0,
    generateMs: hooks?.previousMetrics?.visualMetrics?.generateMs ?? 0,
    cacheMs: hooks?.previousMetrics?.visualMetrics?.cacheMs ?? 0,
    cacheAvoidedGenerations:
      hooks?.previousMetrics?.visualMetrics?.cacheAvoidedGenerations ?? 0,
    additionalCostUsd: 0,
    queries: {
      requests: 0,
      candidates: 0,
      rejected: 0,
      providerErrors: 0,
      timeouts: 0,
      downloadErrors: 0,
      ...hooks?.previousMetrics?.visualMetrics?.queries,
    },
  };

  for (const prev of existingCards) {
    if (prev.imageStatus === "attached") {
      if (prev.imageResolution?.outcome === "generated") {
        visualMetrics.imagesGenerated += 1;
      } else if (prev.imageResolution?.outcome === "reused") {
        visualMetrics.imagesReused += 1;
      } else {
        visualMetrics.imagesRetrieved += 1;
      }
    }
  }

  const metrics: DeckMetrics = {
    extractMs: hooks?.previousMetrics?.extractMs ?? 0,
    sourceAnalysisMs:
      hooks?.sourceAnalysisMs ?? hooks?.previousMetrics?.sourceAnalysisMs,
    miningMs: hooks?.previousMetrics?.miningMs ?? 0,
    llmEnrichMs: hooks?.previousMetrics?.llmEnrichMs ?? 0,
    segmentationMs: hooks?.previousMetrics?.segmentationMs ?? 0,
    cardPreparationMs: hooks?.previousMetrics?.cardPreparationMs ?? 0,
    publicationMs: hooks?.previousMetrics?.publicationMs ?? 0,
    validationMs: hooks?.previousMetrics?.validationMs ?? 0,
    repairMs: hooks?.previousMetrics?.repairMs ?? 0,
    repairCalls: hooks?.previousMetrics?.repairCalls ?? 0,
    translationMs: hooks?.previousMetrics?.translationMs ?? 0,
    phoneticsMs: hooks?.previousMetrics?.phoneticsMs ?? 0,
    imageMs: hooks?.previousMetrics?.imageMs ?? 0,
    audioMs: hooks?.previousMetrics?.audioMs ?? 0,
    audioCached: hooks?.previousMetrics?.audioCached ?? 0,
    audioStages: {
      queueMs: 0,
      planMs: 0,
      cacheMs: 0,
      loadMs: 0,
      synthesisMs: 0,
      writeMs: 0,
      ...hooks?.previousMetrics?.audioStages,
    },
    preparedEntriesReused: hooks?.previousMetrics?.preparedEntriesReused ?? 0,
    timeToFirstCardMs: hooks?.previousMetrics?.timeToFirstCardMs,
    timeToFirstAudioMs: hooks?.previousMetrics?.timeToFirstAudioMs,
    timeToFirstImageMs: hooks?.previousMetrics?.timeToFirstImageMs,
    linguisticCompletedMs: hooks?.previousMetrics?.linguisticCompletedMs,
    milestonesMs: { ...hooks?.previousMetrics?.milestonesMs },
    cardsCompleted: existingCards.length,
    audiosGenerated: existingCards.reduce(
      (sum, card) => sum + (card.audio?.length ?? 0),
      0,
    ),
    imagesFound: existingCards.filter((c) => c.imageStatus === "attached")
      .length,
    visualMetrics,
    providerId: provider.id,
    warnings,
  };

  const failedCandidates = new Set(hooks?.previousMetrics?.failedCandidateKeys);
  const mediaWork: NonNullable<DeckProgress["mediaWork"]> = {};

  function elapsed() {
    return (
      (hooks?.previousMetrics?.totalMs ?? 0) +
      Math.round(performance.now() - overallStarted)
    );
  }

  function makeProgress(done: number, total: number): DeckProgress {
    const attached = metrics.imagesFound;
    const eligible =
      cards.filter((c) => c.imageStatus !== "omitted").length ||
      attached + visualMetrics.imagesPending;
    visualMetrics.visualCoverage =
      eligible > 0 && done > 0
        ? Math.min(100, Math.round((attached / eligible) * 100))
        : 0;
    return {
      done,
      total,
      cardsCompleted: metrics.cardsCompleted,
      audiosGenerated: metrics.audiosGenerated,
      imagesFound: metrics.imagesFound,
      warnings: [...warnings],
      retryCandidates: hooks?.retryCandidates,
      mediaWork: { ...mediaWork },
      metrics: {
        ...metrics,
        model: provider.modelName?.(),
        recoverableCards: failedCandidates.size,
        failedCandidateKeys: [...failedCandidates],
        totalMs: elapsed(),
        milestonesMs: { ...metrics.milestonesMs },
        visualMetrics: {
          ...visualMetrics,
          queries: { ...visualMetrics.queries! },
        },
        audioStages: metrics.audioStages && { ...metrics.audioStages },
      },
    };
  }

  function recordBatchPublished(batchCards: StudyCard[], totalCards: number) {
    const preparedAudio = batchCards.reduce(
      (count, card) => count + (card.audio?.length ?? 0),
      0,
    );
    if (preparedAudio) {
      metrics.audioCached = (metrics.audioCached ?? 0) + preparedAudio;
      metrics.audiosGenerated += preparedAudio;
      metrics.timeToFirstAudioMs ??= elapsed();
    }
    metrics.cardsCompleted = totalCards;
    metrics.timeToFirstCardMs ??= elapsed();
    for (const count of [10, 30, 50, 70, 100]) {
      if (totalCards >= count) {
        (metrics.milestonesMs ??= {})[count] ??= elapsed();
      }
    }
  }

  return {
    metrics,
    visualMetrics,
    failedCandidates,
    mediaWork,
    elapsed,
    makeProgress,
    recordBatchPublished,
  };
}
