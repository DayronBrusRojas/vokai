import assert from "node:assert/strict";
import test from "node:test";
import { createDeckSchema } from "../src/domain/decks.ts";
import { requestSchema } from "../src/domain/contracts.ts";
import { nextReview } from "../src/domain/review.ts";
import { sharesVisualSubject } from "../src/domain/visuals.ts";
import { pronunciationInput } from "../src/providers/kokoro.ts";
import { extractSource } from "../src/workflow/source.ts";

test("an unrelated image cannot match the vocabulary subject", () => {
  assert.equal(
    sharesVisualSubject("telescope", "Enbrighten LED Camping Lantern"),
    false,
  );
  assert.equal(
    sharesVisualSubject("telescope", "Astronomical telescopes"),
    true,
  );
  assert.equal(sharesVisualSubject("red fox", "Fox drinking by a lake"), false);
  assert.equal(
    sharesVisualSubject("red fox", "Red Fox drinking from a lake"),
    true,
  );
});

test("the 100-card limit applies to standalone generation", () => {
  const input = {
    requestId: "6a9355dc-1d2e-4575-b4bd-27fff84e3ef6",
    title: "Fox",
    source: { kind: "text", text: "A red fox crossed the wood at dawn." },
    level: "B1",
    maxCards: 101,
  };
  assert.equal(createDeckSchema.safeParse(input).success, false);
  assert.equal(
    createDeckSchema.safeParse({ ...input, maxCards: 100 }).success,
    true,
  );
  assert.equal(
    requestSchema.safeParse({
      ...input,
      version: 1,
      target: "en",
      native: "es",
    }).success,
    true,
  );
});

test("four ratings retain separate scheduling behavior", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  assert.equal(
    nextReview(now, "again", 10).dueAt.toISOString(),
    "2026-12-10T00:10:00.000Z",
  );
  assert.deepEqual(
    ["hard", "good", "easy"].map(
      (rating) =>
        nextReview(now, rating as "hard" | "good" | "easy", 10).intervalDays,
    ),
    [12, 20, 30],
  );
});

test("a contextual pronunciation override is scoped to evidence", () => {
  assert.equal(pronunciationInput("read", "I read it yesterday."), "red");
  assert.equal(pronunciationInput("lead", "The metal is lead."), "led");
  assert.equal(pronunciationInput("record"), undefined);
  assert.equal(pronunciationInput("present"), undefined);
  assert.equal(pronunciationInput("branch"), "branch");
});

test("unapproved article destinations are rejected before a fetch", async () => {
  await assert.rejects(
    extractSource(
      { kind: "url", url: "https://127.0.0.1:8080" },
      AbortSignal.timeout(250),
    ),
    /no está habilitado/,
  );
});
