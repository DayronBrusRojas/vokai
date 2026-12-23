import { z } from "zod";
import { AgentFailure } from "../../domain/agent-runtime.ts";
import type { DeckInput, DeckMetrics } from "../../domain/decks.ts";
import {
  arpabetToPhonetics,
  lookupCmuVariants,
} from "../../domain/phonetics.ts";
import type { LanguageModelProvider } from "../../domain/providers.ts";
import { occurrenceHint } from "../../domain/study-evidence.ts";
import { resolvePromptSpec } from "../../../prompts/registry.mjs";
import type { PreparedCandidate } from "./candidate-preparation.ts";
import {
  indexCombinedBatch,
  indexUniqueByCandidate,
  type CombinedPair,
  type MeaningEntry,
  type TranslationEntry,
} from "./entry-association.ts";
import {
  COMMON_SYSTEM_PROMPT,
  meaningsSchema,
  requestCombinedEntries,
  runStructured,
  translationsSchema,
} from "./model-requests.ts";

export type LinguisticBatchOutcome =
  | { status: "split" }
  | { status: "failed" }
  | {
      status: "ok";
      acceptedCandidates: Map<number, MeaningEntry>;
      localizedByCandidate: Map<number, TranslationEntry>;
    };

export function buildBatchInputs(batch: PreparedCandidate[]) {
  return batch.map((item, index) => {
    const cmu = lookupCmuVariants(item.form);
    const phoneticOptions =
      cmu.length > 1
        ? cmu.map((entry, idx) => {
            const rendered = arpabetToPhonetics(entry.arpabet, entry.entryKey);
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
}

type BatchInputItem = ReturnType<typeof buildBatchInputs>[number];

export function isMeaningExampleValid(
  candidate: PreparedCandidate,
  entry: MeaningEntry,
) {
  const roots =
    (candidate.lemma + " " + candidate.form)
      .toLowerCase()
      .match(/[a-z]{3,}/g) ?? [];
  const exampleWords = entry.example.toLowerCase().match(/[a-z]+/g) ?? [];
  return (
    (!roots.length ||
      exampleWords.some((word) =>
        roots.some((root) => word.startsWith(root)),
      )) &&
    entry.example.trim().toLowerCase() !==
      candidate.sentence.text.trim().toLowerCase()
  );
}

async function repairMissing<
  T extends { candidate: number },
  R extends { candidate: number },
>(
  missing: T[],
  request: (items: T[]) => Promise<R[]>,
  accept: (entry: R) => boolean,
  metrics: DeckMetrics,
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
    if (group.length > 1) {
      for (const item of unresolved) await attempt([item]);
    }
  }
}

async function fetchInitialMeanings(params: {
  batch: PreparedCandidate[];
  batchInputs: BatchInputItem[];
  provider: LanguageModelProvider;
  level: DeckInput["level"];
  signal: AbortSignal;
  metrics: DeckMetrics;
  warnings: string[];
  enrich: (
    candidates: BatchInputItem[],
  ) => Promise<z.infer<typeof meaningsSchema>>;
}) {
  const {
    batch,
    batchInputs,
    provider,
    level,
    signal,
    metrics,
    warnings,
    enrich,
  } = params;
  const combinedPairs = new Map<number, CombinedPair>();
  const batchNumbers = new Set(batchInputs.map((item) => item.candidate));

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
      ? await requestCombinedEntries(provider, missing, level, signal).catch(
          (error) => {
            if (error instanceof AgentFailure && error.kind === "invalid")
              return { entries: [] };
            throw error;
          },
        )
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
    return {
      result: {
        entries: [...combinedPairs.values()].map((pair) => pair.meaning),
      },
      combinedPairs,
    };
  }

  const rawResult = await enrich(batchInputs);
  const indexed = indexUniqueByCandidate(rawResult.entries, batchNumbers);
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
  return {
    result: { entries: [...indexed.unique.values()] },
    combinedPairs,
  };
}

async function resolveBatchTranslations(params: {
  batch: PreparedCandidate[];
  acceptedCandidates: Map<number, MeaningEntry>;
  combinedPairs: Map<number, CombinedPair>;
  provider: LanguageModelProvider;
  signal: AbortSignal;
  metrics: DeckMetrics;
  warnings: string[];
  getTranslationPrompt: () => Promise<string[]>;
}) {
  const {
    batch,
    acceptedCandidates,
    combinedPairs,
    provider,
    signal,
    metrics,
    warnings,
    getTranslationPrompt,
  } = params;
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
    const translationResult = await runStructured(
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
    return translationResult.entries;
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
      (candidateItem) => candidateItem.candidate === entry.candidate,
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

  for (const entry of translatedByCandidate.values()) acceptTranslation(entry);
  await repairMissing(
    translationInput.filter(
      (item) => !localizedByCandidate.has(item.candidate),
    ),
    translate,
    acceptTranslation,
    metrics,
  );
  metrics.translationMs =
    (metrics.translationMs ?? 0) + Math.round(performance.now() - transStart);
  metrics.meaningsValidated =
    (metrics.meaningsValidated ?? 0) + acceptedCandidates.size;
  metrics.translationsValidated =
    (metrics.translationsValidated ?? 0) + localizedByCandidate.size;

  return localizedByCandidate;
}

export async function enrichAndTranslateBatch(params: {
  batch: PreparedCandidate[];
  provider: LanguageModelProvider;
  level: DeckInput["level"];
  signal: AbortSignal;
  metrics: DeckMetrics;
  warnings: string[];
  getEnrichmentPrompts: () => Promise<string[]>;
  getTranslationPrompt: () => Promise<string[]>;
}): Promise<LinguisticBatchOutcome> {
  const {
    batch,
    provider,
    level,
    signal,
    metrics,
    warnings,
    getEnrichmentPrompts,
    getTranslationPrompt,
  } = params;
  const combinedLearning = provider.combinedLearning;
  const enrichStart = performance.now();
  const batchInputs = buildBatchInputs(batch);

  const enrich = async (candidates: BatchInputItem[]) =>
    runStructured(
      provider,
      meaningsSchema,
      [
        COMMON_SYSTEM_PROMPT,
        ...(await getEnrichmentPrompts()),
        "Work ONLY in English in this pass. Return one entry per numbered candidate. Choose visualStrategy ('search' for concrete recognizable nouns/objects/places/animals, 'generate' for verbs/actions/emotions/abstract concepts/phrasal verbs/idioms, 'none' for purely grammatical items). Describe the exact contextual meaning in visualDescription & generationPrompt (no text/watermarks inside illustrations), list requiredVisualElements and avoidTerms/forbiddenAssociations excluding unrelated props from the source sentence.",
      ].join("\n"),
      { level, candidates },
      signal,
      undefined,
      resolvePromptSpec("meanings"),
    );

  let fetched: Awaited<ReturnType<typeof fetchInitialMeanings>>;
  try {
    fetched = await fetchInitialMeanings({
      batch,
      batchInputs,
      provider,
      level,
      signal,
      metrics,
      warnings,
      enrich,
    });
  } catch (error) {
    if (
      !(error instanceof AgentFailure) ||
      !["timeout", "invalid"].includes(error.kind)
    )
      throw error;
    if (batch.length > 1 && !combinedLearning) return { status: "split" };
    if (error.kind === "timeout") throw error;
    warnings.push(`Una tarjeta no se pudo validar después del reintento.`);
    return { status: "failed" };
  }

  metrics.llmEnrichMs =
    (metrics.llmEnrichMs ?? 0) + Math.round(performance.now() - enrichStart);

  const acceptedCandidates = new Map<number, MeaningEntry>();
  function acceptEntry(entry: MeaningEntry) {
    const candidate = batch[entry.candidate - 1];
    if (!candidate || acceptedCandidates.has(entry.candidate)) return false;
    if (isMeaningExampleValid(candidate, entry)) {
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

  for (const entry of fetched.result.entries) {
    if (!acceptEntry(entry) && combinedLearning) {
      // Reject the whole atomic pair so its Spanish fields can never attach
      // to a different entry or repair attempt.
      fetched.combinedPairs.delete(entry.candidate);
    }
  }

  if (combinedLearning) {
    const missing = batchInputs.filter(
      (item) => !acceptedCandidates.has(item.candidate),
    );
    for (const item of missing) fetched.combinedPairs.delete(item.candidate);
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
      metrics,
    );
    metrics.llmEnrichMs =
      (metrics.llmEnrichMs ?? 0) + Math.round(performance.now() - started);
  }

  if (!acceptedCandidates.size) {
    return { status: "failed" };
  }

  const localizedByCandidate = await resolveBatchTranslations({
    batch,
    acceptedCandidates,
    combinedPairs: fetched.combinedPairs,
    provider,
    signal,
    metrics,
    warnings,
    getTranslationPrompt,
  });

  return { status: "ok", acceptedCandidates, localizedByCandidate };
}
