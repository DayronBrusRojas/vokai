import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { LanguageModelProvider } from "../src/domain/providers.ts";
import type { StudyCard } from "../src/domain/decks.ts";
import * as decksStorage from "../src/storage/decks.ts";
import * as generateWorkflow from "../src/workflow/generate.ts";
import * as visualsDomain from "../src/domain/visuals.ts";
import * as phoneticsDomain from "../src/domain/phonetics.ts";

async function createMemoryDatabase(t: test.TestContext) {
  const db = new PGlite();
  const previousUrl = process.env.DATABASE_URL;
  const globalPool = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const previousPool = globalPool.vokaiPool;
  t.after(async () => {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    globalPool.vokaiPool = previousPool;
    await db.close();
  });
  for (const file of (await readdir("db"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile(`db/${file}`, "utf8"));
  }
  const query = async (sql: string, params?: unknown[]) => {
    const result = await db.query(sql, params);
    return { ...result, rowCount: result.affectedRows };
  };
  process.env.DATABASE_URL = "in-memory";
  globalPool.vokaiPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  return db;
}

function makeStudyCard(overrides: Partial<StudyCard> = {}): StudyCard {
  return {
    id: overrides.id ?? randomUUID(),
    senseId: overrides.senseId ?? "lantern:noun:portable-lamp",
    lemma: overrides.lemma ?? "lantern",
    originalForm: overrides.originalForm ?? "lantern",
    partOfSpeech: overrides.partOfSpeech ?? "noun",
    gloss: overrides.gloss ?? "portable lamp with protective glass",
    translation: overrides.translation ?? "linterna",
    evidence: overrides.evidence ?? {
      sentenceId: "s1",
      text: "The traveler lifted the lantern near the bridge.",
      start: 0,
      targetOffset: 24,
      originalQuote: "The traveler lifted the lantern near the bridge.",
      translation: "El viajero levantó la linterna cerca del puente.",
    },
    examples: overrides.examples ?? [
      {
        text: "She carried a brass lantern down the alley.",
        translation: "Ella llevó una linterna de latón por el callejón.",
      },
    ],
    classification: overrides.classification ?? {
      cefr: { origin: "estimate", value: "B1", method: "vokai-model-v2" },
      frequency: { origin: "unknown" },
      register: {
        origin: "estimate",
        value: "neutral",
        method: "vokai-model-v2",
      },
      ipa: { origin: "estimate", value: "/ˈlæn.tɚn/", method: "cmudict" },
      priority: { origin: "estimate", value: "high", method: "vokai-model-v2" },
    },
    phonetics: overrides.phonetics ?? {
      ipa: "/ˈlæn.tɚn/",
      accent: "en-US",
      origin: "source",
      verification: "verified",
    },
    tags: overrides.tags ?? ["noun"],
    difficulty: overrides.difficulty ?? "medium",
    imageStatus: overrides.imageStatus ?? "unavailable",
    audioStatus: overrides.audioStatus ?? "partial",
    audio: overrides.audio ?? [
      {
        role: "word",
        assetKey: "audio-word.wav",
        provider: "kokoro",
        locale: "en-US",
        voice: "af_heart",
        speed: 1,
      },
      {
        role: "source",
        assetKey: "audio-source.wav",
        provider: "kokoro",
        locale: "en-US",
        voice: "af_heart",
        speed: 1,
      },
      {
        role: "example",
        exampleIndex: 0,
        assetKey: "audio-example.wav",
        provider: "kokoro",
        locale: "en-US",
        voice: "af_heart",
        speed: 1,
      },
    ],
    revision: overrides.revision ?? 1,
    ...overrides,
  };
}

test("public facade exports remain intact for generate, decks, visuals and phonetics", () => {
  for (const name of [
    "generateDeck",
    "safeGenerationMessage",
    "COMMON_SYSTEM_PROMPT",
    "loadPromptsV2",
    "parseCombinedEntry",
    "requestCombinedEntries",
    "runStructured",
    "minePassage",
    "mineVocabulary",
  ] as const) {
    assert.ok(name in generateWorkflow, `missing generate export ${name}`);
  }

  for (const name of [
    "database",
    "isTransientDeckStorageError",
    "writeDeckCheckpoint",
    "listDecks",
    "getDeck",
    "createEmptyDeck",
    "editDeckDetails",
    "enqueue",
    "deleteDeck",
    "retryDeck",
    "pauseDeck",
    "claimJob",
    "saveGenerationPlan",
    "pauseLeasedJob",
    "requeueLeasedJob",
    "touchJob",
    "checkpointCardMedia",
    "finishJob",
    "getApprovedVisual",
    "saveApprovedVisual",
    "inDeck",
    "updateCard",
    "updateCardImage",
    "updateCardAudio",
    "replaceCardInDeck",
    "deleteCard",
    "reorderCard",
    "recordReview",
    "addManualCard",
    "moveCard",
  ] as const) {
    assert.ok(name in decksStorage, `missing decks export ${name}`);
  }

  for (const name of [
    "sharesVisualSubject",
    "classifyVisualStrategy",
    "isApprovedVisualCompatible",
    "scoreVisualCandidate",
    "searchVisualCandidates",
    "resolveVisual",
  ] as const) {
    assert.ok(name in visualsDomain, `missing visuals export ${name}`);
  }

  for (const name of [
    "arpabetToPhonetics",
    "lookupCmuVariants",
    "ipaToSpanishApprox",
    "resolveWordPhonetics",
    "isHeteronymWord",
    "normalizeKokoroPhonemes",
  ] as const) {
    assert.ok(name in phoneticsDomain, `missing phonetics export ${name}`);
  }
});

test("deck storage enforces lease fencing, append deduplication, card edit audio invalidation and review idempotency", async (t) => {
  await createMemoryDatabase(t);
  const owner = randomUUID();

  assert.equal(
    decksStorage.isTransientDeckStorageError(
      Object.assign(new Error("reset"), { code: "ECONNRESET" }),
    ),
    true,
  );
  assert.equal(
    decksStorage.isTransientDeckStorageError(new Error("syntax error")),
    false,
  );

  // Enqueue, claim, fence, pause and reject stale lease writes
  const requestId = randomUUID();
  const enqueued = await decksStorage.enqueue(owner, {
    requestId,
    title: "Fencing test",
    level: "B1",
    maxCards: 5,
    voice: "af_heart",
    speed: 1,
    source: { kind: "text", text: "The traveler lifted the lantern." },
  });
  assert.equal(enqueued, requestId);

  const job = await decksStorage.claimJob();
  assert.ok(job);
  assert.equal(job.id, requestId);

  await decksStorage.saveGenerationPlan(job, {
    text: "The traveler lifted the lantern.",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  });

  const card1 = makeStudyCard({
    senseId: "lantern:noun:lamp",
    mediaCheckpoint: { image: false, audio: false },
  });
  await decksStorage.touchJob(
    job,
    "saving",
    { done: 1, total: 1 },
    [card1],
    null,
  );

  await decksStorage.checkpointCardMedia(
    job,
    "audio",
    { done: 1, total: 1 },
    { ...card1, mediaCheckpoint: { image: false, audio: true } },
  );

  // Revoking the lease via pauseDeck must fence out further worker writes
  assert.equal(await decksStorage.pauseDeck(owner, requestId, false), true);
  await assert.rejects(
    decksStorage.touchJob(job, "saving", { done: 1, total: 1 }),
    /Job lease expired/,
  );

  // Retry + re-claim issues a fresh lease token and finishes cleanly
  assert.equal(await decksStorage.retryDeck(owner, requestId, false), true);
  const reclaimed = await decksStorage.claimJob();
  assert.ok(reclaimed);
  assert.notEqual(reclaimed.token, job.token);
  await decksStorage.finishJob(reclaimed, {
    cards: [card1],
    sourceUrl: null,
    progress: { done: 1, total: 1 },
  });

  // Optimistic revision check + selective audio invalidation on edit
  const staleEdit = await decksStorage.updateCard(owner, requestId, card1.id, {
    revision: 99,
    translation: "farol",
    sourceTranslation: "El viajero levantó el farol.",
  });
  assert.equal(staleEdit, "conflict");

  const updated = await decksStorage.updateCard(owner, requestId, card1.id, {
    revision: 1,
    originalForm: "lanterns",
    sourceText: "The traveler lifted the lanterns near the bridge.",
    translation: "linternas",
    sourceTranslation: "El viajero levantó las linternas cerca del puente.",
  });
  assert.ok(updated && updated !== "conflict");
  assert.equal(updated.revision, 2);
  // Word and source audio invalidated because originalForm and sourceText changed; example preserved
  assert.deepEqual(
    updated.audio?.map((clip) => clip.role),
    ["example"],
  );
  assert.equal(updated.audioStatus, "partial");

  // Idempotent review recording + schedule conflict protection
  const eventId = randomUUID();
  const firstReview = await decksStorage.recordReview(
    owner,
    requestId,
    card1.id,
    eventId,
    "good",
    1500,
    0,
  );
  assert.ok(firstReview && firstReview !== "schedule-conflict");
  const replay = await decksStorage.recordReview(
    owner,
    requestId,
    card1.id,
    eventId,
    "good",
    1500,
    0,
  );
  assert.deepEqual(replay, firstReview);

  const conflict = await decksStorage.recordReview(
    owner,
    requestId,
    card1.id,
    randomUUID(),
    "good",
    1200,
    0,
  );
  assert.equal(conflict, "schedule-conflict");

  // Cross-deck moveCard preserves review state and prevents duplicate sense
  const targetDeckId = randomUUID();
  await decksStorage.createEmptyDeck(
    owner,
    targetDeckId,
    "Destino",
    "af_heart",
  );
  assert.equal(
    await decksStorage.moveCard(owner, requestId, targetDeckId, card1.id),
    true,
  );
  const sourceDetail = await decksStorage.getDeck(owner, requestId);
  const targetDetail = await decksStorage.getDeck(owner, targetDeckId);
  assert.equal(sourceDetail?.cards.length, 0);
  assert.equal(targetDetail?.cards.length, 1);
  assert.equal(
    targetDetail?.reviewStates?.[card1.id],
    firstReview.intervalDays,
  );

  // Append job deduplicates existing senses on target deck
  const appendId = randomUUID();
  await decksStorage.enqueue(
    owner,
    {
      requestId: appendId,
      title: "Append",
      level: "B1",
      maxCards: 2,
      voice: "af_heart",
      speed: 1,
      source: { kind: "text", text: "The lantern and compass guided them." },
    },
    targetDeckId,
  );
  const appendJob = await decksStorage.claimJob();
  assert.ok(appendJob);
  const card2 = makeStudyCard({
    senseId: "compass:noun:navigation-tool",
    lemma: "compass",
    originalForm: "compass",
    translation: "brújula",
  });
  await decksStorage.finishJob(appendJob, {
    cards: [makeStudyCard({ senseId: "lantern:noun:lamp" }), card2],
    sourceUrl: "https://example.org/story",
    progress: { done: 2, total: 2 },
  });
  const appendedTarget = await decksStorage.getDeck(owner, targetDeckId);
  assert.equal(appendedTarget?.cards.length, 2);
  assert.equal(
    appendedTarget?.cards.find(
      (c) => c.senseId === "compass:noun:navigation-tool",
    )?.sourceUrl,
    "https://example.org/story",
  );
});

test("generateDeck preserves batch sizing, legacy resume deduplication and safe error messages", async () => {
  const seenBatchSizes: number[] = [];
  const provider: LanguageModelProvider = {
    id: "characterization-combined",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "local",
    combinedLearning: true,
    async generate({ data }) {
      const payload = data as {
        candidates?: Array<{ candidate: number; lemma: string; form: string }>;
      };
      const items = payload.candidates ?? [];
      seenBatchSizes.push(items.length);
      return {
        entries: items.map((item) => ({
          candidate: item.candidate,
          partOfSpeech: "noun",
          gloss: `sense of ${item.lemma}`,
          spanishMeaning: `sentido-${item.lemma}`,
          spanishOriginal: `La oración original menciona ${item.lemma} con claridad.`,
          example: `We examined the ${item.lemma} carefully yesterday.`,
          spanishExample: `Examinamos el ${item.lemma} cuidadosamente ayer.`,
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
    },
  };

  const words = ["apple", "bridge", "candle", "drum", "flower", "garden"];
  const text = words
    .map((word) => `The quiet scholar placed the ${word} beside the window.`)
    .join(" ");
  const existingApple = makeStudyCard({
    lemma: "apple",
    originalForm: "apple",
    senseId: "apple:noun:sense-of-apple",
    generationCandidateKey: "s1:apple", // legacy key without @start-end
    evidence: {
      sentenceId: "s1",
      text: "The quiet scholar placed the apple beside the window.",
      start: 0,
      targetOffset: 29,
      originalQuote: "The quiet scholar placed the apple beside the window.",
      translation: "El erudito colocó la manzana junto a la ventana.",
    },
    mediaCheckpoint: { image: true, audio: true },
  });

  const result = await generateWorkflow.generateDeck(
    {
      requestId: randomUUID(),
      title: "Resume characterization",
      level: "B1",
      maxCards: 6,
      voice: "af_heart",
      speed: 1,
      source: { kind: "text", text },
    },
    async () => {},
    AbortSignal.timeout(10_000),
    {
      languageModel: provider,
      existingCards: [existingApple],
      plan: {
        text,
        sourceUrl: null,
        candidates: words.map((word, index) => ({
          lemma: word,
          form: word,
          sentenceId: `s${index + 1}`,
        })),
      },
      skipAudio: true,
    },
  );

  // Existing apple was deduplicated via legacy key; remaining 5 processed in one combined batch of <= 8
  assert.equal(result.cards.length, 6);
  assert.deepEqual(seenBatchSizes, [5]);
  assert.equal(
    generateWorkflow.safeGenerationMessage(
      new Error("El texto necesita al menos una oración."),
    ),
    "El texto necesita al menos una oración.",
  );
  assert.equal(
    generateWorkflow.safeGenerationMessage(new Error("internal pg stack")),
    "No se pudo terminar el deck. Comprueba los servicios e inténtalo de nuevo.",
  );
});
