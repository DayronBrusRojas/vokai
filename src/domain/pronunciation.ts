import { resolveWordPhonetics } from "./phonetics.ts";

export type Pronunciation = {
  ipa: string;
  spanishApprox: string;
  senseHint?: string;
  audioUrl: string;
};

export function pronunciationEntry(input: string) {
  const word = input.trim().toLowerCase().replaceAll("’", "'");
  if (word.length > 80 || !/^[a-z]+(?:['-][a-z]+)*$/.test(word)) return;
  const variants = resolveWordPhonetics({ word, accent: "en-US" }).variants;
  if (!variants?.length) return;
  return { word, variants };
}

export function pronunciationList(input: string): Pronunciation[] {
  const entry = pronunciationEntry(input);
  if (!entry) return [];
  return entry.variants.map(({ ipa, spanishApprox, senseHint }, i) => ({
    ipa,
    spanishApprox,
    senseHint,
    audioUrl:
      "/api/pronunciation?" +
      new URLSearchParams({ word: entry.word, variant: String(i) }),
  }));
}
