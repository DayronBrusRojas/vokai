import type { DictionarySense } from "./english-dictionary.ts";

/**
 * Contextual sense selection guided by a Spanish translation of the sentence.
 *
 * The English-only dictionary ranking can pick a sense that makes no sense in the
 * sentence ("Cool winds blew" → "arruinar, cagar"). A neural translation of the whole
 * sentence ("soplaban vientos frescos") tells which Spanish sense the sentence uses.
 */

const SPANISH_STOPWORDS = new Set(
  "a al algo algún alguna alguno algunos ante antes aquel aquella aquí así aun aún bajo bien cada como con contra cual cuando de del desde donde dos e el él ella ellas ellos en entre era eran es esa ese eso esta este esto estos estas fue fueron ha había han hasta hay la las le les lo los mas más me mi mis mucho muy nada ni no nos nuestro o otra otro para pero poco por porque que qué se ser si sí sin sino sobre su sus también tan te tenía ti todo todos tu tus un una uno unos unas y ya yo".split(
    " ",
  ),
);

export function foldSpanish(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ");
}

export function spanishTokens(text: string) {
  return foldSpanish(text).split(/\s+/u).filter(Boolean);
}

/** A rough stem that survives conjugation and plural endings (soplar → sopl, vientos → vient). */
export function spanishStem(word: string) {
  const folded = foldSpanish(word).trim();
  if (folded.length <= 4) return folded;
  const verb = /(ar|er|ir)(se)?$/u.exec(folded);
  if (verb) return folded.slice(0, folded.length - verb[0].length);
  return folded.replace(/(es|s|a|o|e)$/u, "");
}

function meaningStems(meaning: string) {
  return spanishTokens(meaning)
    .filter((word) => word.length >= 3 && !SPANISH_STOPWORDS.has(word))
    .map(spanishStem)
    .filter((stem) => stem.length >= 3);
}

/** How strongly a dictionary sense is attested by the Spanish translation (0 = not at all). */
export function senseTranslationScore(
  sense: Pick<DictionarySense, "meanings">,
  translation: string,
) {
  const tokens = spanishTokens(translation).filter(
    (token) => !SPANISH_STOPWORDS.has(token),
  );
  let best = 0;
  for (const meaning of sense.meanings) {
    const stems = meaningStems(meaning);
    if (!stems.length) continue;
    const found = stems.filter((stem) =>
      tokens.some((token) => token.startsWith(stem)),
    ).length;
    best = Math.max(best, found / stems.length);
  }
  return best;
}

/**
 * Returns the index of the sense the translation supports, or -1 when no sense
 * appears in it. Ties keep the dictionary order.
 */
export function senseMatchingTranslation(
  senses: readonly Pick<DictionarySense, "meanings">[],
  translation: string,
) {
  let bestIndex = -1;
  let bestScore = 0;
  senses.forEach((sense, index) => {
    const score = senseTranslationScore(sense, translation);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return bestScore >= 0.5 ? bestIndex : -1;
}

/**
 * Words of `full` that disappear when the target is removed from the English sentence
 * ("En verano soplaban vientos frescos" vs "Vientos frescos en verano" → "soplaban").
 * Returns undefined when the difference is empty or too long to be a reliable sense.
 */
export function translationDifference(full: string, reduced: string) {
  const remaining = new Map<string, number>();
  for (const token of spanishTokens(reduced))
    remaining.set(token, (remaining.get(token) ?? 0) + 1);
  const original = full
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/u)
    .filter(Boolean);
  const missing: string[] = [];
  for (const word of original) {
    const token = foldSpanish(word).trim();
    const count = remaining.get(token) ?? 0;
    if (count > 0) remaining.set(token, count - 1);
    else missing.push(word);
  }
  const content = missing.filter(
    (word) => !SPANISH_STOPWORDS.has(foldSpanish(word).trim()),
  );
  if (!content.length || content.length > 3) return undefined;
  return missing.join(" ").toLowerCase().slice(0, 100);
}

/** The English sentence without the selected span, used to isolate its translation. */
export function sentenceWithoutTarget(
  sentence: string,
  start: number,
  end: number,
) {
  return `${sentence.slice(0, start)} ${sentence.slice(end)}`
    .replace(/\s+([,.;:!?])/gu, "$1")
    .replace(/\s+/gu, " ")
    .trim();
}
