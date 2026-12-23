import { z } from "zod";
import { AgentFailure } from "../domain/agent-runtime.ts";
import { occurrenceHint } from "../domain/study-evidence.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import type { StudyCard } from "../domain/decks.ts";
import {
  lookupCmuVariants,
  arpabetToPhonetics,
  resolveWordPhonetics,
  type Accent,
} from "../domain/phonetics.ts";
import {
  classifyVisualStrategy,
  resolveVisual,
  searchVisualCandidates,
} from "../domain/visuals.ts";
import {
  estimateIpaWithPhonemizer,
  renderSpeech,
  speechLocale,
  type KokoroVoice,
} from "../providers/kokoro.ts";
import { getImageSearchProviders } from "../providers/registry.ts";
import { cacheImage, persistRetrievedImage } from "../storage/media.ts";
import { resolvePromptSpec } from "../../prompts/registry.mjs";
import {
  COMMON_SYSTEM_PROMPT,
  loadPromptsV2,
  runStructured,
} from "./generation/model-requests.ts";

export async function searchImagesForCard(
  card: StudyCard,
  customQuery?: string,
  signal: AbortSignal = AbortSignal.timeout(16_000),
) {
  const direction = card.visual ?? {
    senseId: card.senseId,
    visualStrategy: classifyVisualStrategy({
      lemma: card.lemma,
      partOfSpeech: card.partOfSpeech,
      gloss: card.gloss,
    }).strategy,
    targetConcept: `${card.lemma}: ${card.gloss}`,
    visualDescription: card.gloss,
    concept: `${card.lemma}: ${card.gloss}`,
    searchQuery: customQuery?.trim() || card.lemma,
    searchQueries: [customQuery?.trim() || card.lemma],
    alternatives: [],
    sceneKeywords: [card.lemma],
    requiredVisualElements: [card.lemma],
    forbiddenAssociations: [],
    avoidTerms: [],
    generationPrompt: card.gloss,
    relevanceCriteria: [card.gloss],
    suitability: "recommended" as const,
  };
  const effectiveDirection = customQuery?.trim()
    ? {
        ...direction,
        searchQuery: customQuery.trim(),
        searchQueries: [customQuery.trim()],
        alternatives: [],
      }
    : direction;

  const result = await searchVisualCandidates(effectiveDirection, {
    searches: getImageSearchProviders(),
    context: { lemma: card.lemma, gloss: card.gloss },
    signal,
    extraQueries: customQuery?.trim() ? [customQuery.trim()] : undefined,
  });

  return result.candidates.map((item) => ({
    ...item.asset,
    score: item.score,
    reason: item.reason,
  }));
}

export async function regenerateCardImage(
  card: StudyCard,
  signal: AbortSignal = AbortSignal.timeout(25_000),
) {
  const classified = classifyVisualStrategy({
    lemma: card.lemma,
    partOfSpeech: card.partOfSpeech,
    gloss: card.gloss,
    concept: card.visual?.concept,
    llmStrategy: card.visual?.visualStrategy,
  });
  const direction = card.visual ?? {
    senseId: card.senseId,
    visualStrategy:
      classified.strategy === "none" ? "search" : classified.strategy,
    targetConcept: `${card.lemma}: ${card.gloss}`,
    visualDescription: card.gloss,
    concept: `${card.lemma}: ${card.gloss}`,
    searchQuery: card.lemma,
    searchQueries: [card.lemma],
    alternatives: [],
    sceneKeywords: [card.lemma],
    requiredVisualElements: [card.lemma],
    forbiddenAssociations: [],
    avoidTerms: [],
    generationPrompt: card.gloss,
    relevanceCriteria: [card.gloss],
    suitability: "optional" as const,
  };
  const visual = await resolveVisual(
    {
      ...direction,
      visualStrategy:
        classified.strategy === "none" ? "search" : classified.strategy,
      suitability: "recommended",
    },
    {
      searches: getImageSearchProviders(),
      context: { lemma: card.lemma, gloss: card.gloss },
      persistRetrieved: (asset) => persistRetrievedImage(asset, signal),
      signal,
    },
  );
  if (visual.status !== "attached") {
    return {
      image: undefined,
      imageStatus:
        visual.status === "pending"
          ? ("pending" as const)
          : ("unavailable" as const),
      imageResolution: {
        strategy: visual.strategy,
        outcome: visual.outcome,
        reason: visual.reason,
      },
      visualCandidates: visual.candidates.slice(0, 6),
    };
  }
  const assetKey =
    visual.asset.assetKey || (await cacheImage(visual.asset, signal));
  if (!assetKey) {
    return {
      image: undefined,
      imageStatus:
        visual.strategy === "generate"
          ? ("pending" as const)
          : ("unavailable" as const),
      imageResolution: {
        strategy: visual.strategy,
        outcome:
          visual.strategy === "generate"
            ? ("pending" as const)
            : ("rejected" as const),
        reason: "No se pudo almacenar localmente la imagen encontrada.",
      },
      visualCandidates: visual.candidates.slice(0, 6),
    };
  }
  return {
    image: { ...visual.asset, assetKey },
    imageStatus: "attached" as const,
    imageResolution: {
      strategy: visual.strategy,
      outcome: visual.outcome,
      reason: visual.reason,
    },
    visualCandidates: visual.candidates.slice(0, 6),
  };
}

export async function regenerateCardAudio(
  card: StudyCard,
  options: {
    roles: ("word" | "source" | "example")[];
    voice: KokoroVoice;
    speed: number;
    exampleIndex?: number;
  },
  signal: AbortSignal = AbortSignal.timeout(45_000),
) {
  const accent = speechLocale(options.voice);
  const speechContext = {
    targetWord: card.originalForm,
    kokoroIpa: card.phonetics?.kokoroIpa,
    partOfSpeech: card.partOfSpeech,
    gloss: card.gloss,
    sourceSentence: card.evidence.text,
  };
  const clips: NonNullable<StudyCard["audio"]> = [];
  for (const role of options.roles) {
    const exIdx = options.exampleIndex ?? 0;
    const text =
      role === "word"
        ? card.originalForm
        : role === "source"
          ? card.evidence.text
          : card.examples[exIdx]?.text;
    if (!text) continue;
    const key = await renderSpeech(
      text,
      { voice: options.voice, speed: options.speed },
      signal,
      speechContext,
    );
    if (key) {
      clips.push({
        role,
        exampleIndex: role === "example" ? exIdx : undefined,
        assetKey: key,
        locale: accent,
        voice: options.voice,
        speed: options.speed,
        provider: "kokoro",
      });
    }
  }
  return clips;
}

export async function regenerateCardField(
  card: StudyCard,
  field: "example" | "translation" | "meaning" | "phonetics",
  accent: Accent = "en-US",
  provider?: LanguageModelProvider,
  signal: AbortSignal = AbortSignal.timeout(60_000),
): Promise<StudyCard> {
  if (field === "phonetics") {
    const needsPhonemizer =
      accent === "en-GB" || lookupCmuVariants(card.originalForm).length === 0;
    const est = needsPhonemizer
      ? await estimateIpaWithPhonemizer(card.originalForm, accent).catch(
          () => undefined,
        )
      : undefined;
    const phonetics = resolveWordPhonetics({
      word: card.originalForm,
      lemma: card.lemma,
      partOfSpeech: card.partOfSpeech,
      gloss: card.gloss,
      evidenceText: card.evidence.text,
      targetOffset: card.evidence.targetOffset,
      accent,
      ukEstimateIpa: est,
    });
    return {
      ...card,
      phonetics,
      classification: {
        ...card.classification,
        ipa:
          phonetics.origin === "source" && phonetics.provenance
            ? {
                origin: "source",
                value: phonetics.ipa,
                reference:
                  phonetics.provenance.reference ||
                  "https://github.com/cmusphinx/cmudict",
                version: phonetics.provenance.version,
              }
            : phonetics.origin === "estimate"
              ? {
                  origin: "estimate",
                  value: phonetics.ipa,
                  method: phonetics.provenance?.source || "phonetics-estimate",
                }
              : { origin: "unknown" },
      },
    };
  }

  if (!provider) throw new AgentFailure("session");

  const occurrence = occurrenceHint(
    card.evidence.text,
    card.originalForm,
    card.evidence.targetOffset,
  );
  if (field === "example") {
    const [examplePrompt, transPrompt] = await loadPromptsV2([
      "examples",
      "translation",
    ]);
    const enResult = await runStructured(
      provider,
      z.object({ englishExample: z.string().min(4).max(240) }),
      [
        COMMON_SYSTEM_PROMPT,
        examplePrompt,
        "Write ONE new English example distinct from previous examples and distinct from the source sentence.",
      ].join("\n"),
      {
        lemma: card.lemma,
        partOfSpeech: card.partOfSpeech,
        gloss: card.gloss,
        sourceSentence: card.evidence.text,
        ...occurrence,
        avoidExamples: card.examples.map((e) => e.text),
      },
      signal,
      undefined,
      resolvePromptSpec("example"),
    );
    const esResult = await runStructured(
      provider,
      z.object({ spanishExample: z.string().min(4).max(260) }),
      [
        COMMON_SYSTEM_PROMPT,
        transPrompt,
        "Translate englishExample completely into natural Spanish.",
      ].join("\n"),
      {
        dictionaryWord: card.lemma,
        englishMeaning: card.gloss,
        englishExample: enResult.englishExample,
      },
      signal,
      undefined,
      resolvePromptSpec("exampleTranslation"),
    );
    const nextExamples = [
      { text: enResult.englishExample, translation: esResult.spanishExample },
      ...card.examples.slice(1),
    ];
    return {
      ...card,
      examples: nextExamples,
      audio: card.audio?.filter(
        (clip) => clip.role !== "example" || (clip.exampleIndex ?? 0) !== 0,
      ),
    };
  }

  if (field === "translation") {
    const [transPrompt] = await loadPromptsV2(["translation"]);
    const res = await runStructured(
      provider,
      z.object({
        spanishMeaning: z.string().min(1).max(140),
        spanishOriginal: z.string().min(1).max(520),
        spanishExample: z.string().min(1).max(260),
      }),
      [
        COMMON_SYSTEM_PROMPT,
        transPrompt,
        "Return natural Spanish translations only.",
      ].join("\n"),
      {
        dictionaryWord: card.lemma,
        englishMeaning: card.gloss,
        englishOriginal: card.evidence.text,
        ...occurrence,
        englishExample: card.examples[0]?.text ?? "",
      },
      signal,
      undefined,
      resolvePromptSpec("translation"),
    );
    return {
      ...card,
      translation: res.spanishMeaning,
      evidence: { ...card.evidence, translation: res.spanishOriginal },
      examples: [
        {
          text: card.examples[0]?.text ?? "",
          translation: res.spanishExample,
        },
        ...card.examples.slice(1),
      ],
    };
  }

  // field === "meaning"
  const [contextPrompt, transPrompt] = await loadPromptsV2([
    "context",
    "translation",
  ]);
  const cmu = lookupCmuVariants(card.originalForm);
  const ctxRes = await runStructured(
    provider,
    z.object({
      partOfSpeech: z.enum([
        "noun",
        "verb",
        "adjective",
        "adverb",
        "phrase",
        "other",
      ]),
      gloss: z.string().min(1).max(220),
      pronunciationVariant: z.number().int().min(1).max(4),
    }),
    [COMMON_SYSTEM_PROMPT, contextPrompt].join("\n"),
    {
      lemma: card.lemma,
      form: card.originalForm,
      sentence: card.evidence.text,
      ...occurrence,
      phoneticOptions:
        cmu.length > 1
          ? cmu.map((entry, idx) => ({
              variant: idx + 1,
              ipa: arpabetToPhonetics(entry.arpabet, entry.entryKey).ipa,
            }))
          : undefined,
    },
    signal,
    undefined,
    resolvePromptSpec("meaning"),
  );
  const transRes = await runStructured(
    provider,
    z.object({ spanishMeaning: z.string().min(1).max(140) }),
    [COMMON_SYSTEM_PROMPT, transPrompt].join("\n"),
    {
      dictionaryWord: card.lemma,
      englishMeaning: ctxRes.gloss,
      englishOriginal: card.evidence.text,
      ...occurrence,
    },
    signal,
    undefined,
    resolvePromptSpec("translation"),
  );
  const phonetics = resolveWordPhonetics({
    word: card.originalForm,
    lemma: card.lemma,
    partOfSpeech: ctxRes.partOfSpeech,
    gloss: ctxRes.gloss,
    evidenceText: card.evidence.text,
    targetOffset: card.evidence.targetOffset,
    accent,
    preferredVariantIndex:
      cmu.length > 1 ? ctxRes.pronunciationVariant - 1 : undefined,
  });

  return {
    ...card,
    partOfSpeech: ctxRes.partOfSpeech,
    gloss: ctxRes.gloss,
    translation: transRes.spanishMeaning,
    phonetics,
  };
}
