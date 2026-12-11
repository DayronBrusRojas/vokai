import {
  classifyVisualStrategy,
  resolveVisual,
} from "../src/domain/visuals.ts";
import { getImageSearchProviders } from "../src/providers/registry.ts";
import { cacheImage } from "../src/storage/media.ts";

const testCases = [
  {
    lemma: "telescope",
    pos: "noun",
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
    lemma: "sword",
    pos: "noun",
    gloss: "bladed weapon with a hilt and metal blade",
    direction: {
      senseId: "en:sword:weapon",
      concept: "A historical steel sword with hilt and blade",
      searchQuery: "medieval steel sword",
      alternatives: ["steel sword blade"],
      sceneKeywords: ["sword", "blade", "steel"],
      avoidTerms: ["logo", "diagram"],
      generationPrompt: "Simple clean illustration of a sword",
      relevanceCriteria: ["Shows a steel sword"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "keep",
    pos: "verb",
    gloss: "preserve or protect something valuable safely",
    direction: {
      senseId: "en:keep:preserve-valuable",
      concept: "A person guarding or carefully holding a precious keepsake",
      visualDescription: "Hands protecting a treasured keepsake safely",
      searchQuery: "hands holding keepsake safely",
      alternatives: ["guarding precious box"],
      sceneKeywords: ["keep", "protecting", "keepsake", "holding"],
      requiredVisualElements: ["hands", "holding"],
      avoidTerms: ["watchtower", "card", "fortress"],
      forbiddenAssociations: ["watchtower", "playing card"],
      generationPrompt:
        "Clear simple illustration of a person carefully holding a precious keepsake box to keep it safe",
      relevanceCriteria: ["Shows keeping or protecting an item"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "whisper",
    pos: "verb",
    gloss: "speak very softly into someone's ear",
    direction: {
      senseId: "en:whisper:speak-softly",
      concept:
        "Someone leaning close to whisper softly into another person's ear",
      visualDescription: "A person whispering softly into another ear",
      searchQuery: "whispering ear secret",
      alternatives: ["whisper ear", "person whispering"],
      sceneKeywords: ["whisper", "whispering", "ear", "secret"],
      requiredVisualElements: ["whisper", "ear"],
      avoidTerms: ["asmr", "grass", "pdf", "book"],
      generationPrompt:
        "A person cupping a hand near another person's ear to whisper",
      relevanceCriteria: ["Shows a person whispering near an ear"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "hesitate",
    pos: "verb",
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
      requiredVisualElements: ["hesitation"],
      avoidTerms: ["gryphon", "blow", "nsfw"],
      generationPrompt:
        "A person pausing with an uncertain expression at a doorway",
      relevanceCriteria: ["Depicts hesitation or uncertainty between choices"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "overwhelmed",
    pos: "adjective",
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
      requiredVisualElements: ["stress", "headache"],
      avoidTerms: ["flood", "deployment"],
      generationPrompt:
        "A person sitting with head in hands feeling overwhelmed",
      relevanceCriteria: ["Shows human stress or emotional overload"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "struggle",
    pos: "verb",
    gloss: "make forceful effort against difficulty or an opponent",
    direction: {
      senseId: "en:struggle:effort-conflict",
      concept: "Two people or athletes struggling intensely against resistance",
      searchQuery: "wrestlers grappling",
      alternatives: ["tug of war effort", "climbing steep struggle"],
      sceneKeywords: ["struggle", "grappling", "wrestling", "tug", "effort"],
      requiredVisualElements: ["wrestling"],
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
    pos: "verb",
    gloss: "move quietly and secretly so as not to be noticed",
    direction: {
      senseId: "en:sneak:move-secretly",
      concept:
        "A person creeping quietly on tiptoe or peeking carefully without being seen",
      searchQuery: "sneaking tiptoe",
      alternatives: ["person peeking hiding", "creeping quietly"],
      sceneKeywords: ["sneak", "sneaking", "tiptoe", "creep", "peeking"],
      requiredVisualElements: ["tiptoe", "sneaking"],
      avoidTerms: ["adidas", "sneaker", "sneaks", "shoe", "nightclub"],
      generationPrompt: "A figure tiptoeing quietly along a shadowed hallway",
      relevanceCriteria: ["Shows stealthy movement or hiding"],
      suitability: "optional" as const,
    },
  },
  {
    lemma: "draw",
    pos: "verb",
    gloss: "pull a weapon out of its sheath",
    direction: {
      senseId: "en:draw:unsheathe",
      concept: "A person pulling a sword out of its scabbard",
      searchQuery: "unsheathing sword",
      alternatives: ["infantryman drawing sword", "drawing sword scabbard"],
      sceneKeywords: ["sword", "scabbard", "unsheathing", "drawing", "blade"],
      requiredVisualElements: ["sword", "drawing"],
      avoidTerms: ["pencil", "sketch", "crayon", "paintbrush", "design for"],
      generationPrompt:
        "Two hands pulling a steel blade halfway out of a leather scabbard",
      relevanceCriteria: ["Shows a sword being drawn from a scabbard"],
      suitability: "recommended" as const,
    },
  },
  {
    lemma: "give up",
    pos: "phrase",
    gloss: "stop trying or surrender",
    direction: {
      senseId: "en:give-up:surrender",
      concept: "Raising a white flag in surrender or stepping back in defeat",
      searchQuery: "white flag surrender",
      alternatives: ["surrender flag", "exhausted giving up"],
      sceneKeywords: ["surrender", "white flag", "give up", "resign"],
      requiredVisualElements: ["surrender"],
      avoidTerms: ["exhaust pipe", "motorcycle", "church", "clock"],
      generationPrompt:
        "A person raising a white flag or lowering their arms in surrender",
      relevanceCriteria: ["Clearly represents surrendering or giving up"],
      suitability: "optional" as const,
    },
  },
];

const searchProviders = getImageSearchProviders();

for (const tc of testCases) {
  const signal = AbortSignal.timeout(30_000);
  const strategy = classifyVisualStrategy({
    lemma: tc.lemma,
    partOfSpeech: tc.pos,
    gloss: tc.gloss,
    concept: tc.direction.concept,
    suitability: tc.direction.suitability,
  });
  const res = await resolveVisual(
    { ...tc.direction, visualStrategy: strategy.strategy },
    {
      searches: searchProviders,
      context: { lemma: tc.lemma, gloss: tc.gloss },
      signal,
    },
  );
  let cached = false;
  if (res.status === "attached") {
    cached = Boolean(
      await cacheImage(res.asset, signal).catch(() => undefined),
    );
  }
  console.log(
    `${tc.lemma} [strategy=${strategy.strategy}] => ${res.status} (${res.outcome}, cached=${cached}, candidates=${res.candidates.length})`,
    res.status === "attached"
      ? `| ${res.asset.source} | ${res.asset.license} | ${res.asset.title}`
      : `| ${res.reason}`,
  );
}
