import assert from "node:assert/strict";
import test from "node:test";
import { spanInPassage } from "../app/components/reader/selection/reader-selection.ts";

test("spanInPassage highlights words and separators continuously inside a single paragraph", () => {
  const passage = { paragraph: 3, start: 4, endParagraph: 3, end: 17 };

  assert.equal(spanInPassage(passage, 3, 0, 3), false);
  assert.equal(spanInPassage(passage, 3, 3, 4), false);
  assert.equal(spanInPassage(passage, 3, 4, 12), true);
  assert.equal(spanInPassage(passage, 3, 12, 14), true);
  assert.equal(spanInPassage(passage, 3, 14, 17), true);
  assert.equal(spanInPassage(passage, 3, 17, 18), false);
  assert.equal(spanInPassage(passage, 3, 18, 24), false);
});

test("spanInPassage covers multi-paragraph ranges including trailing text and leading gaps", () => {
  const passage = { paragraph: 2, start: 10, endParagraph: 4, end: 6 };

  assert.equal(spanInPassage(passage, 1, 0, 20), false);
  assert.equal(spanInPassage(passage, 2, 0, 10), false);
  assert.equal(spanInPassage(passage, 2, 10, 40), true);
  assert.equal(spanInPassage(passage, 3, 0, 15), true);
  assert.equal(spanInPassage(passage, 4, 0, 6), true);
  assert.equal(spanInPassage(passage, 4, 6, 12), false);
  assert.equal(spanInPassage(undefined, 2, 10, 20), false);
});
