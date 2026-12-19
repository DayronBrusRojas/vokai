import assert from "node:assert/strict";
import test from "node:test";
import {
  candidateKey,
  type DocumentCandidate,
} from "../src/domain/document.ts";
import type { LanguageModelProvider } from "../src/domain/providers.ts";
import { normalizePassage } from "../src/domain/stages.ts";
import { generateDeck } from "../src/workflow/generate.ts";

function fakeProvider(
  respond: (input: {
    instructions: string;
    data: unknown;
    outputSchema: Record<string, unknown>;
  }) => unknown,
  combinedLearning = true,
): LanguageModelProvider {
  return {
    id: combinedLearning ? "fake-combined" : "fake-separate",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "local",
    combinedLearning,
    async generate(input) {
      return respond(input);
    },
  };
}

function baseDeckInput(text: string, maxCards = 4) {
  return {
    requestId: crypto.randomUUID(),
    title: "H01 Regression",
    level: "B2" as const,
    maxCards,
    source: { kind: "text" as const, text },
    voice: "af_heart" as const,
    speed: 1,
  };
}

function baseMeaning(overrides: Record<string, unknown>) {
  return {
    candidate: 1,
    partOfSpeech: "noun",
    gloss: "default gloss",
    example: "They saw the lantern from the hill.",
    difficulty: "medium",
    cefr: "B2",
    register: "neutral",
    pronunciationVariant: 1,
    visualStrategy: "none",
    concept: "",
    visualDescription: "",
    visualQuery: "",
    altVisualQuery: "",
    generationPrompt: "",
    requiredVisualElements: [],
    sceneKeywords: [],
    avoidTerms: [],
    reasoning: "",
    confidence: 0.9,
    suitability: "omit",
    ...overrides,
  };
}

test("H01a: duplicate candidate IDs in combined response never merge fields across entries", async () => {
  const passage = "She watched the brass lantern gleam softly above the gate.";
  let calls = 0;
  const provider = fakeProvider(({ outputSchema, data }) => {
    const props = outputSchema.properties as Record<string, unknown>;
    if ("candidates" in props) {
      return {
        candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
      };
    }
    calls++;
    if (calls === 1) {
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            gloss: "sense A (rejected example)",
            example: "A cold wind swept over the quiet bridge.",
            spanishMeaning: "traducción A",
            spanishOriginal: "Traducción de la oración A.",
            spanishExample: "Un viento frío barrió el puente tranquilo.",
          }),
          baseMeaning({
            candidate: 1,
            gloss: "sense B (accepted example)",
            example: "She carried a glowing lantern down the hall.",
            spanishMeaning: "traducción B",
            spanishOriginal: "Traducción de la oración B.",
            spanishExample: "Llevó una linterna encendida por el pasillo.",
          }),
        ],
      };
    }
    // Bounded repair: return consistent English meaning, then consistent Spanish translation.
    if (Array.isArray(data)) {
      return {
        entries: [
          {
            candidate: 1,
            spanishMeaning: "linterna reparada",
            spanishOriginal: "Observó la linterna de latón brillar.",
            spanishExample: "La linterna iluminó el pasillo oscuro.",
          },
        ],
      };
    }
    return {
      entries: [
        baseMeaning({
          candidate: 1,
          gloss: "repaired portable lamp",
          example: "The lantern lit the dark hall.",
        }),
      ],
    };
  });

  const result = await generateDeck(
    baseDeckInput(passage, 1),
    async () => {},
    new AbortController().signal,
    { languageModel: provider, skipAudio: true },
  );

  assert.equal(result.cards.length, 1);
  const [card] = result.cards;
  assert.equal(card.gloss, "repaired portable lamp");
  assert.equal(card.examples[0].text, "The lantern lit the dark hall.");
  assert.equal(card.translation, "linterna reparada");
  assert.equal(
    card.examples[0].translation,
    "La linterna iluminó el pasillo oscuro.",
  );
  assert.equal(calls, 3);
});

test("H01b: cached preparedEntry and re-indexed fresh candidate 1 stay strictly isolated", async () => {
  const passage =
    "She lit a lantern beside the door. A faint beacon shone across the bay.";
  const sentences = normalizePassage(passage).sentences;
  const lantern: DocumentCandidate = {
    lemma: "lantern",
    form: "lantern",
    sentenceId: sentences[0].id,
  };
  const beacon: DocumentCandidate = {
    lemma: "beacon",
    form: "beacon",
    sentenceId: sentences[1].id,
  };
  const provider = fakeProvider(({ data }) => {
    if (Array.isArray(data)) {
      const [item] = data as Array<{
        candidate: number;
        dictionaryWord: string;
      }>;
      if (item.dictionaryWord === "lantern") {
        return {
          entries: [
            {
              candidate: item.candidate,
              spanishMeaning: "linterna reparada",
              spanishOriginal: "Encendió una linterna junto a la puerta.",
              spanishExample: "La linterna guio el paso en la niebla.",
            },
          ],
        };
      }
      return {
        entries: [
          {
            candidate: item.candidate,
            spanishMeaning: "faro",
            spanishOriginal: "Un faro tenue brilló en la bahía.",
            spanishExample: "El beacon brilló lejos de la costa.",
          },
        ],
      };
    }
    const req = (data as { candidates: Array<{ candidate: number }> })
      .candidates;
    if (req.length === 1 && req[0].candidate === 2) {
      // Model mistakenly re-indexes missing candidate 2 (beacon) to candidate 1.
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            gloss: "wrongly re-indexed beacon gloss",
            example: "The lantern lit the wooden pier.",
            spanishMeaning: "faro fresco",
            spanishOriginal: "Un faro tenue brilló en la bahía.",
            spanishExample: "La linterna iluminó el muelle de madera.",
          }),
        ],
      };
    }
    const requested = (
      data as { candidates: Array<{ candidate: number; lemma: string }> }
    ).candidates[0];
    if (requested.lemma === "lantern") {
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            gloss: "repaired lantern gloss",
            example: "The lantern guided them through the fog.",
          }),
        ],
      };
    }
    return {
      entries: [
        baseMeaning({
          candidate: 1,
          gloss: "repaired beacon gloss",
          example: "A bright beacon warned ships near the rocks.",
        }),
      ],
    };
  });

  const result = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    {
      languageModel: provider,
      skipAudio: true,
      plan: {
        text: passage,
        sourceUrl: null,
        candidates: [lantern, beacon],
        reading: {
          id: crypto.randomUUID(),
          credits: [],
          entries: {
            [candidateKey(lantern)]: {
              chapter: 0,
              paragraph: 0,
              offset: 10,
              sentenceOffset: 10,
              resolution: {
                lemma: "lantern",
                partOfSpeech: "noun",
                meaning: "linterna guardada",
                gloss: "saved lantern gloss",
                translation: "Encendió una linterna junto a la puerta.",
                otherMeanings: [],
              },
              preparedEntry: baseMeaning({
                gloss: "cached lantern gloss",
                example: "The night stayed quiet outside the harbor.",
                spanishMeaning: "linterna en caché",
                spanishOriginal: "Encendió una linterna junto a la puerta.",
                spanishExample: "La noche siguió tranquila fuera del puerto.",
              }),
            },
          },
        },
      },
    },
  );

  assert.equal(result.cards.length, 2);
  const lanternCard = result.cards.find((card) => card.lemma === "lantern")!;
  const beaconCard = result.cards.find((card) => card.lemma === "beacon")!;
  assert.equal(
    lanternCard.examples[0].text,
    "The lantern guided them through the fog.",
  );
  assert.equal(
    lanternCard.examples[0].translation,
    "La linterna guio el paso en la niebla.",
  );
  assert.equal(lanternCard.gloss, "saved lantern gloss");
  assert.equal(lanternCard.translation, "linterna guardada");
  assert.equal(beaconCard.gloss, "repaired beacon gloss");
  assert.equal(
    beaconCard.examples[0].text,
    "A bright beacon warned ships near the rocks.",
  );
});

test("H01: out-of-order, unknown, incomplete and partially invalid combined responses preserve integrity", async () => {
  const passage =
    "A lantern hung above the gate. A beacon flashed past the harbor. The anchor held the ship.";
  const sentences = normalizePassage(passage).sentences;
  const plan = {
    text: passage,
    sourceUrl: null,
    candidates: [
      { lemma: "lantern", form: "lantern", sentenceId: sentences[0].id },
      { lemma: "beacon", form: "beacon", sentenceId: sentences[1].id },
      { lemma: "anchor", form: "anchor", sentenceId: sentences[2].id },
    ],
  };

  let combinedCalled = false;
  const provider = fakeProvider(({ data }) => {
    if (Array.isArray(data)) {
      const [item] = data as Array<{
        candidate: number;
        dictionaryWord: string;
      }>;
      return {
        entries: [
          {
            candidate: item.candidate,
            spanishMeaning: "faro reparado",
            spanishOriginal: "Un faro destelló pasado el puerto.",
            spanishExample: "El faro avisó a los barcos.",
          },
        ],
      };
    }
    if (!combinedCalled) {
      combinedCalled = true;
      // Out of order (3, 1), unknown ID (9), missing ID (2), and partially invalid (2 missing spanishMeaning if sent).
      return {
        entries: [
          baseMeaning({
            candidate: 9,
            gloss: "unknown phantom entry",
            example: "The anchor held tight.",
            spanishMeaning: "fantasma",
            spanishOriginal: "Oración fantasma de prueba.",
            spanishExample: "Ejemplo fantasma de prueba.",
          }),
          baseMeaning({
            candidate: 3,
            gloss: "heavy mooring weight",
            example: "The anchor kept the boat still.",
            spanishMeaning: "ancla",
            spanishOriginal: "El ancla sujetó el barco.",
            spanishExample: "El ancla mantuvo inmóvil el bote.",
          }),
          baseMeaning({
            candidate: 2,
            gloss: "partially invalid beacon",
            example: "A beacon warned the sailors.",
            // Missing spanishMeaning/spanishOriginal/spanishExample -> whole entry rejected for repair.
          }),
          baseMeaning({
            candidate: 1,
            gloss: "portable light source",
            example: "She carried a lantern indoors.",
            spanishMeaning: "linterna",
            spanishOriginal: "Una linterna colgaba sobre la puerta.",
            spanishExample: "Llevó una linterna adentro.",
          }),
        ],
      };
    }
    // Bounded repair only for beacon (2).
    const [req] = (data as { candidates: Array<{ lemma: string }> }).candidates;
    assert.equal(req.lemma, "beacon");
    return {
      entries: [
        baseMeaning({
          candidate: 1,
          gloss: "guiding warning light",
          example: "The beacon warned the sailors.",
        }),
      ],
    };
  });

  const result = await generateDeck(
    baseDeckInput(passage, 3),
    async () => {},
    new AbortController().signal,
    { languageModel: provider, plan, skipAudio: true },
  );

  assert.equal(result.cards.length, 3);
  const byLemma = new Map(result.cards.map((card) => [card.lemma, card]));
  assert.equal(byLemma.get("lantern")?.translation, "linterna");
  assert.equal(byLemma.get("anchor")?.translation, "ancla");
  assert.equal(byLemma.get("beacon")?.gloss, "guiding warning light");
  assert.equal(byLemma.get("beacon")?.translation, "faro reparado");
  assert.equal(byLemma.has("unknown"), false);
});

test("H01: duplicate candidate IDs in separate enrich/translate mode are rejected instead of picking first", async () => {
  const passage = "She watched the brass lantern gleam softly above the gate.";
  let calls = 0;
  const provider = fakeProvider(({ data }) => {
    calls++;
    if (Array.isArray(data)) {
      // Two conflicting translation rows for candidate 1 -> reject both on first call, succeed on retry.
      if (calls === 2) {
        return {
          entries: [
            {
              candidate: 1,
              spanishMeaning: "opción A",
              spanishOriginal: "Oración conflictiva A.",
              spanishExample: "Ejemplo conflictivo A.",
            },
            {
              candidate: 1,
              spanishMeaning: "opción B",
              spanishOriginal: "Oración conflictiva B.",
              spanishExample: "Ejemplo conflictivo B.",
            },
          ],
        };
      }
      return {
        entries: [
          {
            candidate: 1,
            spanishMeaning: "linterna válida",
            spanishOriginal: "Observó la linterna de latón brillar.",
            spanishExample: "La linterna brilló suavemente.",
          },
        ],
      };
    }
    return {
      entries: [
        baseMeaning({
          candidate: 1,
          gloss: "portable lamp",
          example: "The lantern glowed softly.",
        }),
      ],
    };
  }, false);

  const result = await generateDeck(
    baseDeckInput(passage, 1),
    async () => {},
    new AbortController().signal,
    {
      languageModel: provider,
      skipAudio: true,
      plan: {
        text: passage,
        sourceUrl: null,
        candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
      },
    },
  );

  assert.equal(result.cards.length, 1);
  assert.equal(result.cards[0].translation, "linterna válida");
  assert.equal(calls, 3);
});

test("H01: one valid and one malformed duplicate for the same candidate ID still reject the conflict", async () => {
  const passage = "She watched the brass lantern gleam softly above the gate.";
  let calls = 0;
  const provider = fakeProvider(({ data }) => {
    calls++;
    if (Array.isArray(data)) {
      return {
        entries: [
          {
            candidate: 1,
            spanishMeaning: "linterna limpia",
            spanishOriginal: "Observó la linterna brillar.",
            spanishExample: "La linterna iluminó el camino.",
          },
        ],
      };
    }
    if (calls === 1) {
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            gloss: "valid lantern",
            example: "The lantern glowed brightly.",
            spanishMeaning: "linterna",
            spanishOriginal: "Observó la linterna brillar.",
            spanishExample: "La linterna brilló.",
          }),
          // Malformed duplicate sharing candidate: 1
          { candidate: 1, gloss: "" },
        ],
      };
    }
    return {
      entries: [
        baseMeaning({
          candidate: 1,
          gloss: "repaired after conflict",
          example: "The lantern guided the way.",
        }),
      ],
    };
  });

  const result = await generateDeck(
    baseDeckInput(passage, 1),
    async () => {},
    new AbortController().signal,
    {
      languageModel: provider,
      skipAudio: true,
      plan: {
        text: passage,
        sourceUrl: null,
        candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
      },
    },
  );

  assert.equal(result.cards.length, 1);
  assert.equal(result.cards[0].gloss, "repaired after conflict");
  assert.equal(result.cards[0].translation, "linterna limpia");
  assert.ok(
    result.progress.warnings?.some((w) => w.includes("duplicadas")),
    "expected duplicate-response warning",
  );
});

test("H01: resuming a combined generation preserves existing card IDs and learner edits", async () => {
  const passage = "A lantern hung by the gate. A beacon flashed past the pier.";
  const sentences = normalizePassage(passage).sentences;
  const plan = {
    text: passage,
    sourceUrl: null,
    candidates: [
      { lemma: "lantern", form: "lantern", sentenceId: sentences[0].id },
      { lemma: "beacon", form: "beacon", sentenceId: sentences[1].id },
    ],
  };

  let failSecond = true;
  const provider = fakeProvider(({ data }) => {
    const requested = (
      data as { candidates: Array<{ candidate: number; lemma: string }> }
    ).candidates;
    if (failSecond) {
      failSecond = false;
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            gloss: "portable lamp",
            example: "The lantern glowed at dusk.",
            spanishMeaning: "linterna",
            spanishOriginal: "Una linterna colgaba junto a la puerta.",
            spanishExample: "La linterna brilló al atardecer.",
          }),
          // Omit beacon so it enters bounded repair and remains pending for resume.
        ],
      };
    }
    if (requested.length === 1 && requested[0].lemma === "beacon" && firstRun) {
      return { entries: [] };
    }
    assert.deepEqual(
      requested.map((c) => c.lemma),
      ["beacon"],
    );
    return {
      entries: [
        baseMeaning({
          candidate: 1,
          gloss: "coastal warning light",
          example: "The beacon shone across the bay.",
          spanishMeaning: "faro",
          spanishOriginal: "Un faro destelló más allá del muelle.",
          spanishExample: "El faro brilló sobre la bahía.",
        }),
      ],
    };
  });

  let firstRun = true;
  const first = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    { languageModel: provider, plan, skipAudio: true },
  );
  firstRun = false;
  assert.equal(first.cards.length, 1);
  const originalId = first.cards[0].id;
  first.cards[0].translation = "farol editado";

  const resumed = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    {
      languageModel: provider,
      plan,
      existingCards: first.cards,
      skipAudio: true,
    },
  );
  assert.equal(resumed.cards.length, 2);
  assert.equal(resumed.cards[0].id, originalId);
  assert.equal(resumed.cards[0].translation, "farol editado");
  assert.equal(resumed.cards[1].lemma, "beacon");
  assert.equal(resumed.cards[1].translation, "faro");
});
