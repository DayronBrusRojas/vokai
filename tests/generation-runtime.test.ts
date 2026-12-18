import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { z } from "zod";
import { runStructured } from "../src/agents/runtime.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import type { GenerationPlan, StudyCard } from "../src/domain/decks.ts";
import type { LanguageModelProvider } from "../src/domain/providers.ts";
import { generateDeck } from "../src/workflow/generate.ts";
import {
  citeStudyExcerpt,
  targetOffset,
} from "../src/domain/study-evidence.ts";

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

test("automatic generation omits only the matching known sense", async () => {
  const result = await generateDeck(
    inputFor(3),
    async () => {},
    AbortSignal.timeout(5000),
    {
      languageModel: fixtureModel({ mining: 0 }),
      knownReadingSenses: new Set(["apple:noun:objeto", "arrow:noun:flecha"]),
      skipAudio: true,
      searches: [],
    },
  );
  assert.deepEqual(result.cards.map((card) => card.lemma).sort(), [
    "arrow",
    "bag",
  ]);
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

test("finished jobs can rerun only their failed candidate and retain user edits", async () => {
  const input = inputFor(4);
  const calls = { mining: 0 };
  const fixture = fixtureModel(calls);
  const model = adapter("controlled", async (input, signal) => {
    const result = (await fixture.generate(input, signal)) as {
      entries?: Array<{ gloss?: string; example?: string }>;
    };
    const rejected = result.entries?.find(
      (entry) => entry.gloss === "A familiar apple",
    );
    if (rejected) rejected.example = "The path was long.";
    return result;
  });
  let plan: GenerationPlan | undefined;
  const initial = await generateDeck(
    input,
    async () => {},
    AbortSignal.timeout(5000),
    {
      languageModel: model,
      skipAudio: true,
      searches: [],
      savePlan: async (saved) => {
        plan = saved;
      },
    },
  );
  assert.equal(initial.cards.length, 3);
  assert.deepEqual(initial.progress.metrics?.failedCandidateKeys, [
    "s1:apple@23-28",
  ]);
  initial.cards[0].lemma = "edited by learner";
  const reviewed: string[] = [];
  const retried = await generateDeck(
    input,
    async () => {},
    AbortSignal.timeout(5000),
    {
      plan,
      existingCards: initial.cards,
      retryCandidates: initial.progress.metrics?.failedCandidateKeys,
      previousMetrics: initial.progress.metrics,
      skipAudio: true,
      searches: [],
      languageModel: adapter("controlled", (input, signal) => {
        const data = input.data as { candidates?: { lemma: string }[] };
        reviewed.push(...(data.candidates?.map(({ lemma }) => lemma) ?? []));
        return fixture.generate(input, signal);
      }),
    },
  );
  assert.deepEqual(reviewed, ["apple"]);
  assert.equal(calls.mining, 1);
  assert.equal(retried.cards.length, 4);
  assert.equal(retried.cards[0].lemma, "edited by learner");
  assert.equal(retried.cards[0].id, initial.cards[0].id);
  assert.deepEqual(retried.progress.metrics?.failedCandidateKeys, []);
});

test("run tracking closes failed attempts and retries exactly once", async () => {
  const runs: { retry: boolean; outcome?: string }[] = [];
  const provider = adapter("tracked", async () => ({
    ready: runs.length > 1 || 0,
  }));
  provider.trackAttempt = async (_, retry) => {
    const run: (typeof runs)[number] = { retry };
    runs.push(run);
    return async (outcome) => {
      run.outcome = outcome;
    };
  };
  assert.deepEqual(
    await runStructured(
      provider,
      z.object({ ready: z.boolean() }),
      "",
      {},
      AbortSignal.timeout(5000),
    ),
    { ready: true },
  );
  assert.deepEqual(runs, [
    { retry: false, outcome: "invalid" },
    { retry: true, outcome: "ok" },
  ]);
});

test("combined batches continue while media is running and publish both checkpoints", async () => {
  const input = inputFor(14);
  const fixture = fixtureModel({ mining: 0 });
  const nextBatch = Promise.withResolvers<void>();
  let combined = 0;
  let separateTranslations = 0;
  let startedMedia = false;
  const model = adapter("combined", async (payload, signal) => {
    if (Array.isArray(payload.data)) separateTranslations++;
    const data = payload.data as { candidates?: { lemma: string }[] };
    if (!data.candidates) return fixture.generate(payload, signal);
    combined++;
    if (combined === 3) nextBatch.resolve();
    const meanings = (await fixture.generate(payload, signal)) as {
      entries: object[];
    };
    return {
      entries: meanings.entries.map((entry) => ({
        ...entry,
        spanishMeaning: "objeto",
        spanishOriginal: "La lectora lo vio junto al camino.",
        spanishExample: "Ella lo dejó sobre la mesa.",
      })),
    };
  });
  const reports: number[] = [];
  const result = await generateDeck(
    input,
    async (_stage, _progress, cards) => {
      if (cards) reports.push(cards.length);
    },
    AbortSignal.timeout(2500),
    {
      languageModel: { ...model, combinedLearning: true },
      searches: [],
      async renderAudio() {
        startedMedia = true;
        await Promise.race([
          nextBatch.promise,
          new Promise((_, reject) =>
            setTimeout(
              () => reject(new Error("Media blocked the next batch")),
              500,
            ),
          ),
        ]);
        return "test.wav";
      },
    },
  );
  assert.equal(combined, 3);
  assert.equal(separateTranslations, 0);
  assert.equal(startedMedia, true);
  assert.equal(result.cards.length, 14);
  assert.ok(result.cards.every((card) => card.audio?.length === 3));
  assert.deepEqual(
    reports,
    [...reports].sort((a, b) => a - b),
  );
});

test("cites a continuous excerpt and keeps offsets for an inflected phrase", () => {
  const text =
    "When the gate opened and the rain stopped over the valley, the travellers gave up their seats so that the younger children could watch from the window, even though they had waited in the cold queue since dawn.";
  const result = citeStudyExcerpt({ text, start: 150 }, "gave up");
  assert.ok(result.text.split(/\s+/u).length <= 25);
  assert.equal(
    text.slice(result.start - 150, result.start - 150 + result.text.length),
    result.text,
  );
  assert.equal(
    result.text.slice(result.targetOffset, result.targetOffset + 7),
    "gave up",
  );
  assert.deepEqual(result.context, { text, start: 150 });
  assert.equal(targetOffset("The drawer slid open.", "draw"), -1);
});
