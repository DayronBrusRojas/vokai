import { dictionary as cmuDict } from "cmu-pronouncing-dictionary";
import { findTargetOffsets } from "./study-evidence.ts";

export type Accent = "en-US" | "en-GB";

export interface PhoneticVariant {
  entryKey: string;
  arpabet?: string;
  ipa: string;
  kokoroIpa: string;
  spanishApprox: string;
  syllables: string[];
  stressedSyllable: number;
  accent: Accent;
  origin: "source" | "estimate";
  posHint?: string;
  senseHint?: string;
}

export interface PhoneticsInfo {
  ipa: string;
  kokoroIpa?: string;
  spanishApprox?: string;
  syllables?: string[];
  stressedSyllable?: number;
  accent: Accent;
  origin: "source" | "estimate" | "unavailable";
  verification: "verified" | "estimated" | "unavailable";
  provenance?: {
    source: string;
    version: string;
    reference?: string;
    entryKey?: string;
    note?: string;
  };
  variants?: PhoneticVariant[];
  selectedVariantIndex?: number;
  matchedByContext?: boolean;
  ambiguous?: boolean;
}

interface HeteronymRule {
  entryKey: string;
  posHint: string;
  senseHint: string;
  ukIpa?: string;
  ukKokoroIpa?: string;
  posMatch: RegExp;
  glossMatch: RegExp;
  contextMatch: RegExp;
}

const HETERONYM_RULES: Record<string, HeteronymRule[]> = {
  read: [
    {
      entryKey: "read(2)",
      posHint: "verb (present / infinitive)",
      senseHint: "leer (presente o infinitivo)",
      ukIpa: "/riːd/",
      ukKokoroIpa: "ɹˈiːd",
      posMatch: /\b(verb|infinitive|present)\b/i,
      glossMatch: /\b(present|infinitive|base form|now|habit)\b/i,
      contextMatch:
        /\b(to|will|can|could|would|should|must|may|might|do|does|did|don't|doesn't|didn't|let's|please)\s+read\b|\bread(?:ing|s)\b/i,
    },
    {
      entryKey: "read",
      posHint: "verb (past / participle)",
      senseHint: "leyó / leído (pasado o participio)",
      ukIpa: "/rɛd/",
      ukKokoroIpa: "ɹˈɛd",
      posMatch: /\b(past|participle|adjective)\b/i,
      glossMatch: /\b(past|participle|already|previously|yesterday)\b/i,
      contextMatch:
        /\b(had|have|has|was|were|be|been)\s+read\b|\bread\s+(?:it|that|this|the|a|an|his|her|their|my|your)\b.*\b(yesterday|ago|last|before|already|once|earlier)\b|\b(yesterday|earlier|already|once)\b.*\bread\b/i,
    },
  ],
  lead: [
    {
      entryKey: "lead(2)",
      posHint: "verb / noun (guide, first place)",
      senseHint: "guiar, liderar o delantera",
      ukIpa: "/liːd/",
      ukKokoroIpa: "lˈiːd",
      posMatch: /\b(verb)\b/i,
      glossMatch:
        /\b(guide|direct|head|front|command|in charge|conduct|first)\b/i,
      contextMatch:
        /\b(to|will|can|would|should|may|might|they|we|you|she|he)\s+lead\b|\blead\s+(?:the|us|them|him|her|a|into|to|by)\b/i,
    },
    {
      entryKey: "lead",
      posHint: "noun (metal)",
      senseHint: "plomo (metal pesado)",
      ukIpa: "/lɛd/",
      ukKokoroIpa: "lˈɛd",
      posMatch: /\b(noun|adjective)\b/i,
      glossMatch:
        /\b(metal|element|heavy|bullet|pencil|pipe|toxic|gray|grey)\b/i,
      contextMatch:
        /\b(metal|made of|pipes?|bullet|pencil|heavy|poison|paint|weight)\b.*\blead\b|\blead\s+(?:pipe|pipes|bullet|weight|paint|metal|sheet)\b|\bmetal is lead\b/i,
    },
  ],
  wind: [
    {
      entryKey: "wind(2)",
      posHint: "noun (air current)",
      senseHint: "viento, corriente de aire",
      ukIpa: "/wɪnd/",
      ukKokoroIpa: "wˈɪnd",
      posMatch: /\b(noun)\b/i,
      glossMatch: /\b(air|breeze|gust|blow|weather|storm|breath)\b/i,
      contextMatch:
        /\b(the|a|cold|strong|high|north|warm|chill|fierce|gentle)\s+wind\b|\bwind\s+(?:blew|blows|blowing|howled|rustled|carried)\b/i,
    },
    {
      entryKey: "wind",
      posHint: "verb (turn / coil / twist)",
      senseHint: "dar cuerda, enrollar o serpentear",
      ukIpa: "/waɪnd/",
      ukKokoroIpa: "wˈaɪnd",
      posMatch: /\b(verb)\b/i,
      glossMatch: /\b(twist|turn|coil|wrap|clock|watch|curve|spiral|up)\b/i,
      contextMatch:
        /\b(to|will|can|must|try to|tried to)\s+wind\b|\bwind\s+(?:up|down|the clock|a clock|watch|around|through)\b/i,
    },
  ],
  tear: [
    {
      entryKey: "tear(2)",
      posHint: "noun (drop from eye)",
      senseHint: "lágrima",
      ukIpa: "/tɪə/",
      ukKokoroIpa: "tˈɪə",
      posMatch: /\b(noun)\b/i,
      glossMatch: /\b(eye|cry|weep|drop|liquid|sad|sorrow|cheek)\b/i,
      contextMatch:
        /\b(a|one|single|first|hot|salt|silent)\s+tear\b|\btear\s+(?:fell|rolled|slipped|ran|dropped|from|in)\b/i,
    },
    {
      entryKey: "tear",
      posHint: "verb / noun (rip)",
      senseHint: "rasgar, romper o desgarrar",
      ukIpa: "/tɛə/",
      ukKokoroIpa: "tˈɛə",
      posMatch: /\b(verb)\b/i,
      glossMatch: /\b(rip|pull apart|split|shred|damage|hole|cloth|paper)\b/i,
      contextMatch:
        /\b(to|will|can|don't|do not|tried to|could)\s+tear\b|\btear\s+(?:the|a|open|apart|down|up|off|through|page|letter|paper|cloth)\b/i,
    },
  ],
  record: [
    {
      entryKey: "record(2)",
      posHint: "noun / adjective",
      senseHint: "registro, historial, récord o disco",
      ukIpa: "/ˈrɛkɔːd/",
      ukKokoroIpa: "ɹˈɛkɔːd",
      posMatch: /\b(noun|adjective)\b/i,
      glossMatch:
        /\b(written|account|history|achievement|best|highest|vinyl|album|document|file)\b/i,
      contextMatch:
        /\b(a|the|world|old|new|official|medical|track|broken)\s+record\b|\bkeep a record\b|\boff the record\b/i,
    },
    {
      entryKey: "record",
      posHint: "verb",
      senseHint: "grabar, registrar o anotar",
      ukIpa: "/rɪˈkɔːd/",
      ukKokoroIpa: "ɹɪkˈɔːd",
      posMatch: /\b(verb)\b/i,
      glossMatch:
        /\b(capture|store|write down|register|audio|video|tape|film|note down)\b/i,
      contextMatch:
        /\b(to|will|can|must|should|please|did|we)\s+record\b|\brecord\s+(?:the|a|her|his|their|voice|sound|audio|video|event|everything)\b/i,
    },
  ],
  present: [
    {
      entryKey: "present",
      posHint: "noun / adjective",
      senseHint: "regalo, presente o actual",
      ukIpa: "/ˈprɛzənt/",
      ukKokoroIpa: "pɹˈɛzənt",
      posMatch: /\b(noun|adjective)\b/i,
      glossMatch:
        /\b(gift|now|current|existing|attending|here|today|moment)\b/i,
      contextMatch:
        /\b(a|the|birthday|christmas|at|for the|be|was|were|are|is)\s+present\b|\bpresent\s+(?:time|day|moment|situation|state)\b/i,
    },
    {
      entryKey: "present(2)",
      posHint: "verb",
      senseHint: "presentar, mostrar o entregar",
      ukIpa: "/prɪˈzɛnt/",
      ukKokoroIpa: "pɹɪzˈɛnt",
      posMatch: /\b(verb)\b/i,
      glossMatch:
        /\b(show|introduce|offer|give formally|display|submit|deliver)\b/i,
      contextMatch:
        /\b(to|will|can|would|should|let me|we)\s+present\b|\bpresent\s+(?:the|a|an|his|her|their|findings|evidence|report|case|plan)\b/i,
    },
  ],
  close: [
    {
      entryKey: "close",
      posHint: "adjective / adverb",
      senseHint: "cerca, cercano o estrecho",
      ukIpa: "/kləʊs/",
      ukKokoroIpa: "klˈəʊs",
      posMatch: /\b(adjective|adverb)\b/i,
      glossMatch: /\b(near|nearby|intimate|tight|almost|proximity|distance)\b/i,
      contextMatch:
        /\b(so|too|very|quite|how|stand|stay|keep|come|came|get|got|sit|sat|was|were|is|are)\s+close\b|\bclose\s+(?:to|by|enough|friend|call|range|attention)\b/i,
    },
    {
      entryKey: "close(2)",
      posHint: "verb / noun (end)",
      senseHint: "cerrar o concluir",
      ukIpa: "/kləʊz/",
      ukKokoroIpa: "klˈəʊz",
      posMatch: /\b(verb)\b/i,
      glossMatch: /\b(shut|seal|lock|end|finish|conclude)\b/i,
      contextMatch:
        /\b(to|will|can|must|please|did|don't)\s+close\b|\bclose\s+(?:the|a|an|your|his|her|my|door|window|gate|eyes|book|deal)\b/i,
    },
  ],
  live: [
    {
      entryKey: "live(2)",
      posHint: "verb",
      senseHint: "vivir, habitar o sobrevivir",
      ukIpa: "/lɪv/",
      ukKokoroIpa: "lˈɪv",
      posMatch: /\b(verb)\b/i,
      glossMatch: /\b(dwell|reside|alive|survive|exist|inhabit|life)\b/i,
      contextMatch:
        /\b(to|will|can|would|where|they|we|you|i|people)\s+live\b|\blive\s+(?:in|on|at|with|by|through|forever|there|here)\b/i,
    },
    {
      entryKey: "live",
      posHint: "adjective / adverb",
      senseHint: "en vivo, en directo o activo",
      ukIpa: "/laɪv/",
      ukKokoroIpa: "lˈaɪv",
      posMatch: /\b(adjective|adverb)\b/i,
      glossMatch:
        /\b(real-time|broadcast|alive|active|charged|electric|concert|in person)\b/i,
      contextMatch:
        /\b(a|the|go|went|stream|watch|listen)\s+live\b|\blive\s+(?:broadcast|music|show|concert|stream|wire|animal|audience|coverage)\b/i,
    },
  ],
};

const ARPABET_VOWELS: Record<
  string,
  { ipa: string; kokoro: string; spanish: string }
> = {
  AA: { ipa: "ɑ", kokoro: "ɑ", spanish: "a" },
  AE: { ipa: "æ", kokoro: "æ", spanish: "e" },
  AH0: { ipa: "ə", kokoro: "ə", spanish: "a" },
  AH: { ipa: "ʌ", kokoro: "ʌ", spanish: "a" },
  AO: { ipa: "ɔ", kokoro: "ɔː", spanish: "o" },
  AW: { ipa: "aʊ", kokoro: "aʊ", spanish: "au" },
  AY: { ipa: "aɪ", kokoro: "aɪ", spanish: "ai" },
  EH: { ipa: "ɛ", kokoro: "ɛ", spanish: "e" },
  ER0: { ipa: "ər", kokoro: "ɚ", spanish: "er" },
  ER: { ipa: "ɜr", kokoro: "ɜːɹ", spanish: "er" },
  EY: { ipa: "eɪ", kokoro: "eɪ", spanish: "ei" },
  IH: { ipa: "ɪ", kokoro: "ɪ", spanish: "i" },
  IY: { ipa: "iː", kokoro: "iː", spanish: "i" },
  OW: { ipa: "oʊ", kokoro: "oʊ", spanish: "ou" },
  OY: { ipa: "ɔɪ", kokoro: "ɔɪ", spanish: "oi" },
  UH: { ipa: "ʊ", kokoro: "ʊ", spanish: "u" },
  UW: { ipa: "uː", kokoro: "uː", spanish: "u" },
};

const ARPABET_CONSONANTS: Record<
  string,
  { ipa: string; kokoro: string; spanish: string }
> = {
  B: { ipa: "b", kokoro: "b", spanish: "b" },
  CH: { ipa: "tʃ", kokoro: "ʧ", spanish: "ch" },
  D: { ipa: "d", kokoro: "d", spanish: "d" },
  DH: { ipa: "ð", kokoro: "ð", spanish: "d" },
  F: { ipa: "f", kokoro: "f", spanish: "f" },
  G: { ipa: "ɡ", kokoro: "ɡ", spanish: "g" },
  HH: { ipa: "h", kokoro: "h", spanish: "j" },
  JH: { ipa: "dʒ", kokoro: "ʤ", spanish: "y" },
  K: { ipa: "k", kokoro: "k", spanish: "k" },
  L: { ipa: "l", kokoro: "l", spanish: "l" },
  M: { ipa: "m", kokoro: "m", spanish: "m" },
  N: { ipa: "n", kokoro: "n", spanish: "n" },
  NG: { ipa: "ŋ", kokoro: "ŋ", spanish: "ng" },
  P: { ipa: "p", kokoro: "p", spanish: "p" },
  R: { ipa: "r", kokoro: "ɹ", spanish: "r" },
  S: { ipa: "s", kokoro: "s", spanish: "s" },
  SH: { ipa: "ʃ", kokoro: "ʃ", spanish: "sh" },
  T: { ipa: "t", kokoro: "t", spanish: "t" },
  TH: { ipa: "θ", kokoro: "θ", spanish: "z" },
  V: { ipa: "v", kokoro: "v", spanish: "v" },
  W: { ipa: "w", kokoro: "w", spanish: "u" },
  Y: { ipa: "j", kokoro: "j", spanish: "i" },
  Z: { ipa: "z", kokoro: "z", spanish: "z" },
  ZH: { ipa: "ʒ", kokoro: "ʒ", spanish: "sh" },
};

const VALID_ONSETS_2 = new Set([
  "B R",
  "B L",
  "D R",
  "D W",
  "F L",
  "F R",
  "G L",
  "G R",
  "G W",
  "K L",
  "K R",
  "K W",
  "P L",
  "P R",
  "S K",
  "S L",
  "S M",
  "S N",
  "S P",
  "S T",
  "S W",
  "SH R",
  "T R",
  "T W",
  "TH R",
  "TH W",
  "HH Y",
  "B Y",
  "F Y",
  "K Y",
  "M Y",
  "P Y",
  "V Y",
]);

const VALID_ONSETS_3 = new Set([
  "S K R",
  "S K W",
  "S P L",
  "S P R",
  "S T R",
  "S K Y",
  "S P Y",
]);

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

/**
 * Masks every occurrence of `target` other than the active `[targetOffset, targetEnd]`
 * span so neighboring identical heteronyms (e.g. "record the record") cannot
 * trigger each other's contextual regex rules.
 */
function scopedEvidenceWindow(
  evidence: string,
  target: string,
  targetOffset?: number,
  targetEnd?: number,
) {
  if (!evidence || targetOffset === undefined) return evidence;
  const end = targetEnd ?? targetOffset + target.length;
  if (targetOffset < 0 || end <= targetOffset || end > evidence.length) {
    return evidence;
  }
  const matches = findTargetOffsets(evidence, target, false);
  const active = matches.find(
    (span) => span.start === targetOffset && span.end === end,
  );
  if (!active || matches.length <= 1) return evidence;

  let out = "";
  let cursor = 0;
  for (const span of matches) {
    if (span.start === active.start && span.end === active.end) continue;
    out += evidence.slice(cursor, span.start) + "___";
    cursor = span.end;
  }
  out += evidence.slice(cursor);
  return out;
}

export function resolveWordPhonetics(params: {
  word: string;
  lemma?: string;
  partOfSpeech?: string;
  gloss?: string;
  evidenceText?: string;
  targetOffset?: number;
  targetEnd?: number;
  accent?: Accent;
  preferredVariantIndex?: number;
  ukEstimateIpa?: string;
}): PhoneticsInfo {
  const accent = params.accent ?? "en-US";
  const target = params.word.trim();
  const baseKey = target.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
  const lemmaKey = (params.lemma ?? baseKey)
    .toLowerCase()
    .replace(/^[^a-z']+|[^a-z']+$/g, "");

  const heteronymKey = Object.hasOwn(HETERONYM_RULES, baseKey)
    ? baseKey
    : Object.hasOwn(HETERONYM_RULES, lemmaKey)
      ? lemmaKey
      : undefined;
  const rules = heteronymKey ? HETERONYM_RULES[heteronymKey] : undefined;

  const words = target.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    const cmuEntries = words.map((part) => lookupCmuVariants(part));
    if (accent === "en-US" && cmuEntries.every((list) => list.length > 0)) {
      const firstVariants = cmuEntries.map((list) =>
        arpabetToPhonetics(list[0].arpabet, list[0].entryKey),
      );
      return {
        ipa: "/" + firstVariants.map((v) => v.ipa.slice(1, -1)).join(" ") + "/",
        kokoroIpa: firstVariants.map((v) => v.kokoroIpa).join(" "),
        spanishApprox: firstVariants.map((v) => v.spanishApprox).join(" "),
        accent,
        origin: "source",
        verification: "verified",
        provenance: {
          source: "CMU Pronouncing Dictionary",
          version: "3.0.0",
          reference: "https://github.com/cmusphinx/cmudict",
          note: "Palabras combinadas desde CMUdict (en-US).",
        },
      };
    }
    if (params.ukEstimateIpa) {
      return {
        ipa: params.ukEstimateIpa,
        spanishApprox: ipaToSpanishApprox(params.ukEstimateIpa),
        accent,
        origin: "estimate",
        verification: "estimated",
        provenance: {
          source:
            accent === "en-GB"
              ? "eSpeak / phonemizer (en-GB)"
              : "eSpeak / phonemizer",
          version: "kokoro-phonemizer",
          note: "Expresión compuesta o fuera de CMUdict; transcripción estimada.",
        },
      };
    }
    return {
      ipa: "No disponible",
      accent,
      origin: "unavailable",
      verification: "unavailable",
    };
  }

  const rawVariants = lookupCmuVariants(target);
  const usVariants: PhoneticVariant[] = rawVariants.map(
    ({ entryKey, arpabet }) => {
      const rule = rules?.find((r) => r.entryKey === entryKey);
      return arpabetToPhonetics(arpabet, entryKey, rule);
    },
  );

  let selectedIndex = 0;
  let matchedByContext = false;
  let ambiguous = false;
  if (rules && usVariants.length > 1) {
    const pos = params.partOfSpeech ?? "";
    const gloss = params.gloss ?? "";
    const evidence = scopedEvidenceWindow(
      params.evidenceText ?? "",
      target,
      params.targetOffset,
      params.targetEnd,
    );
    const scores = usVariants.map((variant, idx) => {
      const rule = rules.find((r) => r.entryKey === variant.entryKey);
      let score = 0;
      if (rule) {
        if (rule.contextMatch.test(evidence)) score += 4;
        if (rule.posMatch.test(pos)) score += 3;
        if (rule.glossMatch.test(gloss)) score += 2;
      }
      if (
        typeof params.preferredVariantIndex === "number" &&
        idx === params.preferredVariantIndex
      ) {
        score += 0.5;
      }
      return score;
    });
    const maxScore = Math.max(...scores);
    const winners = scores.flatMap((score, idx) =>
      score === maxScore ? [idx] : [],
    );
    selectedIndex = winners[0] ?? 0;
    if (maxScore > 0 && winners.length === 1) {
      matchedByContext = maxScore >= 2;
    } else {
      matchedByContext = false;
      ambiguous = true;
    }
  } else if (
    typeof params.preferredVariantIndex === "number" &&
    params.preferredVariantIndex >= 0 &&
    params.preferredVariantIndex < usVariants.length
  ) {
    selectedIndex = params.preferredVariantIndex;
    matchedByContext = true;
  } else if (usVariants.length > 1) {
    ambiguous = true;
  }

  if (accent === "en-GB") {
    const matchedRule = rules?.find(
      (r) => r.entryKey === usVariants[selectedIndex]?.entryKey,
    );
    const ukIpa = matchedRule?.ukIpa ?? params.ukEstimateIpa;
    const ukVariants: PhoneticVariant[] =
      rules?.map((r) => ({
        entryKey: r.entryKey,
        ipa: r.ukIpa ?? "",
        kokoroIpa: r.ukKokoroIpa ?? "",
        spanishApprox: ipaToSpanishApprox(r.ukIpa ?? ""),
        syllables: (r.ukIpa ?? "").replace(/^\/|\/$/g, "").split("."),
        stressedSyllable: 0,
        accent: "en-GB" as const,
        origin: "estimate" as const,
        posHint: r.posHint,
        senseHint: r.senseHint,
      })) ?? [];

    if (ukIpa) {
      const cleanUk = ukIpa.startsWith("/") ? ukIpa : `/${ukIpa}/`;
      return {
        ipa: cleanUk,
        kokoroIpa: matchedRule?.ukKokoroIpa,
        spanishApprox: ipaToSpanishApprox(cleanUk),
        syllables: cleanUk.replace(/^\/|\/$/g, "").split("."),
        stressedSyllable: 0,
        accent: "en-GB",
        origin: "estimate",
        verification: "estimated",
        provenance: {
          source: matchedRule
            ? "Regla contextual en-GB"
            : "eSpeak / phonemizer (en-GB)",
          version: "vokai-phonetics-v1",
          note: "CMUdict cubre pronunciación norteamericana (en-US); la forma británica es estimada.",
        },
        variants: ukVariants.length > 1 ? ukVariants : usVariants,
        selectedVariantIndex: ukVariants.length > 1 ? selectedIndex : undefined,
        matchedByContext,
        ...(ambiguous ? { ambiguous: true } : {}),
      };
    }
    return {
      ipa: "No disponible",
      accent: "en-GB",
      origin: "unavailable",
      verification: "unavailable",
      provenance: {
        source: "Sin fuente en-GB verificada",
        version: "vokai-phonetics-v1",
        note: "CMUdict solo verifica en-US; no se mostró pronunciación británica sin estimación.",
      },
      variants: usVariants.length > 0 ? usVariants : undefined,
      matchedByContext: false,
    };
  }

  if (usVariants.length > 0) {
    const chosen = usVariants[selectedIndex] ?? usVariants[0];
    return {
      ipa: chosen.ipa,
      kokoroIpa: chosen.kokoroIpa,
      spanishApprox: chosen.spanishApprox,
      syllables: chosen.syllables,
      stressedSyllable: chosen.stressedSyllable,
      accent: "en-US",
      origin: "source",
      verification: "verified",
      provenance: {
        source: "CMU Pronouncing Dictionary",
        version: "3.0.0",
        reference: "https://github.com/cmusphinx/cmudict",
        entryKey: chosen.entryKey,
        note:
          usVariants.length > 1
            ? matchedByContext
              ? `Variante ${selectedIndex + 1} de ${usVariants.length} seleccionada por contexto.`
              : ambiguous
                ? `Evidencia insuficiente o ambigua (${usVariants.length} variantes posibles); verifica la pronunciación contextual.`
                : `Múltiples variantes (${usVariants.length}); requiere selección contextual.`
            : undefined,
      },
      variants: usVariants,
      selectedVariantIndex: selectedIndex,
      matchedByContext,
      ...(ambiguous ? { ambiguous: true } : {}),
    };
  }

  if (params.ukEstimateIpa) {
    const clean = params.ukEstimateIpa.startsWith("/")
      ? params.ukEstimateIpa
      : `/${params.ukEstimateIpa}/`;
    return {
      ipa: clean,
      spanishApprox: ipaToSpanishApprox(clean),
      accent,
      origin: "estimate",
      verification: "estimated",
      provenance: {
        source: "eSpeak / phonemizer",
        version: "kokoro-phonemizer",
        note: "Palabra fuera de CMUdict; transcripción estimada.",
      },
    };
  }

  return {
    ipa: "No disponible",
    accent,
    origin: "unavailable",
    verification: "unavailable",
  };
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
