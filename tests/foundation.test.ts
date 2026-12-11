import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  requestSchema,
  validateDeckResult,
  type Card,
} from "../src/domain/contracts.ts";
import { providerOrder, type Provider } from "../src/domain/providers.ts";
import { CardStore } from "../src/storage/cards.ts";
import { nextReview } from "../src/domain/review.ts";
import { normalizePassage } from "../src/domain/stages.ts";

const fixture = JSON.parse(
  await readFile(new URL("../fixtures/spike-a.json", import.meta.url), "utf8"),
);
const request = requestSchema.parse(fixture.request);
if (request.source.kind !== "text") throw new Error("Expected pasted text");
const sourceText = request.source.text;

test("keeps English titles and leading initials in their source sentences", () => {
  const passage = normalizePassage(
    "  🧭 Dr.  Álvarez paid $3.50.\r\n\r\nJ. R. Tolkien wrote, “Go!” Ms. Jones stayed.  ",
  );
  assert.deepEqual(
    passage.sentences.map(({ id, text }) => [id, text]),
    [
      ["s1", "🧭 Dr.  Álvarez paid $3.50."],
      ["s2", "J. R. Tolkien wrote, “Go!”"],
      ["s3", "Ms. Jones stayed."],
    ],
  );
  for (const { start, text } of passage.sentences) {
    assert.equal(passage.text.slice(start, start + text.length), text);
  }
});

test("keeps paragraph and line boundaries after an abbreviation", () => {
  const passage = normalizePassage("The label read Dr.\r\n\r\nSmith left.");
  assert.deepEqual(passage.sentences, [
    { id: "s1", start: 0, text: "The label read Dr." },
    { id: "s2", start: 20, text: "Smith left." },
  ]);
});

test("validates the Deska agent result against its original paragraph", () => {
  const passage = normalizePassage(sourceText);
  const { cards } = validateDeckResult(request, passage.text, fixture.result);
  assert.equal(cards.length, 2);
  for (const card of cards) {
    const sentence = passage.sentences.find(
      (item) => item.id === card.evidence.sentenceId,
    );
    assert.equal(sentence?.start, card.evidence.start);
    assert.equal(sentence?.text, card.evidence.text);
  }
  const invalid = structuredClone(fixture.result);
  invalid.cards[0].evidence.start = 1;
  assert.throws(
    () => validateDeckResult(request, sourceText, invalid),
    /does not match the source/,
  );
  const unsupported = structuredClone(fixture.result);
  unsupported.cards[0].classification.cefr = {
    origin: "source",
    value: "B2",
    version: "v1",
    reference: "https://example.org/lexicon",
  };
  assert.throws(
    () => validateDeckResult(request, sourceText, unsupported),
    /independent lexical verification/,
  );
});

test("selects a compatible provider without entering paid usage", () => {
  const providers: Provider[] = [
    {
      id: "paid",
      capabilities: ["structuredOutput"],
      billingMode: "metered",
      requiresApiKey: true,
    },
    {
      id: "chat",
      capabilities: ["structuredOutput"],
      billingMode: "existing-plan",
      requiresApiKey: false,
    },
    {
      id: "local",
      capabilities: ["structuredOutput", "localExecution"],
      billingMode: "local",
      requiresApiKey: false,
    },
  ];
  const selected = providerOrder(providers, {
    ids: ["paid", "missing", "chat", "local"],
    capabilities: ["structuredOutput"],
    allowExistingPlan: false,
  });
  assert.deepEqual(
    selected.map((provider) => provider.id),
    ["local"],
  );
});

test("persists a contextual card to PostgreSQL storage across instance reopen", async () => {
  const started = performance.now();
  const directory = await mkdtemp(join(tmpdir(), "vokai-pg-"));
  let database: PGlite | undefined;
  try {
    const ddl = await readFile(
      new URL("../db/001_contextual_card.sql", import.meta.url),
      "utf8",
    );
    database = new PGlite(directory);
    const card: Card = {
      ...validateDeckResult(request, sourceText, fixture.result).cards[0],
      image: {
        source: "commons",
        sourceUrl:
          "https://commons.wikimedia.org/wiki/File:An_Infantryman_Drawing_his_Sword_MET_DP803127.jpg",
        imageUrl:
          "https://commons.wikimedia.org/wiki/Special:FilePath/An_Infantryman_Drawing_his_Sword_MET_DP803127.jpg",
        title: "An Infantryman Drawing his Sword",
        creator: "Jacob Matthias Weyer",
        license: "CC0",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        retrievedAt: "2026-12-10T00:00:00Z",
      },
      audio: [
        {
          role: "word",
          assetKey: "word.wav",
          locale: "en-US",
          voice: "af_heart",
          speed: 1,
          provider: "kokoro",
        },
        {
          role: "source",
          assetKey: "source.wav",
          locale: "en-US",
          voice: "af_heart",
          speed: 1,
          provider: "kokoro",
        },
        {
          role: "example",
          exampleIndex: 0,
          assetKey: "example.wav",
          locale: "en-GB",
          voice: "bf_emma",
          speed: 1,
          provider: "kokoro",
        },
      ],
    };
    await database.exec(ddl);
    const store = new CardStore((sql, args) => database!.query(sql, args));
    assert.equal(await store.insert("reader-01", card), true);
    assert.equal(
      await store.insert("reader-01", { ...card, translation: "otro" }),
      false,
    );
    await database.close();
    database = new PGlite(directory);
    const reopened = new CardStore((sql, args) => database!.query(sql, args));
    assert.deepEqual(await reopened.find("reader-01", card.id), card);
    assert.equal(await reopened.find("reader-02", card.id), undefined);
    console.log(
      "PostgreSQL engine disk round trip: " +
        Math.round(performance.now() - started) +
        " ms",
    );
  } finally {
    await database?.close();
    await rm(directory, { recursive: true });
  }
});

test("schedules a short lapse and a bounded remembered interval", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  assert.equal(
    nextReview(now, "again", 7).dueAt.toISOString(),
    "2026-12-10T00:10:00.000Z",
  );
  assert.equal(nextReview(now, "remembered", 0).intervalDays, 1);
  assert.equal(nextReview(now, "remembered", 60).intervalDays, 90);
});
