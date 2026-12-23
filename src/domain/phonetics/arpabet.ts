import { dictionary as cmuDict } from "cmu-pronouncing-dictionary";
import {
  ARPABET_CONSONANTS,
  ARPABET_VOWELS,
  HETERONYM_RULES,
  VALID_ONSETS_2,
  VALID_ONSETS_3,
  type PhoneticVariant,
} from "./tables.ts";

function isVowelToken(token: string) {
  return /[012]$/.test(token);
}

function splitArpabetSyllables(arpabet: string) {
  const tokens = arpabet.trim().split(/\s+/).filter(Boolean);
  const vowelIndexes: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (isVowelToken(tokens[i])) vowelIndexes.push(i);
  }
  if (!vowelIndexes.length) return [tokens];

  const boundaries: number[] = [0];
  for (let v = 0; v < vowelIndexes.length - 1; v++) {
    const left = vowelIndexes[v];
    const right = vowelIndexes[v + 1];
    const cluster = tokens.slice(left + 1, right);
    let onsetLen = 0;
    if (cluster.length === 1) {
      onsetLen = cluster[0] === "NG" ? 0 : 1;
    } else if (cluster.length === 2) {
      onsetLen = VALID_ONSETS_2.has(cluster.join(" ")) ? 2 : 1;
    } else if (cluster.length >= 3) {
      if (VALID_ONSETS_3.has(cluster.slice(-3).join(" "))) onsetLen = 3;
      else if (VALID_ONSETS_2.has(cluster.slice(-2).join(" "))) onsetLen = 2;
      else onsetLen = 1;
    }
    boundaries.push(right - onsetLen);
  }
  boundaries.push(tokens.length);

  const syllables: string[][] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    syllables.push(tokens.slice(boundaries[i], boundaries[i + 1]));
  }
  return syllables;
}

function renderToken(
  token: string,
  prevToken?: string,
  nextToken?: string,
): { ipa: string; kokoro: string; spanish: string; stress?: "1" | "2" } {
  const stressMatch = /([012])$/.exec(token);
  if (stressMatch) {
    const base = token.slice(0, -1);
    const stress = stressMatch[1];
    const vowel = (stress === "0" ? ARPABET_VOWELS[base + "0"] : undefined) ??
      ARPABET_VOWELS[base] ?? {
        ipa: base.toLowerCase(),
        kokoro: base.toLowerCase(),
        spanish: base.toLowerCase(),
      };
    return {
      ipa: vowel.ipa,
      kokoro: vowel.kokoro,
      spanish: vowel.spanish,
      stress: stress === "1" || stress === "2" ? stress : undefined,
    };
  }
  const cons = ARPABET_CONSONANTS[token];
  if (!cons) {
    return {
      ipa: token.toLowerCase(),
      kokoro: token.toLowerCase(),
      spanish: token.toLowerCase(),
    };
  }
  let spanish = cons.spanish;
  if (token === "W" && (!nextToken || !isVowelToken(nextToken))) spanish = "u";
  if (token === "Y" && nextToken && /^UW|^UH/.test(nextToken)) spanish = "i";
  if (token === "R" && prevToken && isVowelToken(prevToken)) spanish = "r";
  return { ipa: cons.ipa, kokoro: cons.kokoro, spanish };
}

export function arpabetToPhonetics(
  arpabet: string,
  entryKey: string,
  meta?: { posHint?: string; senseHint?: string },
): PhoneticVariant {
  const rawSyllables = splitArpabetSyllables(arpabet);
  const ipaSyllables: string[] = [];
  const spanishSyllables: string[] = [];
  const kokoroParts: string[] = [];
  let stressedSyllable = 0;

  for (const [sylIndex, syl] of rawSyllables.entries()) {
    let sylIpa = "";
    let sylKokoro = "";
    let sylSpanish = "";
    let sylStress: "1" | "2" | undefined;
    for (let i = 0; i < syl.length; i++) {
      const rendered = renderToken(syl[i], syl[i - 1], syl[i + 1]);
      if (rendered.stress) sylStress = rendered.stress;
      if (
        rendered.stress &&
        !sylIpa.startsWith("ˈ") &&
        !sylIpa.startsWith("ˌ")
      ) {
        const mark = rendered.stress === "1" ? "ˈ" : "ˌ";
        if (rendered.stress === "1") stressedSyllable = sylIndex;
        sylIpa += rendered.ipa;
        sylKokoro += mark + rendered.kokoro;
      } else {
        sylIpa += rendered.ipa;
        sylKokoro += rendered.kokoro;
      }
      sylSpanish += rendered.spanish;
    }
    const mark = sylStress === "1" ? "ˈ" : sylStress === "2" ? "ˌ" : "";
    const fullSylIpa =
      rawSyllables.length > 1 || sylStress === "1" ? mark + sylIpa : sylIpa;
    ipaSyllables.push(fullSylIpa);
    kokoroParts.push(sylKokoro);
    spanishSyllables.push(
      sylStress === "1" ? sylSpanish.toUpperCase() : sylSpanish,
    );
  }

  return {
    entryKey,
    arpabet,
    ipa: "/" + ipaSyllables.join(rawSyllables.length > 1 ? "." : "") + "/",
    kokoroIpa: kokoroParts.join(""),
    spanishApprox: spanishSyllables.join("-"),
    syllables: ipaSyllables,
    stressedSyllable,
    accent: "en-US",
    origin: "source",
    posHint: meta?.posHint,
    senseHint: meta?.senseHint,
  };
}

export function lookupCmuVariants(
  word: string,
): { entryKey: string; arpabet: string }[] {
  const normalized = word.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
  if (!normalized) return [];
  const results: { entryKey: string; arpabet: string }[] = [];
  const seen = new Set<string>();
  const keys = [
    normalized,
    `${normalized}(2)`,
    `${normalized}(3)`,
    `${normalized}(4)`,
  ];
  for (const key of keys) {
    if (!Object.hasOwn(cmuDict, key)) continue;
    const arpabet = cmuDict[key];
    if (arpabet && !seen.has(arpabet)) {
      seen.add(arpabet);
      results.push({ entryKey: key, arpabet });
    }
  }
  return results;
}

export function ipaToSpanishApprox(ipa: string): string {
  const clean = ipa.replace(/[/[\]ˈˌ.ː]/g, " ").trim();
  if (!clean) return "";
  return clean
    .replace(/tʃ/g, "ch")
    .replace(/dʒ/g, "y")
    .replace(/aɪ/g, "ai")
    .replace(/eɪ/g, "ei")
    .replace(/oʊ|əʊ/g, "ou")
    .replace(/aʊ/g, "au")
    .replace(/ɔɪ/g, "oi")
    .replace(/ɪə|ɪɹ/g, "ir")
    .replace(/ɛə|ɛɹ/g, "er")
    .replace(/ɜːɹ|ɜː|ɝ/g, "er")
    .replace(/ɚ|ər/g, "er")
    .replace(/ɹ/g, "r")
    .replace(/ʃ/g, "sh")
    .replace(/ʒ/g, "sh")
    .replace(/θ/g, "z")
    .replace(/ð/g, "d")
    .replace(/ŋ/g, "ng")
    .replace(/æ/g, "e")
    .replace(/ɛ/g, "e")
    .replace(/ɪ/g, "i")
    .replace(/i/g, "i")
    .replace(/ɑ|ɒ|ʌ|ə/g, "a")
    .replace(/ɔ/g, "o")
    .replace(/ʊ|u/g, "u")
    .replace(/j/g, "i")
    .replace(/w/g, "u")
    .replace(/ɡ/g, "g")
    .replace(/h/g, "j")
    .replace(/\s+/g, " ")
    .trim();
}

export function isHeteronymWord(word: string) {
  const key = word.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
  return Object.hasOwn(HETERONYM_RULES, key);
}

export function normalizeKokoroPhonemes(ipa: string) {
  return ipa
    .replace(/^\/|\/$/g, "")
    .replace(/\./g, "")
    .replace(/r/g, "ɹ")
    .replace(/tʃ/g, "ʧ")
    .replace(/dʒ/g, "ʤ")
    .replace(/ʲ/g, "j")
    .replace(/x/g, "k")
    .replace(/ɬ/g, "l")
    .trim();
}
