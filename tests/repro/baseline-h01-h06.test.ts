import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { z } from "zod";
import {
  PilotBusyError,
  pilotCall,
  pilotLanguageModel,
} from "../../src/agents/pilot.ts";
import {
  AgentFailure,
  agentFailureKind,
} from "../../src/domain/agent-runtime.ts";
import { validateDeckResult } from "../../src/domain/contracts.ts";
import {
  candidateKey,
  type DocumentCandidate,
} from "../../src/domain/document.ts";
import { resolveWordPhonetics } from "../../src/domain/phonetics.ts";
import type { LanguageModelProvider } from "../../src/domain/providers.ts";
import { normalizePassage } from "../../src/domain/stages.ts";
import {
  citeStudyExcerpt,
  targetOffset,
} from "../../src/domain/study-evidence.ts";
import { analyzeRecovered } from "../../src/workflow/analyze.ts";
import {
  generateDeck,
  mineVocabulary,
  runStructured,
  safeGenerationMessage,
} from "../../src/workflow/generate.ts";
import { meaningsSchema } from "../../src/workflow/generation/model-requests.ts";

function fakeProvider(
  respond: (input: {
    instructions: string;
    data: unknown;
    outputSchema: Record<string, unknown>;
  }) => unknown,
  options: { combinedLearning?: boolean; id?: string } = {},
): LanguageModelProvider {
  return {
    id: options.id ?? "fake-pilot",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "local",
    combinedLearning: options.combinedLearning ?? false,
    async generate(input) {
      return respond(input);
    },
  };
}

function baseDeckInput(text: string, maxCards = 4) {
  return {
    requestId: crypto.randomUUID(),
    title: "Repro Baseline",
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
    partOfSpeech: "verb",
    gloss: "default gloss",
    example: "They study the lantern in quiet rooms.",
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

test("H01a: combined mode mixes Entry B meaning/example with Entry A translation when candidate IDs collide", async () => {
  const passage = "She watched the brass lantern gleam softly above the gate.";
  const provider = fakeProvider(
    ({ outputSchema }) => {
      const props = outputSchema.properties as Record<string, unknown>;
      if ("candidates" in props) {
        return {
          candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
        };
      }
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            partOfSpeech: "noun",
            gloss: "sense A (rejected example)",
            // Fails acceptEntry root check: does not contain "lantern"
            example: "A cold wind swept over the quiet bridge.",
            spanishMeaning: "traducción A",
            spanishOriginal: "Traducción de la oración A.",
            spanishExample: "Un viento frío barrió el puente tranquilo.",
          }),
          baseMeaning({
            candidate: 1,
            partOfSpeech: "noun",
            gloss: "sense B (accepted example)",
            // Passes acceptEntry root check: contains "lantern"
            example: "She carried a glowing lantern down the hall.",
            spanishMeaning: "traducción B",
            spanishOriginal: "Traducción de la oración B.",
            spanishExample: "Llevó una linterna encendida por el pasillo.",
          }),
        ],
      };
    },
    { combinedLearning: true },
  );

  const result = await generateDeck(
    baseDeckInput(passage, 1),
    async () => {},
    new AbortController().signal,
    { languageModel: provider, skipAudio: true },
  );

  assert.equal(result.cards.length, 1);
  const [card] = result.cards;
  // Observed bug: gloss & example come from Entry B, while all three Spanish fields come from Entry A.
  assert.equal(card.gloss, "sense B (accepted example)");
  assert.equal(
    card.examples[0].text,
    "She carried a glowing lantern down the hall.",
  );
  assert.equal(card.translation, "traducción A");
  assert.equal(card.evidence.translation, "Traducción de la oración A.");
  assert.equal(
    card.examples[0].translation,
    "Un viento frío barrió el puente tranquilo.",
  );
});

test("H01b: cached preparedEntry with rejected example collides with re-indexed fresh candidate 1", async () => {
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
  let callCount = 0;
  const provider = fakeProvider(
    ({ data }) => {
      callCount++;
      const requested = (data as { candidates: { candidate: number }[] })
        .candidates;
      if (callCount === 1) {
        // First combined call asks only for missing candidate 2 (beacon).
        // Model mistakenly re-indexes it back to candidate 1.
        assert.deepEqual(
          requested.map((c) => c.candidate),
          [2],
        );
        return {
          entries: [
            baseMeaning({
              candidate: 1,
              partOfSpeech: "noun",
              gloss: "fresh beacon gloss",
              example: "The lantern lit the wooden pier.",
              spanishMeaning: "faro fresco",
              spanishOriginal: "Un faro tenue brilló en la bahía.",
              spanishExample: "La linterna iluminó el muelle de madera.",
            }),
          ],
        };
      }
      // Subsequent repair call is for beacon (re-indexed to 1); return empty so we inspect lantern.
      return { entries: [] };
    },
    { combinedLearning: true },
  );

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
                partOfSpeech: "noun",
                gloss: "cached lantern gloss",
                // Fails acceptEntry (no "lantern"), so fresh candidate:1 wins acceptedCandidates.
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

  assert.equal(result.cards.length, 1);
  const [card] = result.cards;
  // Observed bug: fresh candidate:1 example gets paired with cached lantern's spanishExample!
  assert.equal(card.lemma, "lantern");
  assert.equal(card.examples[0].text, "The lantern lit the wooden pier.");
  assert.equal(
    card.examples[0].translation,
    "La noche siguió tranquila fuera del puerto.",
  );
  // Saved resolution overwrites meaning and original sentence translation, masking part of the collision.
  assert.equal(card.translation, "linterna guardada");
  assert.equal(card.gloss, "saved lantern gloss");
});

test("H02: repeated heteronym occurrences lose identity, offset and context disambiguation", async () => {
  const cases = [
    {
      text: "They had to record the record.",
      word: "record",
      firstOffset: 12,
      secondOffset: 23,
      defaultEntryKey: "record",
      explicitVerbKey: "record",
      explicitNounKey: "record(2)",
    },
    {
      text: "The wind made her wind the clock.",
      word: "wind",
      firstOffset: 4,
      secondOffset: 18,
      defaultEntryKey: "wind",
      explicitVerbKey: "wind",
      explicitNounKey: "wind(2)",
    },
    {
      text: "He will lead the team away from the lead pipes.",
      word: "lead",
      firstOffset: 8,
      secondOffset: 36,
      defaultEntryKey: "lead",
      explicitVerbKey: "lead(2)",
      explicitNounKey: "lead",
    },
  ];

  for (const item of cases) {
    const passage = normalizePassage(item.text);
    assert.equal(passage.sentences.length, 1);
    const sentence = passage.sentences[0];

    const firstCandidate: DocumentCandidate = {
      lemma: item.word,
      form: item.word,
      sentenceId: sentence.id,
    };
    const secondCandidate: DocumentCandidate = {
      lemma: item.word,
      form: item.word,
      sentenceId: sentence.id,
    };
    // Without selectionId, candidateKey collides for both occurrences in the same sentence.
    assert.equal(candidateKey(firstCandidate), `${sentence.id}:${item.word}`);
    assert.equal(candidateKey(firstCandidate), candidateKey(secondCandidate));

    // mineVocabulary collapses both occurrences into a single entry via Map keyed by candidateKey.
    const mined = await mineVocabulary(
      fakeProvider(() => ({
        candidates: [
          {
            ...firstCandidate,
            senseHint: "first sense",
          },
          {
            ...secondCandidate,
            senseHint: "second sense",
          },
        ],
      })),
      passage.sentences,
      "B2",
      4,
      new AbortController().signal,
      true,
    );
    assert.equal(mined.length, 1);
    assert.equal(mined[0].senseHint, "second sense");

    // targetOffset / citeStudyExcerpt without sourceOffset always anchor to the FIRST occurrence.
    assert.equal(targetOffset(item.text, item.word, true), item.firstOffset);
    assert.equal(
      item.text.slice(item.secondOffset, item.secondOffset + item.word.length),
      item.word,
    );
    assert.equal(
      citeStudyExcerpt(sentence, item.word, sentence).targetOffset,
      item.firstOffset,
    );

    // Without distinguishing POS/gloss, both contextMatch rules fire on the full sentence,
    // so the first CMUdict variant in lookupCmuVariants order wins for every occurrence.
    const ambiguous = resolveWordPhonetics({
      word: item.word,
      lemma: item.word,
      partOfSpeech: "other",
      gloss: "target word",
      evidenceText: item.text,
      accent: "en-US",
    });
    assert.equal(ambiguous.provenance?.entryKey, item.defaultEntryKey);
    assert.equal(ambiguous.matchedByContext, true);

    // With explicit POS, CMUdict resolves verb vs noun differently.
    const asVerb = resolveWordPhonetics({
      word: item.word,
      lemma: item.word,
      partOfSpeech: "verb",
      evidenceText: item.text,
      accent: "en-US",
    });
    const asNoun = resolveWordPhonetics({
      word: item.word,
      lemma: item.word,
      partOfSpeech: "noun",
      evidenceText: item.text,
      accent: "en-US",
    });
    assert.equal(asVerb.provenance?.entryKey, item.explicitVerbKey);
    assert.equal(asNoun.provenance?.entryKey, item.explicitNounKey);
    assert.notEqual(asVerb.ipa, asNoun.ipa);
  }
});

test("H03: structurally valid but semantically wrong or English translations pass all current checks", async () => {
  const cases = [
    {
      passage: "She runs a small business.",
      lemma: "run",
      form: "runs",
      partOfSpeech: "verb",
      gloss: "manage or operate a business",
      example: "The dog runs fast across the wet park.",
      spanishMeaning: "correr",
      spanishOriginal: "Ella corre un pequeño negocio.",
      spanishExample: "El perro corre rápido por el parque mojado.",
    },
    {
      passage: "He was charged with fraud.",
      lemma: "charge",
      form: "charged",
      partOfSpeech: "verb",
      gloss: "formally accuse of a crime",
      example: "He charged his phone overnight by the bed.",
      spanishMeaning: "cargar",
      spanishOriginal: "Le cargaron la batería con fraude.",
      spanishExample: "Cargó su teléfono toda la noche junto a la cama.",
    },
    {
      passage: "She broke down after hearing the news.",
      lemma: "break down",
      form: "broke down",
      partOfSpeech: "phrase",
      gloss: "become overwhelmed by emotion and cry",
      // Matches root "broke" without requiring the particle "down".
      example: "The old chair broke in half yesterday.",
      spanishMeaning: "averiarse",
      spanishOriginal: "Ella se averió después de oír las noticias.",
      spanishExample: "La silla vieja se rompió a la mitad ayer.",
    },
    {
      passage: "She runs a small business.",
      lemma: "run",
      form: "runs",
      partOfSpeech: "verb",
      gloss: "manage or operate a business",
      example: "My sister runs a small bakery today.",
      // Pure English, only differs from original/example by one word.
      spanishMeaning: "run",
      spanishOriginal: "She runs a small business now.",
      spanishExample: "My sister runs a small bakery.",
    },
  ];

  for (const item of cases) {
    const input = baseDeckInput(item.passage, 1);
    const provider = fakeProvider(
      ({ outputSchema }) => {
        const props = outputSchema.properties as Record<string, unknown>;
        if ("candidates" in props) {
          return {
            candidates: [
              { lemma: item.lemma, form: item.form, sentenceId: "s1" },
            ],
          };
        }
        return {
          entries: [
            baseMeaning({
              candidate: 1,
              partOfSpeech: item.partOfSpeech,
              gloss: item.gloss,
              example: item.example,
              spanishMeaning: item.spanishMeaning,
              spanishOriginal: item.spanishOriginal,
              spanishExample: item.spanishExample,
            }),
          ],
        };
      },
      { combinedLearning: true },
    );

    const result = await generateDeck(
      input,
      async () => {},
      new AbortController().signal,
      { languageModel: provider, skipAudio: true },
    );

    assert.equal(result.cards.length, 1);
    assert.deepEqual(result.progress.warnings, []);
    assert.equal(result.cards[0].translation, item.spanishMeaning);
    assert.doesNotThrow(() =>
      validateDeckResult(
        {
          version: 1,
          requestId: input.requestId,
          source: input.source,
          target: "en",
          native: "es",
          level: input.level,
          maxCards: input.maxCards,
        },
        normalizePassage(item.passage).text,
        {
          version: 1,
          requestId: input.requestId,
          cards: result.cards,
        },
      ),
    );
  }
});

test("H04: pilotLanguageModel drops caller instructions and sends no prompt version", async (t) => {
  const prevEnv = {
    db: process.env.DATABASE_URL,
    origin: process.env.VOKAI_AGENT_PILOT_ORIGIN,
    url: process.env.VOKAI_AGENT_PILOT_URL,
    token: process.env.VOKAI_AGENT_PILOT_TOKEN,
  };
  const globalStore = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const prevPool = globalStore.vokaiPool;

  process.env.DATABASE_URL = "in-memory";
  process.env.VOKAI_AGENT_PILOT_ORIGIN = "http://localhost:3000";
  process.env.VOKAI_AGENT_PILOT_URL = "http://127.0.0.1:3812";
  process.env.VOKAI_AGENT_PILOT_TOKEN =
    "repro-pilot-token-with-at-least-32-chars";

  globalStore.vokaiPool = {
    async query() {
      return {
        rows: [
          {
            name: "Pilot Test",
            attached: true,
            verified: true,
            last_checked: null,
            reasoning_mode: "fast",
          },
        ],
      };
    },
  };

  const sentBodies: string[] = [];
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (_url: string | URL | Request, init?: RequestInit) => {
      sentBodies.push(String(init?.body ?? ""));
      return new Response(
        JSON.stringify({
          data: { entries: [baseMeaning({})] },
          model: "mock-model · low",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  );

  t.after(() => {
    fetchMock.mock.restore();
    if (prevPool === undefined) delete globalStore.vokaiPool;
    else globalStore.vokaiPool = prevPool;
    if (prevEnv.db === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevEnv.db;
    if (prevEnv.origin === undefined)
      delete process.env.VOKAI_AGENT_PILOT_ORIGIN;
    else process.env.VOKAI_AGENT_PILOT_ORIGIN = prevEnv.origin;
    if (prevEnv.url === undefined) delete process.env.VOKAI_AGENT_PILOT_URL;
    else process.env.VOKAI_AGENT_PILOT_URL = prevEnv.url;
    if (prevEnv.token === undefined) delete process.env.VOKAI_AGENT_PILOT_TOKEN;
    else process.env.VOKAI_AGENT_PILOT_TOKEN = prevEnv.token;
  });

  const provider = await pilotLanguageModel(crypto.randomUUID());
  const data = { level: "B2", candidates: [{ candidate: 1, lemma: "test" }] };
  await runStructured(
    provider,
    meaningsSchema,
    "INSTRUCTIONS_VERSION_A: be strictly formal",
    data,
    new AbortController().signal,
  );
  await runStructured(
    provider,
    meaningsSchema,
    "INSTRUCTIONS_VERSION_B: completely different rules",
    data,
    new AbortController().signal,
  );

  assert.equal(sentBodies.length, 2);
  // Observed bug: completely different caller instructions produce byte-identical /learn payloads.
  assert.equal(sentBodies[0], sentBodies[1]);
  const parsed = JSON.parse(sentBodies[0]) as Record<string, unknown>;
  assert.equal("instructions" in parsed, false);
  assert.equal("promptVersion" in parsed, false);
  assert.equal(parsed.kind, "meanings");
});

test("H05: audio checkpoint is marked true with 2/3 clips, so resume never retries the missing clip", async () => {
  const passage = "She watched the brass lantern gleam softly above the gate.";
  const provider = fakeProvider(
    ({ outputSchema }) => {
      const props = outputSchema.properties as Record<string, unknown>;
      if ("candidates" in props) {
        return {
          candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
        };
      }
      return {
        entries: [
          baseMeaning({
            candidate: 1,
            partOfSpeech: "noun",
            gloss: "portable lamp with a protective case",
            example: "A brass lantern lit the narrow alley.",
            spanishMeaning: "linterna",
            spanishOriginal:
              "Observó la linterna de latón brillar suavemente sobre la puerta.",
            spanishExample:
              "Una linterna de latón iluminaba el callejón estrecho.",
          }),
        ],
      };
    },
    { combinedLearning: true },
  );

  let firstCalls = 0;
  const firstRun = await generateDeck(
    baseDeckInput(passage, 1),
    async () => {},
    new AbortController().signal,
    {
      languageModel: provider,
      async renderAudio(text) {
        firstCalls++;
        if (firstCalls === 3) throw new Error("transient synthesis failure");
        return `clip-${firstCalls}-${text.length}`;
      },
    },
  );

  assert.equal(firstCalls, 3);
  const partialCard = firstRun.cards[0];
  assert.equal(partialCard.audio?.length, 2);
  assert.equal(partialCard.audioStatus, "partial");
  // Observed bug: mediaCheckpoint.audio is set to true even though clip #3 (example) failed.
  assert.deepEqual(partialCard.mediaCheckpoint, { image: true, audio: true });

  let resumeCalls = 0;
  const resumed = await generateDeck(
    baseDeckInput(passage, 1),
    async () => {},
    new AbortController().signal,
    {
      languageModel: provider,
      existingCards: [partialCard],
      plan: {
        text: passage,
        sourceUrl: null,
        candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
      },
      async renderAudio() {
        resumeCalls++;
        return "clip-recovered";
      },
    },
  );

  // Observed bug: resume skips the card completely and leaves it permanently partial.
  assert.equal(resumeCalls, 0);
  assert.equal(resumed.cards[0].audio?.length, 2);
  assert.equal(resumed.cards[0].audioStatus, "partial");
});

test("H06: error categories are partially lost or misclassified across pilot, runtime and analyze", async (t) => {
  const prevEnv = {
    db: process.env.DATABASE_URL,
    origin: process.env.VOKAI_AGENT_PILOT_ORIGIN,
    url: process.env.VOKAI_AGENT_PILOT_URL,
    token: process.env.VOKAI_AGENT_PILOT_TOKEN,
  };
  const globalStore = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const prevPool = globalStore.vokaiPool;

  process.env.DATABASE_URL = "in-memory";
  process.env.VOKAI_AGENT_PILOT_ORIGIN = "http://localhost:3000";
  process.env.VOKAI_AGENT_PILOT_URL = "http://127.0.0.1:3812";
  process.env.VOKAI_AGENT_PILOT_TOKEN =
    "repro-pilot-token-with-at-least-32-chars";

  let sessionInvalidated = 0;
  globalStore.vokaiPool = {
    async query(sql: string) {
      if (sql.startsWith("UPDATE vokai_agent_pilot")) sessionInvalidated++;
      return {
        rows: [
          {
            name: "Pilot Test",
            attached: true,
            verified: true,
            last_checked: null,
            reasoning_mode: "fast",
          },
        ],
      };
    },
  };

  let mockResponse: () => Promise<Response> | Response = () =>
    new Response("{}", { status: 200 });
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    mockResponse(),
  );

  t.after(() => {
    fetchMock.mock.restore();
    if (prevPool === undefined) delete globalStore.vokaiPool;
    else globalStore.vokaiPool = prevPool;
    if (prevEnv.db === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevEnv.db;
    if (prevEnv.origin === undefined)
      delete process.env.VOKAI_AGENT_PILOT_ORIGIN;
    else process.env.VOKAI_AGENT_PILOT_ORIGIN = prevEnv.origin;
    if (prevEnv.url === undefined) delete process.env.VOKAI_AGENT_PILOT_URL;
    else process.env.VOKAI_AGENT_PILOT_URL = prevEnv.url;
    if (prevEnv.token === undefined) delete process.env.VOKAI_AGENT_PILOT_TOKEN;
    else process.env.VOKAI_AGENT_PILOT_TOKEN = prevEnv.token;
  });

  const provider = await pilotLanguageModel(crypto.randomUUID());
  const okSchema = z.object({ gloss: z.string() });

  // 1. Quota (429): preserved as AgentFailure("quota"), no retry.
  let quotaCalls = 0;
  mockResponse = () => {
    quotaCalls++;
    return new Response(JSON.stringify({ error: "quota" }), { status: 429 });
  };
  await assert.rejects(
    runStructured(provider, okSchema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "quota",
  );
  assert.equal(quotaCalls, 1);

  // 2. Pilot busy (409): PilotBusyError is misclassified as "unavailable" and retried.
  let busyCalls = 0;
  mockResponse = () => {
    busyCalls++;
    return new Response(JSON.stringify({ error: "busy" }), { status: 409 });
  };
  await assert.rejects(
    runStructured(provider, okSchema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "unavailable",
  );
  assert.equal(busyCalls, 2);
  assert.equal(agentFailureKind(new PilotBusyError()), "unavailable");
  assert.equal(
    safeGenerationMessage(new PilotBusyError()),
    "No se pudo terminar el deck. Comprueba los servicios e inténtalo de nuevo.",
  );

  // 3. Invalid session (401): preserved as AgentFailure("session"), marks verified=false, no retry.
  let sessionCalls = 0;
  mockResponse = () => {
    sessionCalls++;
    return new Response(JSON.stringify({ error: "session" }), { status: 401 });
  };
  await assert.rejects(
    runStructured(provider, okSchema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "session",
  );
  assert.equal(sessionCalls, 1);
  assert.equal(sessionInvalidated, 1);

  // 3b. Non-JSON 502 proxy body throws SyntaxError, misclassified as "invalid".
  mockResponse = () =>
    new Response("<html>502 Bad Gateway</html>", { status: 502 });
  await assert.rejects(
    runStructured(provider, okSchema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "invalid",
  );

  // 4. Timeout: HTTP 422 { error: "timeout" } is preserved and retried;
  //    default pilotCall timeout without caller signal is misclassified as "unavailable".
  let timeoutCalls = 0;
  mockResponse = () => {
    timeoutCalls++;
    return new Response(JSON.stringify({ error: "timeout" }), { status: 422 });
  };
  await assert.rejects(
    runStructured(provider, okSchema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "timeout",
  );
  assert.equal(timeoutCalls, 2);

  mockResponse = async () => {
    throw new DOMException("timed out", "TimeoutError");
  };
  await assert.rejects(
    pilotCall("/check", "POST"),
    (err: unknown) => err instanceof AgentFailure && err.kind === "unavailable",
  );

  // 5. Insufficient content & swallowed AgentFailure inside analyzeRecovered:
  const shortDoc = await analyzeRecovered(
    {
      state: "SUCCESS",
      attributions: [],
      warnings: [],
      timing: {},
      markupNarration: true,
      blocks: [
        {
          id: "b1",
          text: "This is a very short English sentence with fewer than thirty words.",
        },
      ],
    },
    "B2",
    async () => {},
    new AbortController().signal,
    fakeProvider(() => ({ candidates: [] })),
    "deck",
  );
  assert.equal(shortDoc.state, "UNCERTAIN_EXTRACTION");

  const longNoCandidates = await analyzeRecovered(
    {
      state: "SUCCESS",
      attributions: [],
      warnings: [],
      timing: {},
      markupNarration: true,
      blocks: [
        {
          id: "b1",
          text: "The traveler walked slowly down the quiet street and looked at every window, remembering the rain that had fallen across the harbor many winters ago while ships rested near the pier.",
        },
      ],
    },
    "B2",
    async () => {},
    new AbortController().signal,
    fakeProvider(() => ({ candidates: [] })),
    "deck",
  );
  assert.equal(longNoCandidates.state, "INSUFFICIENT_CONTENT");

  const quotaSwallowed = await analyzeRecovered(
    {
      state: "SUCCESS",
      attributions: [],
      warnings: [],
      timing: {},
      blocks: [
        {
          id: "b1",
          text: "The traveler walked slowly down the quiet street and looked at every window, remembering the rain that had fallen across the harbor many winters ago while ships rested near the pier.",
        },
      ],
    },
    "B2",
    async () => {},
    new AbortController().signal,
    fakeProvider(() => {
      throw new AgentFailure("quota");
    }),
    "deck",
  );
  assert.equal(quotaSwallowed.state, "UNCERTAIN_EXTRACTION");
});
