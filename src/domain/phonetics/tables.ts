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

export interface HeteronymRule {
  entryKey: string;
  posHint: string;
  senseHint: string;
  ukIpa?: string;
  ukKokoroIpa?: string;
  posMatch: RegExp;
  glossMatch: RegExp;
  contextMatch: RegExp;
}

export const HETERONYM_RULES: Record<string, HeteronymRule[]> = {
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

export const ARPABET_VOWELS: Record<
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

export const ARPABET_CONSONANTS: Record<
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

export const VALID_ONSETS_2 = new Set([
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

export const VALID_ONSETS_3 = new Set([
  "S K R",
  "S K W",
  "S P L",
  "S P R",
  "S T R",
  "S K Y",
  "S P Y",
]);
