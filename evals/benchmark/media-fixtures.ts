import type {
  ImageAsset,
  VisualDirection,
} from "../../src/domain/contracts.ts";

export type VisualCase = {
  id: string;
  direction: VisualDirection;
  lemma: string;
  gloss: string;
  candidates: ImageAsset[];
  expected: "attach" | "no-image";
  note: string;
};

const retrieved = (
  title: string,
  description: string,
  sourceUrl: string,
  license: string,
  creator: string,
): ImageAsset => ({
  source: "commons",
  sourceUrl,
  imageUrl: "https://assets.example.invalid/fixture.webp",
  title,
  description,
  creator,
  license,
  licenseUrl: "https://licenses.example.invalid/fixture",
  retrievedAt: "2026-01-01T00:00:00.000Z",
  width: 640,
  height: 480,
});

const direction = (
  senseId: string,
  query: string,
  suitability: VisualDirection["suitability"] = "recommended",
): VisualDirection => ({
  senseId,
  visualStrategy: "search",
  targetConcept: "a brass lantern used to light a dark alley",
  visualDescription: "A portable brass lamp lighting a narrow alley",
  concept: "portable brass lantern",
  searchQuery: query,
  searchQueries: ["brass lantern alley", "antique lamp"],
  alternatives: ["portable lamp"],
  sceneKeywords: ["brass lantern", "alley"],
  requiredVisualElements: ["lantern"],
  forbiddenAssociations: ["book cover"],
  generationPrompt: "A brass lantern lighting a narrow alley",
  relevanceCriteria: ["The image depicts a portable lamp"],
  suitability,
});

export const visualCases: VisualCase[] = [
  {
    id: "concrete-license-provenance",
    direction: direction("en:lantern:portable-lamp", "brass lantern alley"),
    lemma: "lantern",
    gloss: "portable lamp",
    candidates: [
      retrieved(
        "Brass lantern lighting a narrow alley",
        "A portable lantern in use",
        "https://commons.wikimedia.org/wiki/File:Fixture_Lantern",
        "CC0 1.0",
        "Fixture author",
      ),
    ],
    expected: "attach",
    note: "Attach only when title relevance and source, creator, licence and licence URL are present.",
  },
  {
    id: "polysemy-wrong-sense",
    direction: {
      ...direction("en:crane:bird", "crane bird wetlands"),
      targetConcept: "a long-legged wading bird",
      concept: "crane bird",
      searchQuery: "crane bird wetlands",
      searchQueries: ["crane bird wetlands"],
      requiredVisualElements: ["bird"],
      forbiddenAssociations: ["construction crane"],
    },
    lemma: "crane",
    gloss: "a long-legged wading bird",
    candidates: [
      retrieved(
        "Construction crane at a building site",
        "A tower crane lifts steel beams",
        "https://commons.wikimedia.org/wiki/File:Fixture_Construction_Crane",
        "CC BY 4.0",
        "Fixture author",
      ),
    ],
    expected: "no-image",
    note: "Reject an image whose title contradicts the selected bird sense.",
  },
  {
    id: "weak-query-boundary",
    direction: direction(
      "en:lantern:portable-lamp",
      "brass lantern alley",
      "optional",
    ),
    lemma: "lantern",
    gloss: "portable lamp",
    candidates: [
      retrieved(
        "Old alley at night",
        "A street photographed after sunset",
        "https://commons.wikimedia.org/wiki/File:Fixture_Weak_Alley",
        "CC BY-SA 4.0",
        "Fixture author",
      ),
    ],
    expected: "no-image",
    note: "A vague scene hit does not meet optional visual selection thresholds.",
  },
  {
    id: "missing-rights-provenance",
    direction: direction("en:lantern:portable-lamp", "brass lantern alley"),
    lemma: "lantern",
    gloss: "portable lamp",
    candidates: [
      {
        ...retrieved(
          "Brass lantern lighting a narrow alley",
          "A portable lantern in use",
          "https://commons.wikimedia.org/wiki/File:Fixture_No_License",
          "",
          "",
        ),
        licenseUrl: undefined,
      },
    ],
    expected: "no-image",
    note: "Reject a relevant candidate if any required attribution field is absent.",
  },
];

export const pronunciationCases = [
  {
    id: "read-past",
    word: "read",
    sentence: "I read the letter yesterday.",
    partOfSpeech: "verb",
    gloss: "looked at written words",
    expectedIpa: "/ˈrɛd/",
  },
  {
    id: "read-present",
    word: "read",
    sentence: "I read the letter every morning.",
    partOfSpeech: "verb",
    gloss: "look at written words",
    expectedIpa: "/ˈriːd/",
  },
  {
    id: "record-noun",
    word: "record",
    sentence: "She played the record again.",
    partOfSpeech: "noun",
    gloss: "a stored music recording",
    expectedIpa: "/ˈrɛ.kərd/",
  },
  {
    id: "record-verb",
    word: "record",
    sentence: "They record each lesson.",
    partOfSpeech: "verb",
    gloss: "capture audio",
    expectedIpa: "/rə.ˈkɔrd/",
  },
];
