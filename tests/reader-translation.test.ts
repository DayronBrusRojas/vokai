import assert from "node:assert/strict";
import test from "node:test";
import {
  alignedResolution,
  alignmentStart,
  readerSentences,
  type PreparedSentence,
} from "../src/domain/reader-translation.ts";

test("keeps paragraph offsets and aligns a phrase only to its exact occurrence", () => {
  const paragraph = "  Dr. Ellis went home. She gave up the search.";
  const [, sentence] = readerSentences(paragraph, 3);
  const start = paragraph.indexOf("gave up");
  const prepared: PreparedSentence = {
    translation: "Ella abandonó la búsqueda.",
    alignments: [
      {
        form: "gave up",
        lemma: "give up",
        partOfSpeech: "phrase",
        meaning: "abandonar",
        gloss: "stop trying",
      },
    ],
  };
  const location = { chapter: 0, paragraph: 3, start, end: start + 7 };
  assert.equal(sentence.text, "She gave up the search.");
  assert.equal(sentence.start, paragraph.indexOf(sentence.text));
  assert.equal(
    alignedResolution(sentence, prepared, location)?.lemma,
    "give up",
  );
  assert.equal(
    alignedResolution(sentence, prepared, { ...location, end: start + 4 }),
    undefined,
  );
  assert.equal(alignmentStart("The bank faces another bank.", "bank"), -1);
  assert.equal(alignmentStart("A banknote was missing.", "bank"), -1);
});
