import { lemmaKey, readingWords } from "../reading.ts";
import type { DictionaryPartOfSpeech } from "./contracts.ts";
import {
  CONTRACTION_BASE,
  IRREGULAR_ADJ,
  IRREGULAR_NOUNS,
  IRREGULAR_VERBS,
} from "./inflected-forms.ts";

export type LemmaCandidate = {
  lemma: string;
  exact: boolean;
  hintedPos?: DictionaryPartOfSpeech[];
};

export function candidateLemmas(rawForm: string): LemmaCandidate[] {
  const clean = lemmaKey(rawForm).replace(/^[^a-z]+|[^a-z']+$/g, "");
  if (!clean) return [];

  const results: LemmaCandidate[] = [];
  const seen = new Set<string>();
  const add = (
    lemma: string,
    exact: boolean,
    hintedPos?: DictionaryPartOfSpeech[],
  ) => {
    const k = lemma.trim();
    if (!k || seen.has(k)) return;
    seen.add(k);
    results.push({ lemma: k, exact, hintedPos });
  };

  add(clean, true);

  if (CONTRACTION_BASE[clean]) {
    add(CONTRACTION_BASE[clean], false, ["verb"]);
  }
  if (clean.endsWith("'s") && clean.length > 3) {
    add(clean.slice(0, -2), false, ["noun"]);
  }
  if (clean.endsWith("n't") && clean.length > 4) {
    add(clean.slice(0, -3), false, ["verb"]);
  }
  if (IRREGULAR_VERBS[clean]) {
    add(IRREGULAR_VERBS[clean], false, ["verb"]);
  }
  if (IRREGULAR_NOUNS[clean]) {
    add(IRREGULAR_NOUNS[clean], false, ["noun"]);
  }
  if (IRREGULAR_ADJ[clean]) {
    add(IRREGULAR_ADJ[clean], false, ["adjective", "adverb"]);
  }

  // Multi-word phrase: also try lemmatizing the first word (e.g. "gave up" -> "give up")
  if (clean.includes(" ")) {
    const parts = clean.split(/\s+/);
    const firstCandidates = candidateLemmas(parts[0]).filter((c) => !c.exact);
    const rest = parts.slice(1).join(" ");
    for (const first of firstCandidates) {
      add(`${first.lemma} ${rest}`, false, ["phrase", "verb"]);
    }
    return results;
  }

  if (clean.length <= 2) return results;

  // -ies -> -y (studies, carries, cries)
  if (clean.endsWith("ies") && clean.length > 4) {
    add(clean.slice(0, -3) + "y", false, ["noun", "verb"]);
  }
  // -ied -> -y (carried, hurried)
  if (clean.endsWith("ied") && clean.length > 4) {
    add(clean.slice(0, -3) + "y", false, ["verb", "adjective"]);
  }
  // -ing (running, making, lying, panicking)
  if (clean.endsWith("ing") && clean.length > 4) {
    const stem = clean.slice(0, -3);
    if (stem.endsWith("y") && stem.length <= 2) {
      add(stem.slice(0, -1) + "ie", false, ["verb"]);
    }
    if (stem.endsWith("ck")) {
      add(stem.slice(0, -1), false, ["verb"]);
    }
    add(stem, false, ["verb", "adjective", "noun"]);
    add(stem + "e", false, ["verb", "adjective"]);
    if (
      stem.length >= 3 &&
      stem[stem.length - 1] === stem[stem.length - 2] &&
      /[bcdfghjklmnpqrstvwxz]/.test(stem[stem.length - 1])
    ) {
      add(stem.slice(0, -1), false, ["verb", "adjective"]);
    }
  }
  // -ed (whispered, stared, stopped, panicked)
  if (clean.endsWith("ed") && clean.length > 3) {
    const stem = clean.slice(0, -2);
    if (stem.endsWith("ck")) {
      add(stem.slice(0, -1), false, ["verb", "adjective"]);
    }
    add(stem, false, ["verb", "adjective"]);
    add(stem + "e", false, ["verb", "adjective"]);
    if (
      stem.length >= 3 &&
      stem[stem.length - 1] === stem[stem.length - 2] &&
      /[bcdfghjklmnpqrstvwxz]/.test(stem[stem.length - 1])
    ) {
      add(stem.slice(0, -1), false, ["verb", "adjective"]);
    }
  }
  // -es / -s
  if (clean.endsWith("ves") && clean.length > 4) {
    add(clean.slice(0, -3) + "f", false, ["noun"]);
    add(clean.slice(0, -3) + "fe", false, ["noun"]);
  }
  if (
    clean.endsWith("es") &&
    clean.length > 3 &&
    /(?:shes|ches|xes|zes|ses|oes)$/.test(clean)
  ) {
    add(clean.slice(0, -2), false, ["noun", "verb"]);
  }
  if (clean.endsWith("s") && !clean.endsWith("ss") && clean.length > 3) {
    add(clean.slice(0, -1), false, ["noun", "verb"]);
  }
  // -er / -est
  if (clean.endsWith("ier") && clean.length > 4) {
    add(clean.slice(0, -3) + "y", false, ["adjective", "adverb"]);
  } else if (clean.endsWith("er") && clean.length > 4) {
    const stem = clean.slice(0, -2);
    add(stem, false, ["adjective", "adverb"]);
    add(stem + "e", false, ["adjective"]);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1), false, ["adjective"]);
    }
  }
  if (clean.endsWith("iest") && clean.length > 5) {
    add(clean.slice(0, -4) + "y", false, ["adjective", "adverb"]);
  } else if (clean.endsWith("est") && clean.length > 4) {
    const stem = clean.slice(0, -3);
    add(stem, false, ["adjective", "adverb"]);
    add(stem + "e", false, ["adjective"]);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1), false, ["adjective"]);
    }
  }
  // -ly
  if (clean.endsWith("ily") && clean.length > 5) {
    add(clean.slice(0, -3) + "y", false, ["adverb", "adjective"]);
  } else if (clean.endsWith("ly") && clean.length > 4) {
    const stem = clean.slice(0, -2);
    add(stem, false, ["adverb", "adjective"]);
    if (clean.endsWith("bly")) {
      add(clean.slice(0, -1) + "e", false, ["adverb", "adjective"]);
    }
  }

  return results;
}

export function detectSentencePhrases(
  sentence: string,
  targetStart: number,
  targetEnd: number,
): {
  rawPhrase: string;
  normalizedKeys: string[];
  start: number;
  end: number;
}[] {
  const words = readingWords(sentence);
  const idx = words.findIndex(
    (w) => w.start <= targetStart && w.end >= targetEnd,
  );
  if (idx < 0) return [];

  const candidates: {
    rawPhrase: string;
    normalizedKeys: string[];
    start: number;
    end: number;
  }[] = [];

  const pushSpan = (from: number, to: number) => {
    if (from < 0 || to >= words.length || to <= from) return;
    const rawPhrase = sentence.slice(words[from].start, words[to].end);
    const rawLower = lemmaKey(rawPhrase);
    const keys = [rawLower];
    const firstLemmas = candidateLemmas(words[from].text)
      .filter((c) => !c.exact)
      .slice(0, 3);
    const rest = words
      .slice(from + 1, to + 1)
      .map((w) => lemmaKey(w.text))
      .join(" ");
    for (const first of firstLemmas) {
      keys.push(`${first.lemma} ${rest}`);
    }
    candidates.push({
      rawPhrase,
      normalizedKeys: [...new Set(keys)],
      start: words[from].start,
      end: words[to].end,
    });
  };

  // 3-word phrasal expressions containing clicked word (e.g. "look forward to")
  pushSpan(idx, idx + 2);
  pushSpan(idx - 1, idx + 1);
  pushSpan(idx - 2, idx);
  // 2-word phrasal verbs/idioms (e.g. "gave up", "broke into")
  pushSpan(idx, idx + 1);
  pushSpan(idx - 1, idx);

  return candidates;
}
