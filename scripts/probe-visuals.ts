import { resolveVisual } from "../src/domain/visuals.ts";
import { commonsSearch } from "../src/providers/commons.ts";
import { openverseSearch } from "../src/providers/openverse.ts";
import { wikipediaImageSearch } from "../src/providers/wikipedia.ts";
import { cacheImage } from "../src/storage/media.ts";

const testCases = [
  {
    lemma: "telescope",
    gloss: "optical instrument for viewing distant objects",
    direction: {
      senseId: "en:telescope:optical",
      concept: "An optical astronomical telescope pointed toward the sky",
      searchQuery: "astronomical telescope",
      alternatives: ["observatory telescope", "refractor telescope"],
      sceneKeywords: ["telescope", "observatory", "lens", "astronomy"],
      avoidTerms: ["diagram", "logo"],
      generationPrompt: "A brass or modern optical telescope on a tripod",
      relevanceCriteria: ["Shows an actual telescope instrument"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "whisper",
    gloss: "speak very softly into someone's ear",
    direction: {
      senseId: "en:whisper:speak-softly",
      concept:
        "Someone leaning close to whisper softly into another person's ear",
      searchQuery: "whispering ear secret",
      alternatives: ["whisper ear", "person whispering"],
      sceneKeywords: ["whisper", "whispering", "ear", "secret"],
      avoidTerms: ["asmr", "grass", "pdf", "book"],
      generationPrompt:
        "A person cupping a hand near another person's ear to whisper",
      relevanceCriteria: ["Shows a person whispering near an ear"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "hesitate",
    gloss: "pause before acting because of uncertainty",
    direction: {
      senseId: "en:hesitate:pause-uncertain",
      concept: "A person pausing in doubt between two choices",
      searchQuery: "hesitating person",
      alternatives: ["hesitation painting", "person hesitant uncertain"],
      sceneKeywords: [
        "hesitate",
        "hesitating",
        "hesitation",
        "doubt",
        "uncertain",
      ],
      avoidTerms: ["gryphon", "blow", "nsfw"],
      generationPrompt:
        "A person pausing with an uncertain expression at a doorway",
      relevanceCriteria: ["Depicts hesitation or uncertainty between choices"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "overwhelmed",
    gloss: "feeling unable to cope due to excessive stress or emotion",
    direction: {
      senseId: "en:overwhelmed:emotionally-swamped",
      concept:
        "A stressed person holding their head in their hands, overwhelmed",
      searchQuery: "psychological stress headache",
      alternatives: ["overwhelmed stressed", "person stressed head hands"],
      sceneKeywords: [
        "overwhelmed",
        "stress",
        "stressed",
        "headache",
        "anxiety",
      ],
      avoidTerms: ["flood", "deployment"],
      generationPrompt:
        "A person sitting with head in hands feeling overwhelmed",
      relevanceCriteria: ["Shows human stress or emotional overload"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "struggle",
    gloss: "make forceful effort against difficulty or an opponent",
    direction: {
      senseId: "en:struggle:effort-conflict",
      concept: "Two people or athletes struggling intensely against resistance",
      searchQuery: "wrestlers grappling",
      alternatives: ["tug of war effort", "climbing steep struggle"],
      sceneKeywords: ["struggle", "grappling", "wrestling", "tug", "effort"],
      avoidTerms: ["mein kampf", "hitler", "class struggle", "thamzing"],
      generationPrompt:
        "A person pushing forward against resistance with visible effort",
      relevanceCriteria: [
        "Shows physical or intense effort against resistance",
      ],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "sneak",
    gloss: "move quietly and secretly so as not to be noticed",
    direction: {
      senseId: "en:sneak:move-secretly",
      concept:
        "A person creeping quietly on tiptoe or peeking carefully without being seen",
      searchQuery: "sneaking tiptoe",
      alternatives: ["person peeking hiding", "creeping quietly"],
      sceneKeywords: ["sneak", "sneaking", "tiptoe", "creep", "peeking"],
      avoidTerms: ["adidas", "sneaker", "sneaks", "shoe", "nightclub"],
      generationPrompt: "A figure tiptoeing quietly along a shadowed hallway",
      relevanceCriteria: ["Shows stealthy movement or hiding"],
      suitability: "optional" as const,
    },
  },
  {
    lemma: "draw",
    gloss: "pull a weapon out of its sheath",
    direction: {
      senseId: "en:draw:unsheathe",
      concept: "A person pulling a sword out of its scabbard",
      searchQuery: "unsheathing sword",
      alternatives: ["infantryman drawing sword", "drawing sword scabbard"],
      sceneKeywords: ["sword", "scabbard", "unsheathing", "drawing", "blade"],
      avoidTerms: ["pencil", "sketch", "crayon", "paintbrush", "design for"],
      generationPrompt:
        "Two hands pulling a steel blade halfway out of a leather scabbard",
      relevanceCriteria: ["Shows a sword being drawn from a scabbard"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "give up",
    gloss: "stop trying or surrender",
    direction: {
      senseId: "en:give-up:surrender",
      concept: "Raising a white flag in surrender or stepping back in defeat",
      searchQuery: "white flag surrender",
      alternatives: ["surrender flag", "exhausted giving up"],
      sceneKeywords: ["surrender", "white flag", "give up", "resign"],
      avoidTerms: ["exhaust pipe", "motorcycle", "church", "clock"],
      generationPrompt:
        "A person raising a white flag or lowering their arms in surrender",
      relevanceCriteria: ["Clearly represents surrendering or giving up"],
      suitability: "optional" as const,
    },
  },
];

for (const tc of testCases) {
  const signal = AbortSignal.timeout(30_000);
  const res = await resolveVisual(tc.direction, {
    searches: [wikipediaImageSearch, commonsSearch, openverseSearch],
    context: { lemma: tc.lemma, gloss: tc.gloss },
    signal,
  });
  let cached = false;
  if (res.status === "attached") {
    cached = Boolean(
      await cacheImage(res.asset, signal).catch(() => undefined),
    );
  }
  console.log(
    `${tc.lemma} => ${res.status} (cached=${cached}, candidates=${res.candidates.length})`,
    res.status === "attached"
      ? `| ${res.asset.source} | ${res.asset.license} | ${res.asset.title} | ${res.asset.imageUrl}`
      : `| top=${res.candidates[0]?.title ?? "none"}`,
  );
}
