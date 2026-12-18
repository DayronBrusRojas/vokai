import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { ImageAsset } from "../src/domain/contracts.ts";
import type { StudyCard } from "../src/domain/decks.ts";
import {
  DEFAULT_MEDIA_MAX_ATTEMPTS,
  isCardMediaRecoverable,
  mergeAudioClips,
} from "../src/domain/decks.ts";
import type { ImageSearchProvider } from "../src/domain/providers.ts";
import {
  checkpointCardMedia,
  claimJob,
  retryDeck,
  enqueue,
} from "../src/storage/decks.ts";
import { generateDeck } from "../src/workflow/generate.ts";

import {
  lanternReplay as fakeProvider,
  lanternInput as baseInput,
} from "../scripts/demo/lantern.ts";
async function createPglitePool() {
  const db = new PGlite();
  const files = (await readdir("db"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`db/${file}`, "utf8"));
  }
  const previousUrl = process.env.DATABASE_URL;
  const globalStore = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const previousPool = globalStore.vokaiPool;
  process.env.DATABASE_URL = "in-memory";
  globalStore.vokaiPool = {
    query: (text: string, params?: unknown[]) => db.query(text, params),
    connect: async () => ({
      query: (text: string, params?: unknown[]) => db.query(text, params),
      release() {},
    }),
  };
  return {
    db,
    async close() {
      if (previousPool === undefined) delete globalStore.vokaiPool;
      else globalStore.vokaiPool = previousPool;
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
      await db.close();
    },
  };
}

test("H05-1 & H05-2: 2 ok + 1 transient failure marks audio partial (checkpoint=false), resume regenerates only missing clip", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  let calls = 0;
  const first = await generateDeck(
    input,
    async () => {},
    new AbortController().signal,
    {
      languageModel: fakeProvider(),
      plan,
      searches: [],
      async renderAudio(text) {
        calls++;
        if (calls === 3) throw new Error("transient synthesis failure");
        return `clip-${calls}-${text.length}`;
      },
    },
  );
  const partialCard = first.cards[0];
  assert.equal(calls, 3);
  assert.equal(partialCard.audio?.length, 2);
  assert.equal(partialCard.audioStatus, "partial");
  assert.equal(partialCard.mediaCheckpoint?.audio, false);
  assert.equal(partialCard.mediaCheckpoint?.audioRecovery?.state, "partial");
  assert.equal(partialCard.mediaCheckpoint?.audioRecovery?.attempts, 1);
  assert.equal(
    partialCard.mediaCheckpoint?.audioRecovery?.maxAttempts,
    DEFAULT_MEDIA_MAX_ATTEMPTS,
  );
  assert.equal(
    partialCard.mediaCheckpoint?.audioRecovery?.lastErrorKind,
    "temporary",
  );
  assert.ok(partialCard.mediaCheckpoint?.audioRecovery?.nextRetryAt);

  const dueAt =
    Date.parse(partialCard.mediaCheckpoint!.audioRecovery!.nextRetryAt!) + 1;
  const savedKeys = partialCard.audio!.map((clip) => clip.assetKey);
  const resumeTexts: string[] = [];
  const resumed = await generateDeck(
    input,
    async () => {},
    new AbortController().signal,
    {
      languageModel: fakeProvider(),
      plan,
      existingCards: [structuredClone(partialCard)],
      searches: [],
      now: dueAt,
      async renderAudio(text) {
        resumeTexts.push(text);
        return "clip-3-recovered";
      },
    },
  );
  assert.deepEqual(resumeTexts, ["A brass lantern lit the narrow alley."]);
  const recovered = resumed.cards[0];
  assert.equal(recovered.id, partialCard.id);
  assert.equal(recovered.audioStatus, "ready");
  assert.equal(recovered.mediaCheckpoint?.audio, true);
  assert.equal(recovered.mediaCheckpoint?.audioRecovery?.state, "available");
  assert.deepEqual(
    recovered.audio!.slice(0, 2).map((clip) => clip.assetKey),
    savedKeys,
  );
  assert.equal(recovered.audio![2].assetKey, "clip-3-recovered");
});

test("H05-3: permanent synthesis failure halts retries immediately without infinite loop", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  let calls = 0;
  const first = await generateDeck(
    input,
    async () => {},
    new AbortController().signal,
    {
      languageModel: fakeProvider(),
      plan,
      searches: [],
      async renderAudio() {
        calls++;
        if (calls === 2) {
          throw new TypeError("Unsupported voice configuration");
        }
        return `ok-${calls}`;
      },
    },
  );
  const card = first.cards[0];
  assert.equal(card.audioStatus, "partial");
  assert.equal(card.mediaCheckpoint?.audio, true);
  assert.equal(card.mediaCheckpoint?.audioRecovery?.state, "permanent_failure");
  assert.equal(card.mediaCheckpoint?.audioRecovery?.lastErrorKind, "permanent");
  assert.equal(isCardMediaRecoverable(card, "audio"), false);

  let resumeCalls = 0;
  await generateDeck(input, async () => {}, new AbortController().signal, {
    languageModel: fakeProvider(),
    plan,
    existingCards: [structuredClone(card)],
    searches: [],
    now: Date.now() + 600_000,
    async renderAudio() {
      resumeCalls++;
      return "should-not-run";
    },
  });
  assert.equal(resumeCalls, 0);
});

test("H05-4: retries exhaust after maxAttempts and stop automatic recovery", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  let card: StudyCard | undefined;
  let now = Date.parse("2026-01-01T00:00:00.000Z");

  for (let attempt = 1; attempt <= DEFAULT_MEDIA_MAX_ATTEMPTS; attempt++) {
    const result = await generateDeck(
      input,
      async () => {},
      new AbortController().signal,
      {
        languageModel: fakeProvider(),
        plan,
        existingCards: card ? [structuredClone(card)] : undefined,
        searches: [],
        now,
        async renderAudio() {
          throw new Error("temporary failure");
        },
      },
    );
    card = result.cards[0];
    assert.equal(card.mediaCheckpoint?.audioRecovery?.attempts, attempt);
    if (attempt < DEFAULT_MEDIA_MAX_ATTEMPTS) {
      assert.equal(card.mediaCheckpoint?.audio, false);
      assert.equal(
        card.mediaCheckpoint?.audioRecovery?.state,
        "retryable_failure",
      );
      now = Date.parse(card.mediaCheckpoint!.audioRecovery!.nextRetryAt!) + 1;
    } else {
      assert.equal(card.mediaCheckpoint?.audio, true);
      assert.equal(card.mediaCheckpoint?.audioRecovery?.state, "exhausted");
    }
  }

  let extraCalls = 0;
  await generateDeck(input, async () => {}, new AbortController().signal, {
    languageModel: fakeProvider(),
    plan,
    existingCards: [structuredClone(card!)],
    searches: [],
    now: now + 3_600_000,
    async renderAudio() {
      extraCalls++;
      return "should-not-run";
    },
  });
  assert.equal(extraCalls, 0);
});

test("H05-5 & H05-9: PGlite persists partial recovery without overwriting user edits and rejects stale worker lease", async (t) => {
  const { db, close } = await createPglitePool();
  t.after(close);

  const owner = crypto.randomUUID();
  const input = baseInput();
  await enqueue(owner, input);
  const job = await claimJob();
  assert.ok(job);

  const initialCard = (
    await generateDeck(input, async () => {}, new AbortController().signal, {
      languageModel: fakeProvider(),
      searches: [],
      async renderAudio(text) {
        if (text.includes("alley")) throw new Error("temporary");
        return `clip-${text.length}`;
      },
    })
  ).cards[0];

  // Simulate persisted card that already contains a user edit.
  const editedCard: StudyCard = {
    ...structuredClone(initialCard),
    gloss: "user edited gloss",
    translation: "linterna editada",
    revision: 4,
  };
  await db.query(
    "UPDATE vokai_deck SET cards=$3::jsonb, generation_plan=$4::jsonb WHERE owner_id=$1 AND id=$2",
    [
      owner,
      job.id,
      JSON.stringify([editedCard]),
      JSON.stringify({
        text: input.source.kind === "text" ? input.source.text : "",
        sourceUrl: null,
        candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
      }),
    ],
  );

  // Worker checkpoints partial audio: must persist audio=false (NOT hardcoded true) and keep user edits.
  await checkpointCardMedia(job, "audio", { done: 1, total: 1 }, initialCard);
  const {
    rows: [rowAfterPartial],
  } = await db.query<{ cards: StudyCard[] }>(
    "SELECT cards FROM vokai_deck WHERE owner_id=$1 AND id=$2",
    [owner, job.id],
  );
  assert.equal(rowAfterPartial.cards[0].gloss, "user edited gloss");
  assert.equal(rowAfterPartial.cards[0].translation, "linterna editada");
  assert.equal(rowAfterPartial.cards[0].revision, 4);
  assert.equal(rowAfterPartial.cards[0].mediaCheckpoint?.audio, false);
  assert.equal(
    rowAfterPartial.cards[0].mediaCheckpoint?.audioRecovery?.state,
    "partial",
  );

  // Stale worker lease cannot overwrite persisted card.
  const staleJob = { ...job, token: crypto.randomUUID() };
  await assert.rejects(
    checkpointCardMedia(
      staleJob,
      "audio",
      { done: 1, total: 1 },
      { ...initialCard, audioStatus: "ready" },
    ),
    /lease expired/i,
  );

  // Only a due recovery is eligible for an automatic claim.
  await db.query(
    "UPDATE vokai_deck SET stage='completed', lease_token=NULL, lease_until=NULL WHERE owner_id=$1 AND id=$2",
    [owner, job.id],
  );
  await db.query(
    "UPDATE vokai_deck SET cards=jsonb_set(cards,'{0,mediaCheckpoint,audioRecovery,nextRetryAt}',to_jsonb((now()+interval '1 day')::text)) WHERE id=$1",
    [job.id],
  );
  assert.equal(await claimJob(), undefined);
  await db.query(
    "UPDATE vokai_deck SET cards=jsonb_set(cards,'{0,mediaCheckpoint,audioRecovery,nextRetryAt}',to_jsonb((now()-interval '1 second')::text)) WHERE id=$1",
    [job.id],
  );
  assert.equal((await claimJob())?.id, job.id);
  await db.query(
    "UPDATE vokai_deck SET stage='completed',lease_token=NULL,lease_until=NULL WHERE id=$1",
    [job.id],
  );
  assert.equal(await retryDeck(owner, job.id, true), true);
});

test("H05-6: backoff skips immediate duplicate call and mergeAudioClips is idempotent", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  const t0 = Date.parse("2026-01-01T00:00:00.000Z");
  const first = await generateDeck(
    input,
    async () => {},
    new AbortController().signal,
    {
      languageModel: fakeProvider(),
      plan,
      searches: [],
      now: t0,
      async renderAudio() {
        throw new Error("temporary failure");
      },
    },
  );
  let duplicateCalls = 0;
  await generateDeck(input, async () => {}, new AbortController().signal, {
    languageModel: fakeProvider(),
    plan,
    existingCards: [structuredClone(first.cards[0])],
    searches: [],
    now: t0 + 100,
    async renderAudio() {
      duplicateCalls++;
      return "too-soon";
    },
  });
  assert.equal(duplicateCalls, 0);

  const clipA = {
    role: "word" as const,
    assetKey: "a",
    locale: "en-US" as const,
    voice: "af_heart" as const,
    speed: 1,
    provider: "kokoro" as const,
  };
  const merged = mergeAudioClips([clipA], [clipA, { ...clipA, assetKey: "b" }]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].assetKey, "a");
});

test("H05-7: legacy partial cards recover missing clips while legacy manual cards stay untouched", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  const generated = (
    await generateDeck(input, async () => {}, new AbortController().signal, {
      languageModel: fakeProvider(),
      plan,
      skipAudio: true,
      searches: [],
    })
  ).cards[0];

  const legacyPartial: StudyCard = {
    ...generated,
    audio: [
      {
        role: "word",
        assetKey: "legacy-word",
        locale: "en-US",
        voice: "af_heart",
        speed: 1,
        provider: "kokoro",
      },
    ],
    audioStatus: "partial",
    mediaCheckpoint: { image: true, audio: true },
  };
  const manualLegacy: StudyCard = {
    ...generated,
    id: crypto.randomUUID(),
    audio: [],
    audioStatus: "unavailable",
    mediaCheckpoint: undefined,
  };

  assert.equal(isCardMediaRecoverable(legacyPartial, "audio"), true);
  assert.equal(isCardMediaRecoverable(manualLegacy, "audio"), false);

  const rendered: string[] = [];
  const resumed = await generateDeck(
    input,
    async () => {},
    new AbortController().signal,
    {
      languageModel: fakeProvider(),
      plan,
      existingCards: [legacyPartial, manualLegacy],
      searches: [],
      async renderAudio(text) {
        rendered.push(text);
        return `recovered-${rendered.length}`;
      },
    },
  );
  assert.equal(rendered.length, 2);
  assert.equal(resumed.cards[0].audioStatus, "ready");
  assert.equal(resumed.cards[0].mediaCheckpoint?.audio, true);
  assert.equal(resumed.cards[0].audio![0].assetKey, "legacy-word");
  assert.equal(resumed.cards[1].audioStatus, "unavailable");
});

test("H05-8: storage write failure propagates instead of swallowing checkpoint failure", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  const storageErr = Object.assign(new Error("connection terminated"), {
    code: "57P01",
  });
  await assert.rejects(
    generateDeck(input, async () => {}, new AbortController().signal, {
      languageModel: fakeProvider(),
      plan,
      searches: [],
      async renderAudio() {
        return "clip-1";
      },
      async saveMedia() {
        throw storageErr;
      },
    }),
    (error) => error === storageErr,
  );
});

test("H05-10: omitted and clean no-match optional images are terminal; transient search/timeout errors are recoverable", async () => {
  const input = baseInput();
  const plan = {
    text: input.source.kind === "text" ? input.source.text : "",
    sourceUrl: null,
    candidates: [{ lemma: "lantern", form: "lantern", sentenceId: "s1" }],
  };
  const baseCard = (
    await generateDeck(input, async () => {}, new AbortController().signal, {
      languageModel: fakeProvider(),
      plan,
      skipAudio: true,
      searches: [],
    })
  ).cards[0];

  assert.equal(baseCard.imageStatus, "omitted");
  assert.equal(baseCard.mediaCheckpoint?.image, true);
  assert.equal(baseCard.mediaCheckpoint?.imageRecovery?.state, "omitted");
  assert.equal(isCardMediaRecoverable(baseCard, "image"), false);

  const optionalCard: StudyCard = {
    ...structuredClone(baseCard),
    imageStatus: "pending",
    mediaCheckpoint: { image: false, audio: true },
    visual: {
      senseId: baseCard.senseId,
      visualStrategy: "search",
      targetConcept: "lantern",
      visualDescription: "brass lantern",
      concept: "lantern",
      searchQuery: "lantern",
      searchQueries: ["lantern"],
      alternatives: [],
      sceneKeywords: [],
      avoidTerms: [],
      requiredVisualElements: [],
      forbiddenAssociations: [],
      reasoning: "Optional visual.",
      confidence: 0.7,
      generationPrompt: "brass lantern",
      relevanceCriteria: ["lantern"],
      suitability: "optional",
    },
  };

  let emptySearches = 0;
  const emptyProvider: ImageSearchProvider = {
    id: "empty-search",
    capabilities: ["imageSearch"],
    requiresApiKey: false,
    billingMode: "free-tier",
    async search(): Promise<ImageAsset[]> {
      emptySearches++;
      return [];
    },
  };
  const noMatch = (
    await generateDeck(input, async () => {}, new AbortController().signal, {
      languageModel: fakeProvider(),
      plan,
      existingCards: [structuredClone(optionalCard)],
      skipAudio: true,
      searches: [emptyProvider],
    })
  ).cards[0];
  assert.equal(emptySearches, 1);
  assert.equal(noMatch.imageStatus, "unavailable");
  assert.equal(noMatch.mediaCheckpoint?.image, true);
  assert.equal(isCardMediaRecoverable(noMatch, "image"), false);

  let transientSearches = 0;
  const failingProvider: ImageSearchProvider = {
    id: "flaky-search",
    capabilities: ["imageSearch"],
    requiresApiKey: false,
    billingMode: "free-tier",
    async search() {
      transientSearches++;
      throw new Error("socket hang up");
    },
  };
  const transient = (
    await generateDeck(input, async () => {}, new AbortController().signal, {
      languageModel: fakeProvider(),
      plan,
      existingCards: [structuredClone(optionalCard)],
      skipAudio: true,
      searches: [failingProvider],
    })
  ).cards[0];
  assert.equal(transientSearches, 1);
  assert.equal(transient.mediaCheckpoint?.image, false);
  assert.equal(
    transient.mediaCheckpoint?.imageRecovery?.state,
    "retryable_failure",
  );
  assert.equal(isCardMediaRecoverable(transient, "image"), true);
});
