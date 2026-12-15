import { resolveWordPhonetics } from "./phonetics.ts";
import { lemmaKey, readingWords, type ReaderResolution } from "./reading.ts";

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

// High-frequency phrasal verbs & narrative expressions curated for Vokai readers.
export const CURATED_SENSES: Record<string, DictionarySense[]> = {
  "give up": [
    {
      partOfSpeech: "phrase",
      meanings: ["rendirse", "abandonar", "dejar de intentar"],
      gloss: "stop trying or surrender",
    },
  ],
  "break into": [
    {
      partOfSpeech: "phrase",
      meanings: ["entrar por la fuerza", "irrumpir en"],
      gloss: "enter forcibly or suddenly begin",
    },
  ],
  "take down": [
    {
      partOfSpeech: "phrase",
      meanings: ["derribar", "anotar", "desmontar"],
      gloss: "bring down, defeat, or write down",
    },
  ],
  "look after": [
    {
      partOfSpeech: "phrase",
      meanings: ["cuidar de", "encargarse de"],
      gloss: "take care of someone or something",
    },
  ],
  "make out": [
    {
      partOfSpeech: "phrase",
      meanings: ["distinguir", "entender", "descifrar"],
      gloss: "manage to see, hear, or understand",
    },
  ],
  "set off": [
    {
      partOfSpeech: "phrase",
      meanings: ["ponerse en camino", "activar", "desencadenar"],
      gloss: "begin a journey or trigger an alarm or reaction",
    },
  ],
  "head for": [
    {
      partOfSpeech: "phrase",
      meanings: ["dirigirse a", "ir hacia"],
      gloss: "move toward a destination",
    },
  ],
  "back up": [
    {
      partOfSpeech: "phrase",
      meanings: ["respaldar", "retroceder", "apoyar"],
      gloss: "support someone or move backwards",
    },
  ],
  "figure out": [
    {
      partOfSpeech: "phrase",
      meanings: ["descifrar", "comprender", "resolver"],
      gloss: "understand or solve after thinking",
    },
  ],
  "turn down": [
    {
      partOfSpeech: "phrase",
      meanings: ["rechazar", "bajar el volumen"],
      gloss: "refuse an offer or reduce intensity",
    },
  ],
  "come across": [
    {
      partOfSpeech: "phrase",
      meanings: ["encontrarse con", "dar la impresión de"],
      gloss: "find by chance or appear a certain way",
    },
  ],
  "run into": [
    {
      partOfSpeech: "phrase",
      meanings: ["toparse con", "encontrarse por casualidad"],
      gloss: "meet unexpectedly or collide with",
    },
  ],
  "hold back": [
    {
      partOfSpeech: "phrase",
      meanings: ["contenerse", "retener", "frenar"],
      gloss: "restrain emotion, action, or movement",
    },
  ],
  "step back": [
    {
      partOfSpeech: "phrase",
      meanings: ["dar un paso atrás", "tomar distancia"],
      gloss: "move backward or pause to gain perspective",
    },
  ],
  "fade away": [
    {
      partOfSpeech: "phrase",
      meanings: ["desvanecerse", "apagarse poco a poco"],
      gloss: "gradually disappear or lose strength",
    },
  ],
  "carry on": [
    {
      partOfSpeech: "phrase",
      meanings: ["continuar", "seguir adelante"],
      gloss: "continue doing something despite difficulty",
    },
  ],
  "end up": [
    {
      partOfSpeech: "phrase",
      meanings: ["acabar", "terminar en"],
      gloss: "eventually reach a state or situation",
    },
  ],
  "find out": [
    {
      partOfSpeech: "phrase",
      meanings: ["descubrir", "enterarse"],
      gloss: "discover a fact or piece of information",
    },
  ],
  "point out": [
    {
      partOfSpeech: "phrase",
      meanings: ["señalar", "indicar"],
      gloss: "draw attention to a fact or detail",
    },
  ],
  "work out": [
    {
      partOfSpeech: "phrase",
      meanings: ["funcionar", "resolver", "entrenar"],
      gloss: "succeed, solve a problem, or exercise",
    },
  ],
  "show up": [
    {
      partOfSpeech: "phrase",
      meanings: ["aparecer", "presentarse"],
      gloss: "arrive or become visible",
    },
  ],
  "bring up": [
    {
      partOfSpeech: "phrase",
      meanings: ["mencionar", "sacar un tema", "criar"],
      gloss: "mention a topic or raise a child",
    },
  ],
  "cut off": [
    {
      partOfSpeech: "phrase",
      meanings: ["cortar", "interrumpir", "aislar"],
      gloss: "interrupt, disconnect, or isolate",
    },
  ],
  "put off": [
    {
      partOfSpeech: "phrase",
      meanings: ["posponer", "desanimar"],
      gloss: "postpone or discourage",
    },
  ],
  "fall apart": [
    {
      partOfSpeech: "phrase",
      meanings: ["desmoronarse", "caerse a pedazos"],
      gloss: "break into pieces or collapse emotionally",
    },
  ],
  "get away": [
    {
      partOfSpeech: "phrase",
      meanings: ["escapar", "alejarse"],
      gloss: "escape or leave a place",
    },
  ],
  "let go": [
    {
      partOfSpeech: "phrase",
      meanings: ["soltar", "dejar ir"],
      gloss: "release grip or stop holding onto something",
    },
  ],
  "hold on": [
    {
      partOfSpeech: "phrase",
      meanings: ["esperar", "agarrarse", "resistir"],
      gloss: "wait briefly or grip tightly",
    },
  ],
  "run out": [
    {
      partOfSpeech: "phrase",
      meanings: ["quedarse sin", "agotarse"],
      gloss: "use up the entire supply",
    },
  ],
  "watch out": [
    {
      partOfSpeech: "phrase",
      meanings: ["tener cuidado", "estar atento"],
      gloss: "be careful of danger",
    },
  ],
  "pass out": [
    {
      partOfSpeech: "phrase",
      meanings: ["desmayarse", "repartir"],
      gloss: "lose consciousness or distribute",
    },
  ],
  "wear off": [
    {
      partOfSpeech: "phrase",
      meanings: ["desaparecer el efecto", "disiparse"],
      gloss: "gradually lose effect or intensity",
    },
  ],
  "calm down": [
    {
      partOfSpeech: "phrase",
      meanings: ["calmarse", "tranquilizarse"],
      gloss: "become less agitated or angry",
    },
  ],
  "lash out": [
    {
      partOfSpeech: "phrase",
      meanings: ["arremeter", "atacar verbal o físicamente"],
      gloss: "strike or criticize suddenly in anger",
    },
  ],
  "catch up": [
    {
      partOfSpeech: "phrase",
      meanings: ["alcanzar", "ponerse al día"],
      gloss: "reach the same level or position",
    },
  ],
  "back down": [
    {
      partOfSpeech: "phrase",
      meanings: ["ceder", "echarse atrás"],
      gloss: "withdraw a claim or yield in conflict",
    },
  ],
  "pull off": [
    {
      partOfSpeech: "phrase",
      meanings: ["lograr algo difícil", "salirse con la suya"],
      gloss: "succeed in doing something difficult",
    },
  ],
  "snap out": [
    {
      partOfSpeech: "phrase",
      meanings: ["reaccionar", "salir de un estado mental"],
      gloss: "recover quickly from shock or gloom",
    },
  ],
  "turn out": [
    {
      partOfSpeech: "phrase",
      meanings: ["resultar", "salir", "apagar"],
      gloss: "prove to be the case or develop in a particular way",
    },
  ],
  "take over": [
    {
      partOfSpeech: "phrase",
      meanings: ["tomar el control", "relevar"],
      gloss: "assume control or responsibility",
    },
  ],
  "break down": [
    {
      partOfSpeech: "phrase",
      meanings: ["averiarse", "derrumbarse", "desglosar"],
      gloss: "stop working, collapse emotionally, or analyze",
    },
  ],
  "give in": [
    {
      partOfSpeech: "phrase",
      meanings: ["ceder", "rendirse"],
      gloss: "yield to pressure or admit defeat",
    },
  ],
  "look forward to": [
    {
      partOfSpeech: "phrase",
      meanings: ["esperar con ilusión", "tener ganas de"],
      gloss: "anticipate something with pleasure",
    },
  ],
};

const IRREGULAR_VERBS: Record<string, string> = {
  am: "be",
  is: "be",
  are: "be",
  was: "be",
  were: "be",
  been: "be",
  being: "be",
  arose: "arise",
  arisen: "arise",
  awoke: "awake",
  awoken: "awake",
  bore: "bear",
  borne: "bear",
  born: "bear",
  beaten: "beat",
  became: "become",
  began: "begin",
  begun: "begin",
  bent: "bend",
  bound: "bind",
  bit: "bite",
  bitten: "bite",
  bled: "bleed",
  blew: "blow",
  blown: "blow",
  broke: "break",
  broken: "break",
  bred: "breed",
  brought: "bring",
  built: "build",
  burnt: "burn",
  bought: "buy",
  caught: "catch",
  chose: "choose",
  chosen: "choose",
  clung: "cling",
  came: "come",
  crept: "creep",
  dealt: "deal",
  dug: "dig",
  did: "do",
  done: "do",
  does: "do",
  drew: "draw",
  drawn: "draw",
  dreamt: "dream",
  drank: "drink",
  drunk: "drink",
  drove: "drive",
  driven: "drive",
  ate: "eat",
  eaten: "eat",
  fell: "fall",
  fallen: "fall",
  fed: "feed",
  felt: "feel",
  fought: "fight",
  found: "find",
  fled: "flee",
  flung: "fling",
  flew: "fly",
  flown: "fly",
  forbade: "forbid",
  forbidden: "forbid",
  forgot: "forget",
  forgotten: "forget",
  forgave: "forgive",
  forgiven: "forgive",
  froze: "freeze",
  frozen: "freeze",
  got: "get",
  gotten: "get",
  gave: "give",
  given: "give",
  went: "go",
  gone: "go",
  goes: "go",
  grew: "grow",
  grown: "grow",
  hung: "hang",
  had: "have",
  has: "have",
  heard: "hear",
  hid: "hide",
  hidden: "hide",
  held: "hold",
  kept: "keep",
  knelt: "kneel",
  knew: "know",
  known: "know",
  laid: "lay",
  led: "lead",
  leapt: "leap",
  learnt: "learn",
  left: "leave",
  lent: "lend",
  lay: "lie",
  lain: "lie",
  lit: "light",
  lost: "lose",
  made: "make",
  meant: "mean",
  met: "meet",
  overcame: "overcome",
  paid: "pay",
  proven: "prove",
  rode: "ride",
  ridden: "ride",
  rang: "ring",
  rung: "ring",
  rose: "rise",
  risen: "rise",
  ran: "run",
  said: "say",
  saw: "see",
  seen: "see",
  sought: "seek",
  sold: "sell",
  sent: "send",
  shook: "shake",
  shaken: "shake",
  shone: "shine",
  shot: "shoot",
  shown: "show",
  shrank: "shrink",
  shrunk: "shrink",
  sang: "sing",
  sung: "sing",
  sank: "sink",
  sunk: "sink",
  sat: "sit",
  slept: "sleep",
  slid: "slide",
  slung: "sling",
  slit: "slit",
  smelt: "smell",
  spoke: "speak",
  spoken: "speak",
  sped: "speed",
  spent: "spend",
  spilt: "spill",
  spun: "spin",
  spat: "spit",
  spoilt: "spoil",
  sprang: "spring",
  sprung: "spring",
  stood: "stand",
  stole: "steal",
  stolen: "steal",
  stuck: "stick",
  stung: "sting",
  stank: "stink",
  stunk: "stink",
  strode: "stride",
  stridden: "stride",
  struck: "strike",
  stricken: "strike",
  strung: "string",
  strove: "strive",
  striven: "strive",
  swore: "swear",
  sworn: "swear",
  swept: "sweep",
  swam: "swim",
  swum: "swim",
  swung: "swing",
  took: "take",
  taken: "take",
  taught: "teach",
  tore: "tear",
  torn: "tear",
  told: "tell",
  thought: "think",
  threw: "throw",
  thrown: "throw",
  trod: "tread",
  trodden: "tread",
  understood: "understand",
  undertook: "undertake",
  undertaken: "undertake",
  woke: "wake",
  woken: "wake",
  wore: "wear",
  worn: "wear",
  wove: "weave",
  woven: "weave",
  wept: "weep",
  won: "win",
  wound: "wind",
  withdrew: "withdraw",
  withdrawn: "withdraw",
  withstood: "withstand",
  wrung: "wring",
  wrote: "write",
  written: "write",
};

const IRREGULAR_NOUNS: Record<string, string> = {
  children: "child",
  men: "man",
  women: "woman",
  people: "person",
  feet: "foot",
  teeth: "tooth",
  geese: "goose",
  mice: "mouse",
  lice: "louse",
  oxen: "ox",
  wolves: "wolf",
  knives: "knife",
  wives: "wife",
  lives: "life",
  leaves: "leaf",
  thieves: "thief",
  halves: "half",
  shelves: "shelf",
  calves: "calf",
  loaves: "loaf",
  sheaves: "sheaf",
  elves: "elf",
  dwarves: "dwarf",
  scarves: "scarf",
  crises: "crisis",
  analyses: "analysis",
  bases: "basis",
  theses: "thesis",
  diagnoses: "diagnosis",
  phenomena: "phenomenon",
  criteria: "criterion",
  alumni: "alumnus",
  fungi: "fungus",
  nuclei: "nucleus",
  syllabi: "syllabus",
  radii: "radius",
  stimuli: "stimulus",
  cacti: "cactus",
  indices: "index",
  appendices: "appendix",
  matrices: "matrix",
  vertices: "vertex",
};

const IRREGULAR_ADJ: Record<string, string> = {
  better: "good",
  best: "good",
  worse: "bad",
  worst: "bad",
  farther: "far",
  farthest: "far",
  further: "far",
  furthest: "far",
  elder: "old",
  eldest: "old",
};

const CONTRACTION_BASE: Record<string, string> = {
  "don't": "do",
  "doesn't": "do",
  "didn't": "do",
  "can't": "can",
  "couldn't": "could",
  "won't": "will",
  "wouldn't": "would",
  "shouldn't": "should",
  "isn't": "be",
  "aren't": "be",
  "wasn't": "be",
  "weren't": "be",
  "haven't": "have",
  "hasn't": "have",
  "hadn't": "have",
  "mustn't": "must",
  "mightn't": "might",
  "needn't": "need",
  "shan't": "shall",
};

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

function contentStems(text: string): Set<string> {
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

function scoreSenseInContext(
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

function mergeSenses(
  curated: DictionarySense[] | undefined,
  stored: DictionarySense[] | undefined,
) {
  const combined: DictionarySense[] = [];
  for (const list of [curated, stored]) {
    if (!list) continue;
    for (const sense of list) {
      const duplicate = combined.some(
        (existing) =>
          existing.partOfSpeech === sense.partOfSpeech &&
          existing.meanings[0]?.toLowerCase() ===
            sense.meanings[0]?.toLowerCase(),
      );
      if (!duplicate) combined.push(sense);
    }
  }
  return combined;
}

export async function resolveWordInContext(
  input: {
    form: string;
    sentence: string;
    targetStart: number;
    targetEnd: number;
    sentenceTranslation?: string | null;
  },
  store: DictionaryStore,
): Promise<ContextualDictionaryResult | undefined> {
  const form = input.form.trim();
  if (!form) return undefined;

  const isSingleWord = !form.includes(" ");
  const lemmaCandidates = candidateLemmas(form);
  const phraseCandidates = isSingleWord
    ? detectSentencePhrases(input.sentence, input.targetStart, input.targetEnd)
    : [];

  const queryKeys = new Set<string>();
  for (const c of lemmaCandidates) queryKeys.add(c.lemma);
  for (const p of phraseCandidates) {
    for (const k of p.normalizedKeys) queryKeys.add(k);
  }

  const fetched = await store.getMany([...queryKeys]);

  // Check if a contiguous phrasal expression containing the clicked word exists
  let matchedExpression: string | undefined;
  let matchedExpressionKey: string | undefined;
  for (const phrase of phraseCandidates) {
    for (const key of phrase.normalizedKeys) {
      const senses = mergeSenses(CURATED_SENSES[key], fetched.get(key));
      if (senses.length) {
        matchedExpression = phrase.rawPhrase;
        matchedExpressionKey = key;
        break;
      }
    }
    if (matchedExpression) break;
  }

  // Resolve the clicked form itself (exact or lemmatized)
  let matchedLemma = lemmaCandidates[0]?.lemma ?? lemmaKey(form);
  let matchedMorphPos: DictionaryPartOfSpeech[] | undefined;
  let senses: DictionarySense[] = [];

  for (const candidate of lemmaCandidates) {
    const found = mergeSenses(
      CURATED_SENSES[candidate.lemma],
      fetched.get(candidate.lemma),
    );
    if (found.length) {
      matchedLemma = candidate.lemma;
      matchedMorphPos = candidate.hintedPos;
      senses = found;
      break;
    }
  }

  // If single word wasn't found directly but belongs to a known phrasal expression, use the phrase
  if (!senses.length && matchedExpression && matchedExpressionKey) {
    matchedLemma = matchedExpressionKey;
    senses = mergeSenses(
      CURATED_SENSES[matchedExpressionKey],
      fetched.get(matchedExpressionKey),
    );
    matchedExpression = undefined;
  }

  if (!senses.length) return undefined;

  const posScores = inferContextualPos(
    input.sentence,
    input.targetStart,
    input.targetEnd,
    form,
  );
  // Remove the target word itself from sentence stems so we score against *surrounding* context
  const surroundingSentence =
    input.sentence.slice(0, Math.max(0, input.targetStart)) +
    " " +
    input.sentence.slice(Math.max(0, input.targetEnd));
  const sentenceStems = contentStems(surroundingSentence);

  const ranked = senses
    .map((sense, index) => ({
      sense,
      score: scoreSenseInContext(
        sense,
        sentenceStems,
        posScores,
        matchedMorphPos,
        index,
      ),
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.sense);

  const best = ranked[0];
  const meaning = best.meanings.slice(0, 2).join(", ").slice(0, 140);
  const gloss = (best.gloss || best.meanings.join("; ") || matchedLemma).slice(
    0,
    220,
  );

  // Collect distinct other Spanish meanings from remaining senses
  const seenMeanings = new Set(best.meanings.map((m) => m.toLowerCase()));
  const otherMeanings: string[] = [];
  for (const sense of ranked.slice(1)) {
    for (const candidateMeaning of sense.meanings) {
      const lower = candidateMeaning.toLowerCase();
      if (!seenMeanings.has(lower) && candidateMeaning.length <= 95) {
        seenMeanings.add(lower);
        otherMeanings.push(candidateMeaning);
        break;
      }
    }
    if (otherMeanings.length >= 3) break;
  }

  const translation = (
    input.sentenceTranslation?.trim() ||
    (best.gloss
      ? `Sentido en contexto: ${meaning} (${best.gloss}).`
      : `Sentido en contexto: ${meaning}.`)
  ).slice(0, 520);

  const resolution: ReaderResolution = {
    lemma: matchedLemma.slice(0, 100),
    partOfSpeech: best.partOfSpeech,
    meaning,
    gloss,
    translation,
    otherMeanings,
    ...(matchedExpression &&
    matchedExpression.includes(" ") &&
    matchedExpression.length <= 90 &&
    input.sentence.includes(matchedExpression)
      ? { expression: matchedExpression }
      : {}),
  };

  const phonetics = resolveWordPhonetics({
    word: form,
    lemma: resolution.lemma,
    partOfSpeech: resolution.partOfSpeech,
    gloss: resolution.gloss,
    evidenceText: input.sentence,
    accent: "en-US",
  });
  const ipa =
    phonetics.origin !== "unavailable" && phonetics.ipa !== "No disponible"
      ? phonetics.ipa
      : undefined;

  return {
    resolution,
    ipa,
    allSenses: ranked.slice(0, 6),
  };
}

/**
 * Builds a valid prepared deck entry from a dictionary resolution so learners
 * can compile decks and generate Kokoro audio + licensed images even without
 * an external LLM agent connected.
 */
export function buildDictionaryPreparedEntry(input: {
  form: string;
  quote: string;
  resolution: ReaderResolution;
  meaning?: string;
}) {
  const { resolution, form, quote } = input;
  const spanishMeaning = (input.meaning ?? resolution.meaning).slice(0, 140);
  const concrete =
    resolution.partOfSpeech === "noun" &&
    !/\b(feeling|emotion|idea|concept|state|quality|act of|process|condition)\b/i.test(
      resolution.gloss,
    );
  const exampleTarget = resolution.lemma;
  const templates: Record<DictionaryPartOfSpeech, [string, string]> = {
    noun: [
      `In this chapter, the word "${exampleTarget}" refers to ${resolution.gloss.slice(0, 120)}.`,
      `En este capítulo, «${exampleTarget}» significa «${spanishMeaning}».`,
    ],
    verb: [
      `Remember how "${exampleTarget}" is used to mean ${resolution.gloss.slice(0, 120)}.`,
      `Recuerda que «${exampleTarget}» significa «${spanishMeaning}» en este contexto.`,
    ],
    adjective: [
      `Notice how "${exampleTarget}" describes something as ${resolution.gloss.slice(0, 110)}.`,
      `Fíjate en cómo «${exampleTarget}» describe «${spanishMeaning}».`,
    ],
    adverb: [
      `The adverb "${exampleTarget}" expresses ${resolution.gloss.slice(0, 120)}.`,
      `El adverbio «${exampleTarget}» expresa «${spanishMeaning}».`,
    ],
    phrase: [
      `The expression "${exampleTarget}" means ${resolution.gloss.slice(0, 120)}.`,
      `La expresión «${exampleTarget}» significa «${spanishMeaning}».`,
    ],
    other: [
      `Here "${exampleTarget}" carries the sense of ${resolution.gloss.slice(0, 120)}.`,
      `Aquí «${exampleTarget}» tiene el sentido de «${spanishMeaning}».`,
    ],
  };
  const [initialExample, spanishExample] = templates[resolution.partOfSpeech];
  const example =
    initialExample.trim().toLowerCase() === quote.trim().toLowerCase()
      ? `Study note: "${form}" (${exampleTarget}) — ${resolution.gloss.slice(0, 120)}.`
      : initialExample;
  return {
    partOfSpeech: resolution.partOfSpeech,
    gloss: resolution.gloss.slice(0, 220),
    example: example.slice(0, 240),
    difficulty: "medium" as const,
    cefr: "unknown" as const,
    register: "neutral" as const,
    pronunciationVariant: 1,
    visualStrategy: concrete ? ("search" as const) : ("none" as const),
    concept: `${resolution.lemma}: ${resolution.gloss}`.slice(0, 160),
    visualDescription: concrete
      ? `${resolution.lemma} (${resolution.gloss})`.slice(0, 220)
      : "",
    visualQuery: concrete ? resolution.lemma.slice(0, 100) : "",
    confidence: 0.78,
    suitability: "recommended" as const,
    spanishMeaning,
    spanishOriginal: resolution.translation.slice(0, 520),
    spanishExample: spanishExample.slice(0, 260),
  };
}
