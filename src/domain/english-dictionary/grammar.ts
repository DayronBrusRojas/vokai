import { lemmaKey, readingWords } from "../reading.ts";
import type { DictionaryPartOfSpeech } from "./contracts.ts";
import { IRREGULAR_NOUNS, IRREGULAR_VERBS } from "./inflected-forms.ts";

const DETERMINERS = new Set([
  "the",
  "a",
  "an",
  "this",
  "that",
  "these",
  "those",
  "my",
  "your",
  "his",
  "her",
  "its",
  "our",
  "their",
  "some",
  "any",
  "every",
  "each",
  "many",
  "few",
  "several",
  "no",
  "another",
  "one",
  "single",
  "own",
]);

const MODALS_AUX = new Set([
  "will",
  "would",
  "can",
  "could",
  "shall",
  "should",
  "may",
  "might",
  "must",
  "do",
  "does",
  "did",
  "don't",
  "doesn't",
  "didn't",
  "can't",
  "couldn't",
  "won't",
  "wouldn't",
  "shouldn't",
  "never",
  "always",
  "please",
]);

const SUBJECT_PRONOUNS = new Set(["i", "you", "he", "she", "it", "we", "they"]);
const OBJECT_PRONOUNS = new Set(["me", "him", "her", "us", "them", "it"]);
const DEGREE_WORDS = new Set([
  "very",
  "so",
  "too",
  "quite",
  "rather",
  "extremely",
  "fairly",
  "somewhat",
  "more",
  "most",
  "less",
  "completely",
  "utterly",
  "deeply",
  "truly",
]);
const LINKING_VERBS = new Set([
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "seem",
  "seems",
  "seemed",
  "feel",
  "feels",
  "felt",
  "look",
  "looks",
  "looked",
  "sound",
  "sounds",
  "sounded",
  "become",
  "becomes",
  "became",
  "remain",
  "remains",
  "remained",
  "grow",
  "grew",
  "appear",
  "appeared",
]);
const PREPOSITIONS = new Set([
  "in",
  "on",
  "at",
  "with",
  "from",
  "for",
  "of",
  "into",
  "onto",
  "by",
  "about",
  "through",
  "under",
  "over",
  "between",
  "without",
  "upon",
  "against",
  "toward",
  "towards",
  "across",
  "behind",
  "beneath",
  "inside",
  "outside",
]);
const PARTICLES = new Set([
  "up",
  "down",
  "out",
  "off",
  "away",
  "back",
  "in",
  "into",
  "over",
  "through",
  "on",
  "for",
  "after",
  "apart",
  "around",
  "along",
  "across",
  "forward",
]);

export function inferContextualPos(
  sentence: string,
  targetStart: number,
  targetEnd: number,
  form: string,
): Record<DictionaryPartOfSpeech, number> {
  const scores: Record<DictionaryPartOfSpeech, number> = {
    noun: 0,
    verb: 0,
    adjective: 0,
    adverb: 0,
    phrase: 0,
    other: 0,
  };

  if (form.trim().includes(" ")) {
    scores.phrase += 5;
    scores.verb += 3;
    return scores;
  }

  const words = readingWords(sentence);
  const idx = words.findIndex(
    (w) => w.start <= targetStart && w.end >= targetEnd,
  );
  const prev1 = idx > 0 ? lemmaKey(words[idx - 1].text) : "";
  const prev2 = idx > 1 ? lemmaKey(words[idx - 2].text) : "";
  const next1 =
    idx >= 0 && idx + 1 < words.length ? lemmaKey(words[idx + 1].text) : "";
  const lowerForm = lemmaKey(form);

  if (prev1 === "to") {
    scores.verb += 7;
    scores.noun += 1;
  } else if (MODALS_AUX.has(prev1)) {
    scores.verb += 7;
  } else if (DETERMINERS.has(prev1)) {
    scores.noun += 6;
    if (next1 && !PREPOSITIONS.has(next1) && !MODALS_AUX.has(next1)) {
      scores.adjective += 4;
    }
  } else if (SUBJECT_PRONOUNS.has(prev1)) {
    scores.verb += 6;
    scores.adverb += 2;
  } else if (DEGREE_WORDS.has(prev1)) {
    scores.adjective += 6;
    scores.adverb += 4;
  } else if (LINKING_VERBS.has(prev1)) {
    scores.adjective += 5;
    if (lowerForm.endsWith("ing") || lowerForm.endsWith("ed")) {
      scores.verb += 5;
    }
  } else if (PREPOSITIONS.has(prev1)) {
    scores.noun += 5;
    if (lowerForm.endsWith("ing")) scores.verb += 5;
  }

  // Determiner + Adjective + [Target Noun]
  if (
    prev2 &&
    DETERMINERS.has(prev2) &&
    prev1 &&
    !PREPOSITIONS.has(prev1) &&
    !MODALS_AUX.has(prev1)
  ) {
    scores.noun += 4;
  }

  if (OBJECT_PRONOUNS.has(next1) || DETERMINERS.has(next1)) {
    scores.verb += 5;
  }
  if (PARTICLES.has(next1)) {
    scores.verb += 3;
  }
  if (next1 === "of" || next1 === "'s") {
    scores.noun += 4;
  }

  // Suffix cues
  if (lowerForm.endsWith("ly") && lowerForm.length > 4) scores.adverb += 5;
  if (
    lowerForm.endsWith("tion") ||
    lowerForm.endsWith("sion") ||
    lowerForm.endsWith("ment") ||
    lowerForm.endsWith("ness") ||
    lowerForm.endsWith("ity")
  ) {
    scores.noun += 5;
  }
  if (
    lowerForm.endsWith("ous") ||
    lowerForm.endsWith("ful") ||
    lowerForm.endsWith("less") ||
    lowerForm.endsWith("able") ||
    lowerForm.endsWith("ible")
  ) {
    scores.adjective += 4;
  }
  if (IRREGULAR_VERBS[lowerForm]) scores.verb += 5;
  if (IRREGULAR_NOUNS[lowerForm]) scores.noun += 6;

  return scores;
}
