import assert from "node:assert/strict";
import test from "node:test";
import { replayGeneration } from "../scripts/benchmark-generation.ts";

test("bounded repairs preserve the same pairs as a valid combined result", async () => {
  const control = await replayGeneration("valid");
  const repaired = await replayGeneration("missing");
  assert.equal(control.calls.length, 1);
  assert.equal(control.cards.length, 4);
  assert.equal(repaired.calls.length, 3);
  assert.equal(repaired.metrics?.repairCalls, 2);
  assert.deepEqual(new Map(repaired.cards), new Map(control.cards));
});
test("a conflicting grouped response isolates retries to unresolved IDs", async () => {
  const replay = await replayGeneration("conflict");
  assert.equal(replay.cards.length, 4);
  assert.equal(replay.calls.length, 7);
  for (const [word, translation] of replay.cards)
    assert.equal(translation, "objeto " + word);
  assert.deepEqual(
    replay.calls.filter((call) => call.length === 2),
    [
      ["meanings", "lantern"],
      ["meanings", "beacon"],
      ["translations", "anchor"],
      ["translations", "compass"],
    ],
  );
});
test("eight-item follow-up batches fit the four-entry repair contracts", async () => {
  const replay = await replayGeneration("missing", 0, 12);
  assert.equal(replay.cards.length, 12);
  assert.equal(replay.calls.length, 8);
  assert.ok(
    replay.calls.every(
      ([task, ...words]) => task === "combined" || words.length <= 4,
    ),
  );
});
