import type { DeckInput } from "../../src/domain/decks.ts";
import type { LanguageModelProvider } from "../../src/domain/providers.ts";
export function lanternReplay(): LanguageModelProvider {
  return {
    id: "fixture-lantern-replay",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "local",
    combinedLearning: true,
    async generate({ outputSchema }) {
      const props = outputSchema.properties as Record<string, unknown>;
      if ("candidates" in props) {
        return {
          candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
        };
      }
      return {
        entries: [
          {
            candidate: 1,
            partOfSpeech: "noun",
            gloss: "portable lamp with a protective case",
            example: "A brass lantern lit the narrow alley.",
            difficulty: "medium",
            cefr: "B2",
            register: "neutral",
            pronunciationVariant: 1,
            visualStrategy: "none",
            concept: "",
            visualDescription: "",
            visualQuery: "",
            difficultyNote: undefined,
            confidence: 0.9,
            suitability: "omit",
            spanishMeaning: "linterna",
            spanishOriginal:
              "Observó la linterna de latón brillar suavemente sobre la puerta.",
            spanishExample:
              "Una linterna de latón iluminaba el callejón estrecho.",
          },
        ],
      };
    },
  };
}

export function lanternInput(
  text = "She watched the brass lantern gleam softly above the gate.",
): DeckInput {
  return {
    requestId: crypto.randomUUID(),
    title: "Lantern replay",
    level: "B2",
    maxCards: 1,
    source: { kind: "text", text },
    voice: "af_heart",
    speed: 1,
  };
}
