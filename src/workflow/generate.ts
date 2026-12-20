import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requestSchema, validateDeckResult } from "../domain/contracts.ts";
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
import { AgentFailure } from "../domain/agent-runtime.ts";
import {
  lookupCmuVariants,
  arpabetToPhonetics,
  resolveWordPhonetics,
} from "../domain/phonetics.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import { normalizePassage, vocabularySentences } from "../domain/stages.ts";
import {
  cardMatchesReadingSense,
  contextualSenseKey,
  readerSense,
} from "../domain/reading.ts";
import {
  citeStudyExcerpt,
  occurrenceHint,
  resolveCandidateOccurrence,
} from "../domain/study-evidence.ts";
import { classifyVisualStrategy } from "../domain/visuals.ts";
import {
  estimateIpaWithPhonemizer,
  speechLocale,
} from "../providers/kokoro.ts";
import { readMedia } from "../storage/media.ts";
import { extractSource } from "./source.ts";
import {
  candidateKey,
  isLegacyCandidateKey,
  isUsable,
} from "../domain/document.ts";
import type { GenerateHooks } from "./generation/contracts.ts";
import { completeAudio } from "./generation/media-audio.ts";
import { completeImages } from "./generation/media-images.ts";
import { resolvePromptSpec } from "../../prompts/registry.mjs";
import {
  indexCombinedBatch,
  indexUniqueByCandidate,
  type CombinedPair,
  type MeaningEntry,
  type TranslationEntry,
} from "./generation/entry-association.ts";
import {
  COMMON_SYSTEM_PROMPT,
  loadPromptsV2,
  meaningsSchema,
  requestCombinedEntries,
  runStructured,
  translationsSchema,
} from "./generation/model-requests.ts";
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

const noLabel = { origin: "unknown" } as const;
const estimateLabel = (value: string) =>
  value === "unknown"
    ? noLabel
    : { origin: "estimate" as const, value, method: "vokai-model-v2" };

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
  function report(
    stage: Stage,
    progress?: DeckProgress,
    cards?: StudyCard[],
    sourceUrl?: string | null,
  ) {
    const snapshot = cards && structuredClone(cards);
    updates = updates.then(() => persist(stage, progress, snapshot, sourceUrl));
    return updates;
  }
  const overallStarted = performance.now() - (hooks?.sourceAnalysisMs ?? 0);
  const warnings: string[] = [];
  const existingCards = [...(hooks?.existingCards ?? [])];
  const cards: StudyCard[] = [...existingCards];
  const destination = hooks?.destinationCards ?? [];
  let knownSenses = 0;
  let skippedKnown = 0;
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
  const combinedLearning = provider.combinedLearning;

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
  const makeProgress = (done: number, total: number): DeckProgress => {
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
  };
  function elapsed() {
    return (
      (hooks?.previousMetrics?.totalMs ?? 0) +
      Math.round(performance.now() - overallStarted)
    );
  }

  if (hooks?.sourceAnalysisMs === undefined)
    await report("extracting", makeProgress(0, input.maxCards));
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

  await report(
    "mining",
    makeProgress(existingCards.length, input.maxCards),
    existingCards.length ? existingCards : undefined,
    source.sourceUrl,
  );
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
  if (!prepared && !hooks?.plan)
    metrics.miningMs =
      (metrics.miningMs ?? 0) + Math.round(performance.now() - miningStart);
  if (!hooks?.plan && selected.length)
    await hooks?.savePlan?.({
      text: passage.text,
      sourceUrl: source.sourceUrl,
      candidates: selected,
      sourceCredits,
      providerId: provider.id,
    });

  const unique = selected
    .flatMap((item) => {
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
    .slice(0, input.maxCards);

  metrics.candidatesSelected = unique.length;
  metrics.meaningsValidated = existingCards.length;
  metrics.translationsValidated = existingCards.length;
  metrics.phoneticsResolved = existingCards.length;

  if (!unique.length) {
    throw new Error(
      "No encontramos vocabulario con una cita válida. Prueba otro fragmento.",
    );
  }

  // Skip candidates already published in an interrupted run (resume without duplicates)
  const remaining = unique
    .filter(
      (item) =>
        !hooks?.retryCandidates ||
        hooks.retryCandidates.includes(candidateKey(item)),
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
      hooks?.retryCandidates?.length ??
        Math.max(0, input.maxCards - existingCards.length),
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

  // A shorter first request prioritizes time to the first review.
  const batches: (typeof remaining)[] = [];
  if (remaining.length) {
    const batchSize = provider.combinedLearning ? 8 : 3;
    const firstSize =
      existingCards.length === 0
        ? provider.combinedLearning
          ? 4
          : Math.min(2, remaining.length)
        : batchSize;
    batches.push(remaining.slice(0, firstSize));
    for (
      let offset = firstSize;
      offset < remaining.length;
      offset += batchSize
    ) {
      batches.push(remaining.slice(offset, offset + batchSize));
    }
  }

  let processedCount = existingCards.length;
  const totalCandidates = existingCards.length + remaining.length;

  async function completeMedia(
    pending: StudyCard[],
    medium?: "image" | "audio",
  ) {
    function markResource(card: StudyCard, medium: "image" | "audio") {
      delete mediaWork[medium];
      card.mediaCheckpoint = {
        image: false,
        audio: false,
        ...card.mediaCheckpoint,
      };
      signal.throwIfAborted();
      const stage = medium === "image" ? "images" : "audio";
      const progress = makeProgress(processedCount, totalCandidates);
      const saveMedia = hooks?.saveMedia;
      if (!saveMedia) return report(stage, progress, cards, source.sourceUrl);
      const snapshot = structuredClone(card);
      updates = updates.then(() => saveMedia(stage, progress, snapshot));
      return updates;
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
        reportImages: () =>
          report("images", makeProgress(processedCount, totalCandidates)),
      });
    }
    if (medium !== "image") {
      await completeAudio({
        ...media,
        input,
        accent,
        reportAudio: () =>
          report("audio", makeProgress(processedCount, totalCandidates)),
      });
    }
  }

  const unfinished = existingCards.filter(
    (card) =>
      isCardMediaRecoverable(card, "image") ||
      isCardMediaRecoverable(card, "audio"),
  );
  let imageTail = Promise.resolve();
  let audioTail = Promise.resolve();
  function queueMedia(batch: StudyCard[]) {
    const serial = process.env.VOKAI_MEDIA_PARALLEL === "0";
    imageTail = imageTail.then(() =>
      completeMedia(batch, serial ? undefined : "image"),
    );
    if (!serial)
      audioTail = audioTail.then(() => completeMedia(batch, "audio"));
    void imageTail.catch(() => {});
    void audioTail.catch(() => {});
  }
  if (unfinished.length) queueMedia(unfinished);

  try {
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      await report("enriching", makeProgress(processedCount, totalCandidates));

      const enrichStart = performance.now();
      const batchInputs = batch.map((item, index) => {
        const cmu = lookupCmuVariants(item.form);
        const phoneticOptions =
          cmu.length > 1
            ? cmu.map((entry, idx) => {
                const rendered = arpabetToPhonetics(
                  entry.arpabet,
                  entry.entryKey,
                );
                return { variant: idx + 1, ipa: rendered.ipa };
              })
            : undefined;
        return {
          candidate: index + 1,
          lemma: item.lemma,
          form: item.form,
          sentence: item.excerpt.text,
          ...occurrenceHint(
            item.excerpt.text,
            item.form,
            item.excerpt.targetOffset,
          ),
          ...(item.readingEntry
            ? {
                resolvedMeaning: item.readingEntry.resolution.meaning,
                resolvedGloss: item.readingEntry.resolution.gloss,
                resolvedTranslation: item.readingEntry.resolution.translation,
              }
            : {}),
          ...(item.excerpt.context ? { context: item.sentence.text } : {}),
          ...(phoneticOptions ? { phoneticOptions } : {}),
        };
      });

      const enrich = async (candidates: typeof batchInputs) =>
        runStructured(
          provider,
          meaningsSchema,
          [
            COMMON_SYSTEM_PROMPT,
            ...(await getEnrichmentPrompts()),
            "Work ONLY in English in this pass. Return one entry per numbered candidate. Choose visualStrategy ('search' for concrete recognizable nouns/objects/places/animals, 'generate' for verbs/actions/emotions/abstract concepts/phrasal verbs/idioms, 'none' for purely grammatical items). Describe the exact contextual meaning in visualDescription & generationPrompt (no text/watermarks inside illustrations), list requiredVisualElements and avoidTerms/forbiddenAssociations excluding unrelated props from the source sentence.",
          ].join("\n"),
          { level: input.level, candidates },
          signal,
          undefined,
          resolvePromptSpec("meanings"),
        );
      let result: z.infer<typeof meaningsSchema>;
      const combinedPairs = new Map<number, CombinedPair>();
      const batchNumbers = new Set(batchInputs.map((item) => item.candidate));
      try {
        if (provider.combinedLearning) {
          const cachedEntries = batch.flatMap((item, index) => {
            const entry = item.readingEntry?.preparedEntry;
            return entry ? [{ candidate: index + 1, entry }] : [];
          });
          const preparedNumbers = new Set(
            cachedEntries.map((entry) => entry.candidate),
          );
          const missing = batchInputs.filter(
            (item) => !preparedNumbers.has(item.candidate),
          );
          const missingNumbers = new Set(missing.map((item) => item.candidate));
          metrics.preparedEntriesReused =
            (metrics.preparedEntriesReused ?? 0) + cachedEntries.length;
          const fresh = missing.length
            ? await requestCombinedEntries(
                provider,
                missing,
                input.level,
                signal,
              ).catch((error) => {
                if (error instanceof AgentFailure && error.kind === "invalid")
                  return { entries: [] };
                throw error;
              })
            : { entries: [] };
          const indexed = indexCombinedBatch({
            cachedEntries,
            freshEntries: fresh.entries,
            allowedFreshCandidates: missingNumbers,
          });
          if (indexed.duplicateIds.length) {
            warnings.push(
              `Respuestas duplicadas descartadas para candidatos: ${indexed.duplicateIds.join(", ")}.`,
            );
          }
          if (indexed.unknownIds.length) {
            warnings.push(
              `Identificadores desconocidos ignorados en el lote: ${indexed.unknownIds.join(", ")}.`,
            );
          }
          for (const [candidate, pair] of indexed.pairs) {
            combinedPairs.set(candidate, pair);
          }
          result = {
            entries: [...combinedPairs.values()].map((pair) => pair.meaning),
          };
        } else {
          const rawResult = await enrich(batchInputs);
          const indexed = indexUniqueByCandidate(
            rawResult.entries,
            batchNumbers,
          );
          if (indexed.duplicateIds.length) {
            warnings.push(
              `Respuestas duplicadas descartadas para candidatos: ${indexed.duplicateIds.join(", ")}.`,
            );
          }
          if (indexed.unknownIds.length) {
            warnings.push(
              `Identificadores desconocidos ignorados en el lote: ${indexed.unknownIds.join(", ")}.`,
            );
          }
          result = { entries: [...indexed.unique.values()] };
        }
      } catch (error) {
        if (
          !(error instanceof AgentFailure) ||
          !["timeout", "invalid"].includes(error.kind)
        )
          throw error;
        if (batch.length > 1 && !provider.combinedLearning) {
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
        if (error.kind === "timeout") throw error;
        warnings.push(`Una tarjeta no se pudo validar después del reintento.`);
        processedCount++;
        for (const candidate of batch)
          failedCandidates.add(candidateKey(candidate));
        continue;
      }
      metrics.llmEnrichMs =
        (metrics.llmEnrichMs ?? 0) +
        Math.round(performance.now() - enrichStart);

      const acceptedCandidates = new Map<number, MeaningEntry>();
      function acceptEntry(entry: MeaningEntry) {
        const candidate = batch[entry.candidate - 1];
        if (!candidate || acceptedCandidates.has(entry.candidate)) return false;
        const roots =
          (candidate.lemma + " " + candidate.form)
            .toLowerCase()
            .match(/[a-z]{3,}/g) ?? [];
        const exampleWords = entry.example.toLowerCase().match(/[a-z]+/g) ?? [];
        const exampleValid =
          (!roots.length ||
            exampleWords.some((word) =>
              roots.some((root) => word.startsWith(root)),
            )) &&
          entry.example.trim().toLowerCase() !==
            candidate.sentence.text.trim().toLowerCase();
        if (exampleValid) {
          acceptedCandidates.set(entry.candidate, entry);
          return true;
        }
        if (!combinedLearning) {
          warnings.push(
            `Ejemplo omitido por validación para «${candidate.lemma}».`,
          );
        }
        return false;
      }
      for (const entry of result.entries) {
        if (!acceptEntry(entry) && provider.combinedLearning) {
          // Reject the whole atomic pair so its Spanish fields can never attach
          // to a different entry or repair attempt.
          combinedPairs.delete(entry.candidate);
        }
      }
      async function repairMissing<
        T extends { candidate: number },
        R extends { candidate: number },
      >(
        missing: T[],
        request: (items: T[]) => Promise<R[]>,
        accept: (entry: R) => boolean,
      ) {
        async function attempt(group: T[]) {
          const started = performance.now();
          metrics.repairCalls = (metrics.repairCalls ?? 0) + 1;
          try {
            const { unique } = indexUniqueByCandidate(
              await request(group),
              new Set(group.map((item) => item.candidate)),
            );
            return group.filter((item) => {
              const entry = unique.get(item.candidate);
              return !entry || !accept(entry);
            });
          } finally {
            metrics.repairMs =
              (metrics.repairMs ?? 0) + Math.round(performance.now() - started);
          }
        }
        // Both dedicated schemas accept at most four entries. Keep the legacy
        // singleton path as the last attempt for failed members of a group.
        for (let offset = 0; offset < missing.length; offset += 4) {
          const group = missing.slice(offset, offset + 4);
          const unresolved = await attempt(group);
          if (group.length > 1)
            for (const item of unresolved) await attempt([item]);
        }
      }
      if (provider.combinedLearning) {
        const missing = batchInputs.filter(
          (item) => !acceptedCandidates.has(item.candidate),
        );
        for (const item of missing) combinedPairs.delete(item.candidate);
        const started = performance.now();
        await repairMissing(
          missing,
          async (group) => {
            const single = group.length === 1;
            const response = await enrich(
              single ? [{ ...group[0], candidate: 1 }] : group,
            ).catch((error) => {
              if (error instanceof AgentFailure && error.kind === "invalid")
                return { entries: [] };
              throw error;
            });
            return single
              ? response.entries
                  .filter((entry) => entry.candidate === 1)
                  .map((entry) => ({ ...entry, candidate: group[0].candidate }))
              : response.entries;
          },
          acceptEntry,
        );
        metrics.llmEnrichMs =
          (metrics.llmEnrichMs ?? 0) + Math.round(performance.now() - started);
      }

      if (!acceptedCandidates.size) {
        for (const candidate of batch)
          failedCandidates.add(candidateKey(candidate));
        processedCount += batch.length;
        continue;
      }

      const transStart = performance.now();
      const translationInput = [...acceptedCandidates.entries()].map(
        ([number, entry]) => ({
          candidate: number,
          dictionaryWord: batch[number - 1].lemma,
          englishMeaning: entry.gloss,
          englishOriginal: batch[number - 1].excerpt.text,
          ...occurrenceHint(
            batch[number - 1].excerpt.text,
            batch[number - 1].form,
            batch[number - 1].excerpt.targetOffset,
          ),
          englishExample: entry.example,
        }),
      );
      const translate = async (items: typeof translationInput) => {
        const [translationPrompt] = await getTranslationPrompt();
        const result = await runStructured(
          provider,
          translationsSchema,
          [
            COMMON_SYSTEM_PROMPT,
            translationPrompt,
            "All three output fields MUST be in natural Spanish. spanishMeaning translates ONLY the target word/expression in this sense (1–5 words). spanishOriginal and spanishExample translate the full sentences. Preserve gender and number agreement.",
          ].join("\n"),
          items,
          signal,
          undefined,
          resolvePromptSpec("translations"),
        ).catch((error) => {
          if (!(error instanceof AgentFailure) || error.kind !== "invalid")
            throw error;
          return { entries: [] };
        });
        return result.entries;
      };
      const translatedByCandidate = new Map<number, TranslationEntry>();
      if (provider.combinedLearning) {
        for (const item of translationInput) {
          const pair = combinedPairs.get(item.candidate);
          if (pair) translatedByCandidate.set(item.candidate, pair.translation);
        }
      } else {
        const allowedTranslations = new Set(
          translationInput.map((item) => item.candidate),
        );
        const indexedTranslations = indexUniqueByCandidate(
          await translate(translationInput),
          allowedTranslations,
        );
        if (indexedTranslations.duplicateIds.length) {
          warnings.push(
            `Traducciones duplicadas descartadas para candidatos: ${indexedTranslations.duplicateIds.join(", ")}.`,
          );
        }
        for (const [candidate, entry] of indexedTranslations.unique) {
          translatedByCandidate.set(candidate, entry);
        }
      }
      const localizedByCandidate = new Map<number, TranslationEntry>();
      function acceptTranslation(entry: TranslationEntry) {
        const item = translationInput.find(
          (input) => input.candidate === entry.candidate,
        );
        if (!item) return false;
        const saved = batch[item.candidate - 1].readingEntry?.resolution;
        const same = (left: string, right: string) =>
          left.trim().toLowerCase() === right.trim().toLowerCase();
        if (
          same(entry.spanishExample, item.englishExample) ||
          (!saved &&
            (same(entry.spanishOriginal, item.englishOriginal) ||
              same(entry.spanishOriginal, entry.spanishMeaning) ||
              entry.spanishOriginal.trim().split(/\s+/).length < 3))
        )
          return false;
        localizedByCandidate.set(
          item.candidate,
          saved
            ? {
                ...entry,
                spanishMeaning: saved.meaning,
                spanishOriginal: saved.translation,
              }
            : entry,
        );
        return true;
      }
      for (const entry of translatedByCandidate.values())
        acceptTranslation(entry);
      await repairMissing(
        translationInput.filter(
          (item) => !localizedByCandidate.has(item.candidate),
        ),
        translate,
        acceptTranslation,
      );
      metrics.translationMs =
        (metrics.translationMs ?? 0) +
        Math.round(performance.now() - transStart);
      metrics.meaningsValidated += acceptedCandidates.size;
      metrics.translationsValidated += localizedByCandidate.size;

      const batchCards: StudyCard[] = [];
      if (acceptedCandidates.size)
        await report(
          "phonetics",
          makeProgress(processedCount, totalCandidates),
        );
      const resolvedCandidates = new Set<string>();
      for (const entry of acceptedCandidates.values()) {
        const candidate = batch[entry.candidate - 1];
        if (candidate.readingEntry) {
          entry.gloss = candidate.readingEntry.resolution.gloss;
          entry.partOfSpeech = candidate.readingEntry.resolution.partOfSpeech;
        }
        const localized = localizedByCandidate.get(entry.candidate);
        if (!localized) {
          warnings.push(
            `Traducción descartada por falta de fidelidad para «${candidate.lemma}».`,
          );
          continue;
        }
        if (
          !candidate.readingEntry &&
          (hooks?.knownReadingSenses?.has(
            contextualSenseKey({
              lemma: candidate.lemma,
              partOfSpeech: entry.partOfSpeech,
              gloss: entry.gloss,
            }),
          ) ||
            hooks?.knownReadingSenses?.has(
              readerSense({
                lemma: candidate.lemma,
                partOfSpeech: entry.partOfSpeech,
                meaning: localized.spanishMeaning,
              }),
            ))
        ) {
          skippedKnown++;
          resolvedCandidates.add(candidateKey(candidate));
          continue;
        }

        const classifiedVisual = classifyVisualStrategy({
          lemma: candidate.lemma,
          partOfSpeech: entry.partOfSpeech,
          gloss: entry.gloss,
          concept: entry.concept,
          llmStrategy: entry.visualStrategy,
          confidence: entry.confidence,
          suitability: entry.suitability,
        });
        const conceptSlug = (entry.concept || entry.gloss)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48);
        const senseId = [
          candidate.lemma.toLowerCase(),
          entry.partOfSpeech,
          conceptSlug || entry.gloss.toLowerCase(),
        ]
          .join(":")
          .slice(0, 120);
        const meaningKey = (translation: string) =>
          translation
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim();
        const sameSense = (card: StudyCard) =>
          candidate.readingEntry?.senseKey && hooks?.plan?.reading
            ? cardMatchesReadingSense(card, {
                resolution: candidate.readingEntry.resolution,
                senseKey: candidate.readingEntry.senseKey,
                readingId: hooks.plan.reading.id,
                chapter: candidate.readingEntry.chapter,
                paragraph: candidate.readingEntry.paragraph,
                offset: candidate.readingEntry.offset,
              })
            : card.senseId === senseId ||
              (card.lemma.toLowerCase() === candidate.lemma &&
                card.partOfSpeech === entry.partOfSpeech &&
                meaningKey(card.translation) ===
                  meaningKey(localized.spanishMeaning));
        if (
          destination.some(
            (card) =>
              sameSense(card) ||
              (!candidate.readingEntry?.senseKey &&
                card.lemma.toLowerCase() === candidate.lemma &&
                card.partOfSpeech === entry.partOfSpeech &&
                (card.evidence.originalQuote ?? card.evidence.text) ===
                  candidate.sentence.text),
          )
        ) {
          knownSenses++;
          resolvedCandidates.add(candidateKey(candidate));
          continue;
        }
        if (cards.some(sameSense) || batchCards.some(sameSense)) {
          resolvedCandidates.add(candidateKey(candidate));
          continue;
        }

        // Stage: Phonetic analysis
        const phonStart = performance.now();
        const needsPhonemizer =
          accent === "en-GB" || lookupCmuVariants(candidate.form).length === 0;
        const ukOrMissingIpa = needsPhonemizer
          ? await estimateIpaWithPhonemizer(candidate.form, accent).catch(
              () => undefined,
            )
          : undefined;
        const preferredIdx =
          lookupCmuVariants(candidate.form).length > 1
            ? entry.pronunciationVariant - 1
            : undefined;

        const phonetics = resolveWordPhonetics({
          word: candidate.form,
          lemma: candidate.lemma,
          partOfSpeech: entry.partOfSpeech,
          gloss: entry.gloss,
          evidenceText: candidate.excerpt.text,
          targetOffset: candidate.excerpt.targetOffset,
          targetEnd:
            candidate.excerpt.targetOffset !== undefined
              ? candidate.excerpt.targetOffset + candidate.form.length
              : undefined,
          accent,
          preferredVariantIndex: preferredIdx,
          ukEstimateIpa: ukOrMissingIpa,
        });
        metrics.phoneticsMs =
          (metrics.phoneticsMs ?? 0) +
          Math.round(performance.now() - phonStart);
        metrics.phoneticsResolved++;

        const ipaClassLabel =
          phonetics.origin === "source" && phonetics.provenance
            ? {
                origin: "source" as const,
                value: phonetics.ipa,
                reference:
                  phonetics.provenance.reference ||
                  "https://github.com/cmusphinx/cmudict",
                version: phonetics.provenance.version,
              }
            : phonetics.origin === "estimate"
              ? {
                  origin: "estimate" as const,
                  value: phonetics.ipa,
                  method: phonetics.provenance?.source || "phonetics-estimate",
                }
              : noLabel;

        const savedWordAudio = candidate.readingEntry?.preparedWordAudio;
        const preparedWord =
          savedWordAudio &&
          input.voice ===
            (candidate.readingEntry?.preparedWordVoice ?? "af_heart") &&
          input.speed === 1 &&
          lookupCmuVariants(candidate.form).length <= 1 &&
          (await readMedia(savedWordAudio).catch(() => undefined))?.type ===
            "audio/wav"
            ? [
                {
                  role: "word" as const,
                  assetKey: savedWordAudio,
                  provider: "kokoro" as const,
                  locale: accent,
                  voice: input.voice,
                  speed: input.speed,
                },
              ]
            : undefined;

        const parsedCard = studyCardSchema.safeParse({
          id: randomUUID(),
          senseId,
          lemma: candidate.lemma,
          originalForm: candidate.form,
          partOfSpeech: entry.partOfSpeech,
          verbForms: ["verb", "phrase"].includes(entry.partOfSpeech)
            ? entry.verbForms
            : undefined,
          gloss: entry.gloss,
          translation: localized.spanishMeaning,
          evidence: {
            sentenceId: candidate.sentence.id,
            ...candidate.excerpt,
            originalQuote: candidate.excerpt.text,
            translation: localized.spanishOriginal,
          },
          examples: [
            { text: entry.example, translation: localized.spanishExample },
          ],
          classification: {
            cefr: estimateLabel(entry.cefr),
            frequency: noLabel,
            register: estimateLabel(entry.register),
            ipa: ipaClassLabel,
            priority: estimateLabel("high"),
          },
          phonetics,
          tags: [entry.partOfSpeech],
          difficulty: entry.difficulty,
          imageStatus:
            classifiedVisual.strategy === "none"
              ? "omitted"
              : classifiedVisual.strategy === "generate"
                ? "pending"
                : "unavailable",
          audio: preparedWord,
          audioStatus: preparedWord ? "partial" : "unavailable",
          generationCandidateKey: candidateKey(candidate),
          ...(candidate.readingEntry &&
            hooks?.plan?.reading && {
              readingReference: {
                id: hooks.plan.reading.id,
                chapter: candidate.readingEntry.chapter,
                paragraph: candidate.readingEntry.paragraph,
                offset: candidate.readingEntry.offset,
                senseKey: candidate.readingEntry.senseKey,
              },
              sourceUrl: source.sourceUrl,
              sourceCredits: {
                author: hooks.plan.reading.author,
                attributions: hooks.plan.reading.credits,
              },
            }),
          ...(sourceCredits && {
            sourceUrl: source.sourceUrl,
            sourceCredits,
          }),
          revision: 1,
          visual:
            classifiedVisual.strategy !== "none" &&
            (entry.concept || entry.visualDescription)
              ? {
                  senseId,
                  visualStrategy: classifiedVisual.strategy,
                  targetConcept: entry.concept || candidate.lemma,
                  visualDescription:
                    entry.visualDescription || entry.concept || entry.gloss,
                  concept:
                    entry.concept || entry.visualDescription || entry.gloss,
                  searchQuery: entry.visualQuery || candidate.lemma,
                  searchQueries: [entry.visualQuery, entry.altVisualQuery]
                    .map((q) => q.trim())
                    .filter(Boolean),
                  alternatives: entry.altVisualQuery
                    ? [entry.altVisualQuery]
                    : [],
                  sceneKeywords: entry.sceneKeywords,
                  avoidTerms: entry.avoidTerms,
                  requiredVisualElements: entry.requiredVisualElements.length
                    ? entry.requiredVisualElements
                    : entry.sceneKeywords.slice(0, 4),
                  forbiddenAssociations: entry.avoidTerms,
                  reasoning:
                    entry.visualStrategy === classifiedVisual.strategy
                      ? entry.reasoning || classifiedVisual.reasoning
                      : classifiedVisual.reasoning,
                  confidence: entry.confidence ?? classifiedVisual.confidence,
                  generationPrompt:
                    entry.generationPrompt ||
                    entry.visualDescription ||
                    entry.concept ||
                    entry.gloss,
                  relevanceCriteria: entry.requiredVisualElements.length
                    ? entry.requiredVisualElements
                    : [entry.concept || entry.gloss],
                  suitability: entry.suitability,
                }
              : undefined,
        });
        if (parsedCard.success) {
          batchCards.push(parsedCard.data);
          resolvedCandidates.add(candidateKey(candidate));
        }
      }

      // Validate source provenance for the batch before media generation
      const preparationMs = Math.round(performance.now() - enrichStart);
      metrics.cardPreparationMs =
        (metrics.cardPreparationMs ?? 0) + preparationMs;
      const validationStarted = performance.now();
      if (batchCards.length) {
        validateDeckResult(request, passage.text, {
          version: 1,
          requestId: input.requestId,
          cards: batchCards,
        });
      }

      if (batchCards.length) {
        metrics.validationMs =
          (metrics.validationMs ?? 0) +
          Math.round(performance.now() - validationStarted);
        for (const card of batchCards)
          card.mediaCheckpoint = { image: false, audio: false };
        cards.push(...batchCards);
        const preparedAudio = batchCards.reduce(
          (count, card) => count + (card.audio?.length ?? 0),
          0,
        );
        if (preparedAudio) {
          metrics.audioCached = (metrics.audioCached ?? 0) + preparedAudio;
          metrics.audiosGenerated += preparedAudio;
          metrics.timeToFirstAudioMs ??= elapsed();
        }
        metrics.cardsCompleted = cards.length;
        metrics.timeToFirstCardMs ??= elapsed();
        for (const count of [10, 30, 50, 70, 100]) {
          if (cards.length >= count)
            (metrics.milestonesMs ??= {})[count] ??= elapsed();
        }
      }
      processedCount += batch.length;
      for (const candidate of batch) {
        const key = candidateKey(candidate);
        if (resolvedCandidates.has(key)) failedCandidates.delete(key);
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
      if (batchCards.length) queueMedia(batchCards);
    }
    if (
      metrics.linguisticCompletedMs === undefined ||
      cards.length > existingCards.length
    )
      metrics.linguisticCompletedMs = elapsed();
    await report(
      "saving",
      makeProgress(processedCount, totalCandidates),
      cards,
      source.sourceUrl,
    );
    await Promise.all([imageTail, audioTail]);
  } finally {
    await Promise.allSettled([imageTail, audioTail]);
  }

  if (!cards.length) {
    if (skippedKnown)
      throw new Error(
        "Los significados validados ya están marcados como conocidos o guardados en el mazo de destino.",
      );
    if (knownSenses)
      throw new Error(
        "Los significados validados ya están en el mazo de destino.",
      );
    throw new Error(
      "El modelo no produjo tarjetas que cumplieran la validación.",
    );
  }

  if (skippedKnown)
    warnings.push(
      `Sentidos omitidos por estar marcados como conocidos: ${skippedKnown}.`,
    );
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
