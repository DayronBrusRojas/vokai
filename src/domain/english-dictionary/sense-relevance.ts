import type { DictionaryPartOfSpeech, DictionarySense } from "./contracts.ts";

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "if",
  "of",
  "to",
  "in",
  "on",
  "at",
  "by",
  "for",
  "with",
  "from",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "it",
  "its",
  "he",
  "him",
  "his",
  "she",
  "her",
  "they",
  "them",
  "their",
  "we",
  "us",
  "our",
  "you",
  "your",
  "i",
  "me",
  "my",
  "this",
  "that",
  "these",
  "those",
  "not",
  "no",
  "so",
  "up",
  "out",
  "into",
  "about",
  "than",
  "then",
  "when",
  "where",
  "who",
  "what",
  "which",
  "will",
  "would",
  "can",
  "could",
  "should",
  "one",
  "two",
  "some",
  "any",
  "all",
  "very",
  "just",
  "something",
  "someone",
  "person",
  "thing",
  "act",
  "state",
  "make",
  "made",
  "cause",
  "used",
  "also",
]);

const NICHE_DOMAIN_PREFIX =
  /^(?:heraldry|baseball|cricket|nautical|obsolete|archaic|slang|dialect|chemistry|mineralogy|anatomy|botany|zoology|chess|bridge|poker|golf|tennis|cycling|rowing|fencing|typography|printing|coffee|computing|video games|sports|law|legal|military|linguistics|grammar|music|mathematics|math|physics|astronomy|medicine|pathology|finance|accounting|gambling|scotland|australia|uk|us|regional|historical|dated|rare|figurative|vulgar|derogatory)\s*:/i;

function stemSimple(word: string) {
  const lower = word.toLowerCase().replace(/[^a-z]/g, "");
  if (lower.length <= 3) return lower;
  return lower
    .replace(
      /(?:ing|ied|ies|ness|ment|tion|sion|able|ible|ful|less|ous|ive)$/g,
      "",
    )
    .replace(/(?:ed|es|ly|er|est|s)$/g, "");
}

export function contentStems(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const stems = new Set<string>();
  for (const word of words) {
    if (STOP_WORDS.has(word)) continue;
    stems.add(word);
    const s = stemSimple(word);
    if (s.length >= 3) stems.add(s);
  }
  return stems;
}

export function scoreSenseInContext(
  sense: DictionarySense,
  sentenceStems: Set<string>,
  posScores: Record<DictionaryPartOfSpeech, number>,
  morphPos?: DictionaryPartOfSpeech[],
  index = 0,
) {
  let score = 0;

  // POS fit
  score += (posScores[sense.partOfSpeech] ?? 0) * 1.4;
  if (morphPos?.includes(sense.partOfSpeech)) {
    score += 3;
  }

  // Lexical overlap between sentence context and English definition/gloss (Lesk algorithm)
  const gloss = sense.gloss ?? "";
  const domainMatch = NICHE_DOMAIN_PREFIX.exec(gloss);
  if (domainMatch) {
    const domainStems = contentStems(domainMatch[0]);
    const domainInSentence = [...domainStems].some((s) => sentenceStems.has(s));
    if (domainInSentence) {
      score += 10;
    } else {
      // Penalize niche jargon senses (e.g., "coffee: served with extra milk" or "baseball:") when context isn't about that domain
      score -= 6;
    }
  }

  const glossStems = contentStems(gloss);
  let overlap = 0;
  for (const stem of glossStems) {
    if (sentenceStems.has(stem)) overlap++;
  }
  score += Math.min(overlap, 5) * 4.5;

  // Prefer clear, non-obscure Spanish translations and senses with definitions
  if (gloss.length >= 6) score += 0.8;
  if (sense.meanings.length >= 2) score += 0.5;
  // Tiny tie-breaker preserving primary dictionary order
  score -= index * 0.03;

  return score;
}
