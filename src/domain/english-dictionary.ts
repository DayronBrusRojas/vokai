import { resolveWordPhonetics } from "./phonetics.ts";
import { lemmaKey, type ReaderResolution } from "./reading.ts";
import type {
  ContextualDictionaryResult,
  DictionaryPartOfSpeech,
  DictionarySense,
  DictionaryStore,
} from "./english-dictionary/contracts.ts";
import { CURATED_SENSES } from "./english-dictionary/curated/index.ts";
import { inferContextualPos } from "./english-dictionary/grammar.ts";
import {
  candidateLemmas,
  detectSentencePhrases,
} from "./english-dictionary/morphology.ts";
import {
  contentStems,
  scoreSenseInContext,
} from "./english-dictionary/sense-relevance.ts";

export {
  expandCompactSenses,
  type CompactDictionarySense,
  type CompactPos,
  type ContextualDictionaryResult,
  type DictionaryPartOfSpeech,
  type DictionarySense,
  type DictionaryStore,
} from "./english-dictionary/contracts.ts";
export { CURATED_SENSES } from "./english-dictionary/curated/index.ts";
export { inferContextualPos } from "./english-dictionary/grammar.ts";
export {
  candidateLemmas,
  detectSentencePhrases,
  type LemmaCandidate,
} from "./english-dictionary/morphology.ts";

function mergeSenses(
  curated: DictionarySense[] | undefined,
  stored: DictionarySense[] | undefined,
) {
  const combined: DictionarySense[] = [];
  for (const list of [curated, stored]) {
    if (!list) continue;
    for (const sense of list) {
      const duplicate = combined.some(
        (existing) =>
          existing.partOfSpeech === sense.partOfSpeech &&
          existing.meanings[0]?.toLowerCase() ===
            sense.meanings[0]?.toLowerCase(),
      );
      if (!duplicate) combined.push(sense);
    }
  }
  return combined;
}

export async function resolveWordInContext(
  input: {
    form: string;
    sentence: string;
    targetStart: number;
    targetEnd: number;
    sentenceTranslation?: string | null;
  },
  store: DictionaryStore,
): Promise<ContextualDictionaryResult | undefined> {
  const form = input.form.trim();
  if (!form) return undefined;

  const isSingleWord = !form.includes(" ");
  const lemmaCandidates = candidateLemmas(form);
  const phraseCandidates = isSingleWord
    ? detectSentencePhrases(input.sentence, input.targetStart, input.targetEnd)
    : [];

  const queryKeys = new Set<string>();
  for (const c of lemmaCandidates) queryKeys.add(c.lemma);
  for (const p of phraseCandidates) {
    for (const k of p.normalizedKeys) queryKeys.add(k);
  }

  const fetched = await store.getMany([...queryKeys]);

  // Check if a contiguous phrasal expression containing the clicked word exists
  let matchedExpression: string | undefined;
  let matchedExpressionKey: string | undefined;
  for (const phrase of phraseCandidates) {
    for (const key of phrase.normalizedKeys) {
      const senses = mergeSenses(CURATED_SENSES[key], fetched.get(key));
      if (senses.length) {
        matchedExpression = phrase.rawPhrase;
        matchedExpressionKey = key;
        break;
      }
    }
    if (matchedExpression) break;
  }

  // Resolve the clicked form itself (exact or lemmatized)
  let matchedLemma = lemmaCandidates[0]?.lemma ?? lemmaKey(form);
  let matchedMorphPos: DictionaryPartOfSpeech[] | undefined;
  let senses: DictionarySense[] = [];

  for (const candidate of lemmaCandidates) {
    const found = mergeSenses(
      CURATED_SENSES[candidate.lemma],
      fetched.get(candidate.lemma),
    );
    if (found.length) {
      matchedLemma = candidate.lemma;
      matchedMorphPos = candidate.hintedPos;
      senses = found;
      break;
    }
  }

  // If single word wasn't found directly but belongs to a known phrasal expression, use the phrase
  if (!senses.length && matchedExpression && matchedExpressionKey) {
    matchedLemma = matchedExpressionKey;
    senses = mergeSenses(
      CURATED_SENSES[matchedExpressionKey],
      fetched.get(matchedExpressionKey),
    );
    matchedExpression = undefined;
  }

  if (!senses.length) return undefined;

  const posScores = inferContextualPos(
    input.sentence,
    input.targetStart,
    input.targetEnd,
    form,
  );
  // Remove the target word itself from sentence stems so we score against *surrounding* context
  const surroundingSentence =
    input.sentence.slice(0, Math.max(0, input.targetStart)) +
    " " +
    input.sentence.slice(Math.max(0, input.targetEnd));
  const sentenceStems = contentStems(surroundingSentence);

  const ranked = senses
    .map((sense, index) => ({
      sense,
      score: scoreSenseInContext(
        sense,
        sentenceStems,
        posScores,
        matchedMorphPos,
        index,
      ),
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.sense);

  const best = ranked[0];
  const meaning = best.meanings.slice(0, 2).join(", ").slice(0, 140);
  const gloss = (best.gloss || best.meanings.join("; ") || matchedLemma).slice(
    0,
    220,
  );

  // Collect distinct other Spanish meanings from remaining senses
  const seenMeanings = new Set(best.meanings.map((m) => m.toLowerCase()));
  const otherMeanings: string[] = [];
  for (const sense of ranked.slice(1)) {
    for (const candidateMeaning of sense.meanings) {
      const lower = candidateMeaning.toLowerCase();
      if (!seenMeanings.has(lower) && candidateMeaning.length <= 95) {
        seenMeanings.add(lower);
        otherMeanings.push(candidateMeaning);
        break;
      }
    }
    if (otherMeanings.length >= 3) break;
  }

  const translation = (
    input.sentenceTranslation?.trim() ||
    (best.gloss
      ? `Sentido en contexto: ${meaning} (${best.gloss}).`
      : `Sentido en contexto: ${meaning}.`)
  ).slice(0, 520);

  const resolution: ReaderResolution = {
    lemma: matchedLemma.slice(0, 100),
    partOfSpeech: best.partOfSpeech,
    meaning,
    gloss,
    translation,
    otherMeanings,
    ...(matchedExpression &&
    matchedExpression.includes(" ") &&
    matchedExpression.length <= 90 &&
    input.sentence.includes(matchedExpression)
      ? { expression: matchedExpression }
      : {}),
  };

  const phonetics = resolveWordPhonetics({
    word: form,
    lemma: resolution.lemma,
    partOfSpeech: resolution.partOfSpeech,
    gloss: resolution.gloss,
    evidenceText: input.sentence,
    targetOffset: input.targetStart,
    targetEnd: input.targetEnd,
    accent: "en-US",
  });
  const ipa =
    phonetics.origin !== "unavailable" && phonetics.ipa !== "No disponible"
      ? phonetics.ipa
      : undefined;

  return {
    resolution,
    ipa,
    allSenses: ranked.slice(0, 6),
  };
}

/**
 * Builds a valid prepared deck entry from a dictionary resolution so learners
 * can compile decks and generate Kokoro audio + licensed images even without
 * an external LLM agent connected.
 */
export function buildDictionaryPreparedEntry(input: {
  form: string;
  quote: string;
  resolution: ReaderResolution;
  meaning?: string;
}) {
  const { resolution, form, quote } = input;
  const spanishMeaning = (input.meaning ?? resolution.meaning).slice(0, 140);
  const concrete =
    resolution.partOfSpeech === "noun" &&
    !/\b(feeling|emotion|idea|concept|state|quality|act of|process|condition)\b/i.test(
      resolution.gloss,
    );
  const exampleTarget = resolution.lemma;
  const templates: Record<DictionaryPartOfSpeech, [string, string]> = {
    noun: [
      `In this chapter, the word "${exampleTarget}" refers to ${resolution.gloss.slice(0, 120)}.`,
      `En este capítulo, «${exampleTarget}» significa «${spanishMeaning}».`,
    ],
    verb: [
      `Remember how "${exampleTarget}" is used to mean ${resolution.gloss.slice(0, 120)}.`,
      `Recuerda que «${exampleTarget}» significa «${spanishMeaning}» en este contexto.`,
    ],
    adjective: [
      `Notice how "${exampleTarget}" describes something as ${resolution.gloss.slice(0, 110)}.`,
      `Fíjate en cómo «${exampleTarget}» describe «${spanishMeaning}».`,
    ],
    adverb: [
      `The adverb "${exampleTarget}" expresses ${resolution.gloss.slice(0, 120)}.`,
      `El adverbio «${exampleTarget}» expresa «${spanishMeaning}».`,
    ],
    phrase: [
      `The expression "${exampleTarget}" means ${resolution.gloss.slice(0, 120)}.`,
      `La expresión «${exampleTarget}» significa «${spanishMeaning}».`,
    ],
    other: [
      `Here "${exampleTarget}" carries the sense of ${resolution.gloss.slice(0, 120)}.`,
      `Aquí «${exampleTarget}» tiene el sentido de «${spanishMeaning}».`,
    ],
  };
  const [initialExample, spanishExample] = templates[resolution.partOfSpeech];
  const example =
    initialExample.trim().toLowerCase() === quote.trim().toLowerCase()
      ? `Study note: "${form}" (${exampleTarget}) — ${resolution.gloss.slice(0, 120)}.`
      : initialExample;
  return {
    partOfSpeech: resolution.partOfSpeech,
    gloss: resolution.gloss.slice(0, 220),
    example: example.slice(0, 240),
    difficulty: "medium" as const,
    cefr: "unknown" as const,
    register: "neutral" as const,
    pronunciationVariant: 1,
    visualStrategy: concrete ? ("search" as const) : ("none" as const),
    concept: `${resolution.lemma}: ${resolution.gloss}`.slice(0, 160),
    visualDescription: concrete
      ? `${resolution.lemma} (${resolution.gloss})`.slice(0, 220)
      : "",
    visualQuery: concrete ? resolution.lemma.slice(0, 100) : "",
    confidence: 0.78,
    suitability: "recommended" as const,
    spanishMeaning,
    spanishOriginal: resolution.translation.slice(0, 520),
    spanishExample: spanishExample.slice(0, 260),
  };
}
