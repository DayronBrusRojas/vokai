import { randomUUID } from "node:crypto";
import { requestSchema, validateDeckResult } from "../../domain/contracts.ts";
import {
  studyCardSchema,
  type DeckInput,
  type DeckMetrics,
  type GenerationPlan,
  type StudyCard,
} from "../../domain/decks.ts";
import { candidateKey } from "../../domain/document.ts";
import {
  lookupCmuVariants,
  resolveWordPhonetics,
  type Accent,
} from "../../domain/phonetics.ts";
import {
  cardMatchesReadingSense,
  contextualSenseKey,
  readerSense,
} from "../../domain/reading.ts";
import { classifyVisualStrategy } from "../../domain/visuals.ts";
import { estimateIpaWithPhonemizer } from "../../providers/kokoro.ts";
import { readMedia } from "../../storage/media.ts";
import type { PreparedCandidate } from "./candidate-preparation.ts";
import type { GenerateHooks } from "./contracts.ts";
import type { MeaningEntry, TranslationEntry } from "./entry-association.ts";

const noLabel = { origin: "unknown" } as const;
const estimateLabel = (value: string) =>
  value === "unknown"
    ? noLabel
    : { origin: "estimate" as const, value, method: "vokai-model-v2" };

const meaningKey = (translation: string) =>
  translation
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function buildSenseId(candidate: PreparedCandidate, entry: MeaningEntry) {
  const conceptSlug = (entry.concept || entry.gloss)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return [
    candidate.lemma.toLowerCase(),
    entry.partOfSpeech,
    conceptSlug || entry.gloss.toLowerCase(),
  ]
    .join(":")
    .slice(0, 120);
}

function matchesSameSense(
  card: StudyCard,
  candidate: PreparedCandidate,
  entry: MeaningEntry,
  senseId: string,
  spanishMeaning: string,
  hooks?: GenerateHooks,
) {
  if (candidate.readingEntry?.senseKey && hooks?.plan?.reading) {
    return cardMatchesReadingSense(card, {
      resolution: candidate.readingEntry.resolution,
      senseKey: candidate.readingEntry.senseKey,
      readingId: hooks.plan.reading.id,
      chapter: candidate.readingEntry.chapter,
      paragraph: candidate.readingEntry.paragraph,
      offset: candidate.readingEntry.offset,
    });
  }
  return (
    card.senseId === senseId ||
    (card.lemma.toLowerCase() === candidate.lemma &&
      card.partOfSpeech === entry.partOfSpeech &&
      meaningKey(card.translation) === meaningKey(spanishMeaning))
  );
}

async function resolveCardPhoneticsAndAudio(params: {
  candidate: PreparedCandidate;
  entry: MeaningEntry;
  input: DeckInput;
  accent: Accent;
  metrics: DeckMetrics;
}) {
  const { candidate, entry, input, accent, metrics } = params;
  const phonStart = performance.now();
  const cmuVariants = lookupCmuVariants(candidate.form);
  const needsPhonemizer = accent === "en-GB" || cmuVariants.length === 0;
  const ukOrMissingIpa = needsPhonemizer
    ? await estimateIpaWithPhonemizer(candidate.form, accent).catch(
        () => undefined,
      )
    : undefined;
  const preferredIdx =
    cmuVariants.length > 1 ? entry.pronunciationVariant - 1 : undefined;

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
    (metrics.phoneticsMs ?? 0) + Math.round(performance.now() - phonStart);
  metrics.phoneticsResolved = (metrics.phoneticsResolved ?? 0) + 1;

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
    input.voice === (candidate.readingEntry?.preparedWordVoice ?? "af_heart") &&
    input.speed === 1 &&
    cmuVariants.length <= 1 &&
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

  return { phonetics, ipaClassLabel, preparedWord };
}

function buildVisualDirection(
  candidate: PreparedCandidate,
  entry: MeaningEntry,
  senseId: string,
  classifiedVisual: ReturnType<typeof classifyVisualStrategy>,
) {
  if (
    classifiedVisual.strategy === "none" ||
    (!entry.concept && !entry.visualDescription)
  ) {
    return undefined;
  }
  return {
    senseId,
    visualStrategy: classifiedVisual.strategy,
    targetConcept: entry.concept || candidate.lemma,
    visualDescription: entry.visualDescription || entry.concept || entry.gloss,
    concept: entry.concept || entry.visualDescription || entry.gloss,
    searchQuery: entry.visualQuery || candidate.lemma,
    searchQueries: [entry.visualQuery, entry.altVisualQuery]
      .map((q) => q.trim())
      .filter(Boolean),
    alternatives: entry.altVisualQuery ? [entry.altVisualQuery] : [],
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
  };
}

export async function assembleValidatedBatchCards(params: {
  batch: PreparedCandidate[];
  acceptedCandidates: Map<number, MeaningEntry>;
  localizedByCandidate: Map<number, TranslationEntry>;
  cards: StudyCard[];
  destination: StudyCard[];
  request: ReturnType<typeof requestSchema.parse>;
  passageText: string;
  sourceUrl: string | null;
  sourceCredits: GenerationPlan["sourceCredits"];
  input: DeckInput;
  accent: Accent;
  hooks?: GenerateHooks;
  metrics: DeckMetrics;
  warnings: string[];
}): Promise<{
  batchCards: StudyCard[];
  resolvedCandidates: Set<string>;
  skippedKnown: number;
  knownSenses: number;
}> {
  const {
    batch,
    acceptedCandidates,
    localizedByCandidate,
    cards,
    destination,
    request,
    passageText,
    sourceUrl,
    sourceCredits,
    input,
    accent,
    hooks,
    metrics,
    warnings,
  } = params;

  const batchCards: StudyCard[] = [];
  const resolvedCandidates = new Set<string>();
  let skippedKnown = 0;
  let knownSenses = 0;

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
    const senseId = buildSenseId(candidate, entry);
    const sameSense = (card: StudyCard) =>
      matchesSameSense(
        card,
        candidate,
        entry,
        senseId,
        localized.spanishMeaning,
        hooks,
      );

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

    const { phonetics, ipaClassLabel, preparedWord } =
      await resolveCardPhoneticsAndAudio({
        candidate,
        entry,
        input,
        accent,
        metrics,
      });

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
          sourceUrl,
          sourceCredits: {
            author: hooks.plan.reading.author,
            attributions: hooks.plan.reading.credits,
          },
        }),
      ...(sourceCredits && {
        sourceUrl,
        sourceCredits,
      }),
      revision: 1,
      visual: buildVisualDirection(candidate, entry, senseId, classifiedVisual),
    });
    if (parsedCard.success) {
      batchCards.push(parsedCard.data);
      resolvedCandidates.add(candidateKey(candidate));
    }
  }

  // Validate source provenance for the batch before media generation
  const validationStarted = performance.now();
  if (batchCards.length) {
    validateDeckResult(request, passageText, {
      version: 1,
      requestId: input.requestId,
      cards: batchCards,
    });
    metrics.validationMs =
      (metrics.validationMs ?? 0) +
      Math.round(performance.now() - validationStarted);
    for (const card of batchCards) {
      card.mediaCheckpoint = { image: false, audio: false };
    }
  }

  return { batchCards, resolvedCandidates, skippedKnown, knownSenses };
}
