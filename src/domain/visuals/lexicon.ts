export type VisualStrategy = "search" | "generate" | "none";
export type VisualOutcome =
  | "retrieved"
  | "generated"
  | "reused"
  | "pending"
  | "rejected"
  | "omitted"
  | "fallback_retrieved";

export function sharesVisualSubject(lemma: string, text: string) {
  const subject = lemma.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  return (
    subject.length > 0 &&
    subject.every(
      (word) =>
        words.has(word) || words.has(word + "s") || words.has(word + "es"),
    )
  );
}

export const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "on",
  "at",
  "to",
  "for",
  "with",
  "by",
  "from",
  "into",
  "and",
  "or",
  "is",
  "are",
  "was",
  "were",
  "be",
  "image",
  "photo",
  "picture",
  "illustration",
  "drawing",
  "painting",
  "showing",
  "file",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "wikimedia",
  "commons",
  "person",
  "people",
  "someone",
  "something",
  "thing",
  "scene",
  "moment",
  "action",
  "filetype",
  "bitmap",
]);

export const NOISE_AND_SAFETY_BLOCKLIST = [
  "mein kampf",
  "hitler",
  "nazi",
  "swastika",
  "nsfw",
  "porn",
  "erotic",
  "nude",
  "naked",
  "blow job",
  "sex",
  "book cover",
  "title page",
  "frontispiece",
  "coat of arms",
  "map of",
  "flag of",
  "signature of",
  "grave of",
  "tombstone",
  "barcode",
  "wikimedia logo",
  "exhaust pipe",
  "aspirator",
  "adidas",
  "sneaker",
  "sneaks",
  "plant",
  "botanical",
  "wildflower",
  "drawing of design",
  "drawing of a ",
  "geograph.org.uk",
  "diagram",
  "flowchart",
  "schematic",
  "infographic",
  "spiral of silence",
  "potw",
  "jwst",
  "hubble",
  "galaxy",
  "nebula",
  "thamzing",
  "panchen lama",
  "dalai lama",
  "struggle session",
  "cultural revolution",
];

export const CONCRETE_SEARCH_WORDS = new Set([
  "house",
  "street",
  "cat",
  "dog",
  "apple",
  "telescope",
  "sword",
  "door",
  "mountain",
  "gate",
  "hinge",
  "hinges",
  "rust",
  "rusted",
  "lantern",
  "scabbard",
  "map",
  "watchtower",
  "shelf",
  "shelves",
  "bridge",
  "forest",
  "river",
  "book",
  "key",
  "window",
  "castle",
  "fox",
  "bread",
  "doctor",
  "car",
  "train",
  "tree",
  "flower",
  "warehouse",
]);

export const GENERATE_PRIORITY_WORDS = new Set([
  "keep",
  "kept",
  "hesitate",
  "hesitated",
  "whisper",
  "whispered",
  "struggle",
  "struggled",
  "overwhelmed",
  "regret",
  "give up",
  "gave up",
  "sneak",
  "snuck",
  "freedom",
  "accidentally",
  "peer",
  "peered",
  "peering",
  "refuse",
  "refusing",
  "shortage",
  "deadline",
  "objection",
  "surveillance",
]);

export const FUNCTION_OMIT_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "if",
  "then",
  "than",
  "yet",
  "nor",
  "so",
  "because",
  "although",
  "though",
  "however",
  "therefore",
]);

export function stemToken(token: string) {
  if (token.length <= 4) return token;
  const stripped = token.replace(
    /(ations?|tions?|ments?|ness|ings?|ers?|ed|es|s|ly|ate|ion)$/,
    "",
  );
  return stripped.length >= 4 ? stripped : token.slice(0, 4);
}

export function extractTokens(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return [...new Set(matches.filter((word) => !STOP_WORDS.has(word)))];
}
