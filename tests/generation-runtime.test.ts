import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { z } from "zod";
import { runStructured } from "../src/agents/runtime.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import type { GenerationPlan, StudyCard } from "../src/domain/decks.ts";
import type { LanguageModelProvider } from "../src/domain/providers.ts";
import { generateDeck } from "../src/workflow/generate.ts";

const nouns =
  "apple arrow bag ball basket bell boat book bottle box bridge brush bucket button cake candle car carpet castle chair clock cloud coat coin comb compass cup desk door drum fence flag flower fork frame garden gate glass glove hammer hat jar key kite lamp lantern leaf letter lock map mirror moon mug needle net notebook orange oven pan paper pear pencil pillow pin plank plate pot purse radio rain ring rope saddle scarf school shell shelf shoe shovel soap sock spoon star stone stove table tent thread ticket towel train tray tree trumpet umbrella vase violin wall watch wheel window wood".split(
    " ",
  );

function chapter(count: number) {
  return nouns
    .slice(0, count)
    .map((noun) => `The reader noticed the ${noun} beside the old trail.`)
    .join(" ");
}

function adapter(
  id: string,
  generate: LanguageModelProvider["generate"],
  billingMode: LanguageModelProvider["billingMode"] = "local",
): LanguageModelProvider {
  return {
    id,
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode,
    generate,
  };
}

function fixtureModel(calls: { mining: number }, interruptAfterFirst = false) {
  let enrichments = 0;
  return adapter("controlled", async ({ data }) => {
    if (Array.isArray(data)) {
      return {
        entries: data.map(({ candidate }: { candidate: number }) => ({
          candidate,
          spanishMeaning: "objeto",
          spanishOriginal: "La lectora lo vio al lado del camino.",
          spanishExample: "Ella lo dejó sobre la mesa.",
        })),
      };
    }
    const payload = data as {
      limit?: number;
      sentences?: Array<{ id: string; text: string }>;
      candidates?: Array<{ candidate: number; lemma: string }>;
    };
    if (payload.sentences) {
      calls.mining++;
      return {
        candidates: payload.sentences
          .slice(0, payload.limit)
          .map((sentence) => {
            const form = sentence.text.split(" ")[4];
            return { lemma: form, form, sentenceId: sentence.id };
          }),
      };
    }
    if (interruptAfterFirst && enrichments++ > 0) throw new Error("HTTP 429");
    return {
      entries: payload.candidates?.map(({ candidate, lemma }) => ({
        candidate,
        partOfSpeech: "noun",
        gloss: `A familiar ${lemma}`,
        example: `She put the ${lemma} on the table.`,
        difficulty: "low",
        cefr: "B1",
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
        confidence: 1,
        suitability: "omit",
      })),
    };
  });
}

function inputFor(count: number) {
  return {
    title: "Controlled chapter",
    requestId: randomUUID(),
    level: "B1",
    maxCards: count,
    voice: "af_heart",
    speed: 1,
    source: { kind: "text", text: chapter(count) },
  } as const;
}

test("controlled workflow delivers 10, 25, 50 and 100 grounded cards by bounded batches", async (t) => {
  for (const count of [10, 25, 50, 100]) {
    const started = performance.now();
    const calls = { mining: 0 };
    const fixture = inputFor(count);
    assert.equal(nouns.length >= count, true);
    const result = await generateDeck(
      fixture,
      async () => {},
      AbortSignal.timeout(15000),
      {
        languageModel: fixtureModel(calls),
        searches: [],
        renderAudio: async () => {
          throw new Error("Simulated audio failure");
        },
      },
    );
    assert.equal(result.cards.length, count);
    assert.ok(result.cards.every((card) => card.audioStatus === "unavailable"));
    assert.ok(
      result.cards.every((card) =>
        fixture.source.text.includes(card.evidence.originalQuote!),
      ),
    );
    assert.ok(calls.mining >= Math.ceil(count / 12));
    t.diagnostic(
      `${count} controlled cards in ${Math.round(performance.now() - started)} ms; ${calls.mining} mining batches`,
    );
  }
});

test("two published cards survive provider quota exhaustion and keep their IDs on resume", async () => {
  const input = inputFor(5);
  const calls = { mining: 0 };
  let plan: GenerationPlan | undefined;
  let checkpoint: StudyCard[] = [];
  let sawCardsBeforeMedia = false;
  await assert.rejects(
    generateDeck(
      input,
      async (_stage, _progress, cards) => {
        if (!cards?.length) return;
        sawCardsBeforeMedia ||=
          cards.length === 2 &&
          cards.every((card) => !card.mediaCheckpoint?.audio);
        checkpoint = structuredClone(cards);
      },
      AbortSignal.timeout(5000),
      {
        languageModel: fixtureModel(calls, true),
        skipAudio: true,
        searches: [],
        savePlan: async (saved) => {
          plan = structuredClone(saved);
        },
      },
    ),
    (error) => error instanceof AgentFailure && error.kind === "quota",
  );
  assert.ok(sawCardsBeforeMedia);
  assert.equal(checkpoint.length, 2);
  const resumed = await generateDeck(
    input,
    async () => {},
    AbortSignal.timeout(5000),
    {
      languageModel: fixtureModel(calls),
      skipAudio: true,
      searches: [],
      plan,
      existingCards: checkpoint,
    },
  );
  assert.equal(calls.mining, 1);
  assert.equal(resumed.cards.length, 5);
  assert.deepEqual(
    resumed.cards.slice(0, 2).map((card) => card.id),
    checkpoint.map((card) => card.id),
  );
});

test("runtime does not try a metered or unapproved agent after quota exhaustion", async () => {
  const primary = adapter("primary", async () => {
    throw new Error("HTTP 429");
  });
  const metered = adapter(
    "metered",
    async () => assert.fail("metered provider"),
    "metered",
  );
  const alternative = adapter(
    "second",
    async () => ({ ready: true }),
    "existing-plan",
  );
  const schema = z.object({ ready: z.boolean() });
  const signal = AbortSignal.timeout(1500);
  await assert.rejects(
    runStructured(primary, schema, "", {}, signal, {
      authorizedFallbackIds: ["metered"],
      alternatives: [metered, alternative],
      allowExistingPlan: false,
    }),
    (error) => error instanceof AgentFailure && error.kind === "quota",
  );
  assert.deepEqual(
    await runStructured(primary, schema, "", {}, signal, {
      authorizedFallbackIds: ["second"],
      alternatives: [alternative],
      allowExistingPlan: true,
    }),
    { ready: true },
  );
});
