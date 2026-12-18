import {
  resolveWordInContext,
  type DictionaryStore,
} from "../domain/english-dictionary.ts";
import {
  senseMatchingTranslation,
  sentenceWithoutTarget,
  translationDifference,
} from "../domain/contextual-sense.ts";
import { resolveWordPhonetics } from "../domain/phonetics.ts";
import type { ReaderResolution, ReadingTerm } from "../domain/reading.ts";

export type Translate = (text: string, signal?: AbortSignal) => Promise<string>;

const cache = new Map<string, string>();

/** Translates with a small in-memory cache: lookups repeat the same sentence. */
export async function cachedTranslation(
  translate: Translate,
  text: string,
  signal?: AbortSignal,
) {
  const key = text.trim();
  const hit = cache.get(key);
  if (hit) return hit;
  const translation = (await translate(key, signal)).trim();
  if (translation) {
    if (cache.size >= 400) cache.delete(cache.keys().next().value!);
    cache.set(key, translation);
  }
  return translation;
}

const dictionarySenses = (
  senses: Awaited<ReturnType<typeof resolveWordInContext>>,
) =>
  senses?.allSenses.map((sense) => ({
    partOfSpeech: sense.partOfSpeech,
    meaning: sense.meanings.slice(0, 2).join(", ").slice(0, 140),
    gloss: sense.gloss.slice(0, 220),
  }));

/**
 * Resolves the selected word from the meaning of its whole sentence, using a neural
 * translation instead of the English-only dictionary ranking. The dictionary senses
 * stay available below as "Más significados del diccionario".
 */
export async function resolveTermFromTranslation(
  term: Pick<ReadingTerm, "form" | "quote" | "start" | "end" | "offset">,
  translate: Translate,
  store: DictionaryStore,
  signal?: AbortSignal,
): Promise<{ resolution: ReaderResolution; ipa?: string } | undefined> {
  const targetStart = term.start - term.offset;
  const targetEnd = term.end - term.offset;
  const translation = await cachedTranslation(translate, term.quote, signal);
  if (!translation) return undefined;
  const dictionary = await resolveWordInContext(
    {
      form: term.form,
      sentence: term.quote,
      targetStart,
      targetEnd,
      sentenceTranslation: translation,
    },
    store,
  );
  const senses = dictionary?.allSenses ?? [];
  const matched = senseMatchingTranslation(senses, translation);

  let meaning: string | undefined;
  const sense = matched >= 0 ? senses[matched] : undefined;
  if (sense) meaning = sense.meanings.slice(0, 2).join(", ").slice(0, 140);
  else {
    const reduced = sentenceWithoutTarget(term.quote, targetStart, targetEnd);
    const without = reduced
      ? await cachedTranslation(translate, reduced, signal)
      : "";
    // Only the translated words are reliable here: no dictionary gloss is attached.
    meaning = without ? translationDifference(translation, without) : undefined;
  }
  if (!meaning) return undefined;

  const fallback = dictionary?.resolution;
  const partOfSpeech = sense?.partOfSpeech ?? fallback?.partOfSpeech ?? "other";
  const lemma = (fallback?.lemma ?? term.form).slice(0, 100);
  const gloss = (
    sense
      ? sense.gloss || fallback?.gloss || term.form
      : `"${term.form}" as used in this sentence`
  ).slice(0, 220);
  const otherMeanings = senses
    .filter((candidate) => candidate !== sense)
    .map((candidate) => candidate.meanings[0])
    .filter((value): value is string => Boolean(value) && value.length <= 100)
    .slice(0, 3);
  const phonetics = resolveWordPhonetics({
    word: term.form,
    lemma,
    partOfSpeech,
    gloss,
    evidenceText: term.quote,
    targetOffset: targetStart,
    targetEnd,
    accent: "en-US",
  });
  return {
    resolution: {
      lemma,
      partOfSpeech,
      meaning,
      gloss,
      translation: translation.slice(0, 520),
      otherMeanings,
      ...(fallback?.expression ? { expression: fallback.expression } : {}),
      source: "context",
      ...(senses.length
        ? { dictionarySenses: dictionarySenses(dictionary) }
        : {}),
    },
    ipa:
      phonetics.origin !== "unavailable" && phonetics.ipa !== "No disponible"
        ? phonetics.ipa
        : undefined,
  };
}
