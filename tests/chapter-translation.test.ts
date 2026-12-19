import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  firstMissing,
  needsTranslation,
  planBatch,
} from "../src/modules/chapter-translation/policy.ts";

test("firstMissing starts at the reader and wraps to the narrative start", () => {
  const done = new Set([2, 3, 4, 5]);
  const isDone = (index: number) => done.has(index);
  assert.equal(firstMissing(8, isDone, 3, 2), 6);
  assert.equal(firstMissing(6, isDone, 3, 2), null);
  assert.equal(
    firstMissing(8, (i) => i !== 2, 5, 2),
    2,
  );
  assert.equal(
    firstMissing(8, () => false, 0, 2),
    2,
  );
});

test("planBatch takes consecutive missing paragraphs within limits", () => {
  const paragraphs = ["a", "b", "c", "d", "e", "f", "g", "h"];
  assert.deepEqual(
    planBatch(paragraphs, (i) => i === 4, 1),
    [1, 2, 3],
  );
  assert.deepEqual(
    planBatch(paragraphs, () => false, 5, 1),
    [5],
  );
  const long = ["x".repeat(2_000), "y".repeat(2_000), "z"];
  assert.deepEqual(
    planBatch(long, () => false, 0),
    [0],
  );
});

test("ornaments need no translation", () => {
  assert.equal(needsTranslation("* * *"), false);
  assert.equal(needsTranslation("◈"), false);
  assert.equal(needsTranslation('"Dead."'), true);
});

test("the literary guide asks for agreement and Spanish dialogue marks", async () => {
  const guide = readFileSync("prompts/literary/v2.md", "utf8");
  assert.match(guide, /—Muerto\./);
  assert.match(guide, /em dash/);
  assert.match(guide, /«…»/);
  const { PROMPT_TASKS } = await import("../prompts/registry.mjs");
  assert.deepEqual(PROMPT_TASKS.readerChapter, {
    version: "v2",
    schemaKey: "paragraphs",
    templateFiles: ["literary"],
    systemLines: [],
  });
  assert.equal(PROMPT_TASKS.readerFragment.schemaKey, "fragmentMeaning");
  const handler = readFileSync("deploy/shared/pilot-handler.mjs", "utf8");
  assert.match(handler, /assembleAuthoritativePrompt/);
  for (const server of ["antigravity", "codex"])
    assert.match(
      readFileSync(`deploy/${server}/server.mjs`, "utf8"),
      /from "\.\.\/shared\/pilot-handler\.mjs"/,
    );
});
