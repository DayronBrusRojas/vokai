import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { lanternReplay, lanternInput } from "./lantern.ts";
import { generateDeck } from "../../src/workflow/generate.ts";
import {
  enqueue,
  claimJob,
  saveGenerationPlan,
  touchJob,
  finishJob,
  getDeck,
  recordReview,
} from "../../src/storage/decks.ts";
import { createPostgresDictionaryStore } from "../../src/storage/dictionary.ts";
import { resolveWordInContext } from "../../src/domain/english-dictionary.ts";

if (process.env.NODE_ENV === "production")
  throw Error("Run the standalone replay outside production.");
const db = new PGlite();
try {
  for (const file of (await readdir("db"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile("db/" + file, "utf8"));
  const query = async (sql: string, params?: unknown[]) => {
    const result = await db.query(sql, params);
    return { ...result, rowCount: result.affectedRows };
  };
  Object.assign(globalThis, {
    vokaiPool: { query, connect: async () => ({ query, release() {} }) },
  });
  process.env.DATABASE_URL = "in-memory";
  globalThis.fetch = async () => {
    throw Error("Replay blocks network fetches");
  };
  const owner = crypto.randomUUID(),
    input = lanternInput();
  assert.ok(input.source.kind === "text");
  const sentence = input.source.text;
  await enqueue(owner, input);
  const job = await claimJob();
  assert.ok(job);
  const result = await generateDeck(
    input,
    (...args) => touchJob(job, ...args),
    new AbortController().signal,
    {
      languageModel: lanternReplay(),
      skipAudio: true,
      searches: [],
      savePlan: (plan) => saveGenerationPlan(job, plan),
    },
  );
  await finishJob(job, result);
  const deck = await getDeck(owner, job.id);
  assert.equal(deck?.cards.length, 1);
  const card = deck!.cards[0];
  assert.equal(card.evidence.originalQuote, sentence);
  const start = card.evidence.targetOffset;
  assert.ok(start !== undefined);
  assert.equal(
    sentence.slice(start, start + card.originalForm.length),
    "lantern",
  );
  const lookup = await resolveWordInContext(
    {
      form: card.originalForm,
      sentence,
      targetStart: start,
      targetEnd: start + card.originalForm.length,
    },
    createPostgresDictionaryStore(),
  );
  assert.ok(lookup);
  assert.ok(deck!.newIds.includes(card.id));
  console.log(
    "Replay sintético · " +
      sentence +
      "\n¿Qué significa " +
      card.originalForm +
      "?\n" +
      card.translation +
      "\nDiccionario local: " +
      lookup.resolution.meaning,
  );
  const review = await recordReview(
    owner,
    job.id,
    card.id,
    crypto.randomUUID(),
    "good",
  );
  assert.ok(review && review !== "schedule-conflict");
  const reopened = await getDeck(owner, job.id);
  assert.ok(reopened && !reopened.newIds.includes(card.id));
  console.log(
    "Repaso de ejemplo registrado: bien. Intervalo: " +
      review.intervalDays +
      (review.intervalDays === 1 ? " día." : " días."),
  );
} finally {
  await db.close();
}
