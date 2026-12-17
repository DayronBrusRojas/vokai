import type { ReaderResolution } from "../reading.ts";

export type DictionaryPartOfSpeech = ReaderResolution["partOfSpeech"];

export type CompactPos = "n" | "v" | "a" | "r" | "x" | "o";
export type CompactDictionarySense = {
  p: CompactPos;
  m: string[];
  g: string;
};

export type DictionarySense = {
  partOfSpeech: DictionaryPartOfSpeech;
  meanings: string[];
  gloss: string;
};

export interface DictionaryStore {
  getMany(headwords: string[]): Promise<Map<string, DictionarySense[]>>;
}

export type ContextualDictionaryResult = {
  resolution: ReaderResolution;
  ipa?: string;
  allSenses: DictionarySense[];
};

const COMPACT_POS_TO_FULL: Record<CompactPos, DictionaryPartOfSpeech> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  r: "adverb",
  x: "phrase",
  o: "other",
};

export function expandCompactSenses(
  raw: CompactDictionarySense[],
): DictionarySense[] {
  return raw.map((sense) => ({
    partOfSpeech: COMPACT_POS_TO_FULL[sense.p] ?? "other",
    meanings: sense.m,
    gloss: sense.g,
  }));
}
