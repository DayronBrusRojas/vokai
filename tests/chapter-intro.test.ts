import assert from "node:assert/strict";
import test from "node:test";
import { chapterIntroCount } from "../src/modules/chapter-intro/policy.ts";

test("counts only leading punctuation and decorative web novel artifacts", () => {
  assert.equal(
    chapterIntroCount(["/: _", ": ://./", "◈     ◈", "The door opened."]),
    3,
  );
});

test("recognizes common publication and navigation lines", () => {
  assert.equal(
    chapterIntroCount([
      "Author: A. Writer",
      "Published: 2025-04-12",
      "Previous | Contents | Next",
      "Chapter 1: The Beginning",
      "A real opening sentence.",
    ]),
    3,
  );
});

test("preserves ordinary prose and stops counting after its first paragraph", () => {
  assert.equal(chapterIntroCount(["Once upon a time.", "Author: someone"]), 0);
  assert.equal(chapterIntroCount(["---", "A real opening.", "◈ ◈"]), 1);
});

test("handles empty and all-noise chapters", () => {
  assert.equal(chapterIntroCount([]), 0);
  assert.equal(chapterIntroCount(["/", "◈     ◈"]), 2);
});

test("keeps publisher credits, links and duplicate titles out of the story", () => {
  const intro = [
    "Sample Translations",
    "Translator/Editor: A",
    "Discord: https://example.org",
    "◈ Sample Novel ◈",
    "Chapter 7: Winter",
    "──────",
  ];
  assert.equal(chapterIntroCount([...intro, "The light faded.", "◈"]), 6);
  for (const text of [
    "Home",
    "Chapter 7: Winter",
    "Lost in translation",
    "Posted a letter yesterday.",
  ])
    assert.equal(chapterIntroCount([text]), 0);
});
