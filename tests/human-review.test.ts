import assert from "node:assert/strict";
import test from "node:test";
import {
  importHumanReview,
  summarizeHumanReview,
} from "../evals/runners/human-review.ts";

const key = {
  format: "vokai-blind-review-key-v2",
  entries: [
    { blindId: "A001", experiment: "compare-v1", provider: "antigravity" },
    { blindId: "B002", experiment: "compare-v1", provider: "codex" },
  ],
};
const ratings = {
  sense: "Correcto",
  translation: "Incorrecto",
  example: "Incierto",
  translated: "Correcto",
} as const;

test("imports partial exports, reports unmatched expected cards, and keeps human counts separate", () => {
  const imported = importHumanReview(
    {
      format: "vokai-blind-review-v2",
      reviews: [
        {
          blindId: "A001",
          complete: true,
          ratings: {
            ...ratings,
            ipa: "Correcto",
            note: "private reviewer note",
          },
        },
        {
          blindId: "B002",
          complete: false,
          ratings: { sense: "Incierto", translation: "" },
        },
      ],
    },
    key,
  );
  assert.equal(imported.expectedReviews, 2);
  assert.equal(imported.receivedReviews, 2);
  assert.equal(imported.unmatchedReviews, 0);
  assert.equal(imported.partialReviews, 1);
  assert.equal(imported.noteCount, 1);
  assert.equal("note" in imported.reviews[0]!.ratings, false);
  const summary = summarizeHumanReview(imported);
  assert.equal(summary.groups.length, 2);
  assert.equal(summary.groups[0]!.criteria.sense.correct, 1);
  assert.equal(
    summary.groups[0]!.criteria.translation.shareMarkedCorrectAmongDecisive,
    0,
  );
  assert.equal(summary.groups[1]!.criteria.translation.unrated, 1);
  assert.match(summary.heuristicResults, /not included/);
});

test("a valid alternate sense can be marked correct without adjudicating context", () => {
  const exported = {
    format: "vokai-blind-review-v2",
    reviews: [
      {
        blindId: "A001",
        complete: true,
        ratings: { ...ratings, note: "Valid noun, selected verb" },
      },
      { blindId: "B002", complete: false, ratings: { sense: "", note: " " } },
    ],
  };
  const original = structuredClone(exported);
  const summary = summarizeHumanReview(importHumanReview(exported, key));
  assert.deepEqual(exported, original);
  assert.equal(
    summary.groups[0]!.criteria.sense.shareMarkedCorrectAmongDecisive,
    1,
  );
  assert.equal(summary.contextualAccuracy, null);
  assert.deepEqual(summary.coverage, {
    expected: 2,
    complete: 1,
    partial: 0,
    untouched: 1,
    absent: 0,
  });
  assert.equal(summary.groups[1]!.partialReviews, 0);
  assert.equal(summary.groups[1]!.untouchedReviews, 1);
  assert.equal(
    summary.groups[1]!.criteria.sense.shareMarkedCorrectAmongDecisive,
    null,
  );
  exported.reviews[1]!.ratings.note = "Only a comment";
  assert.equal(importHumanReview(exported, key).partialReviews, 1);
});

test("allows omitted optional IPA ratings on completed reviews", () => {
  const result = importHumanReview(
    {
      format: "vokai-blind-review-v2",
      reviews: [{ blindId: "A001", complete: true, ratings }],
    },
    { ...key, entries: [key.entries[0]] },
  );
  assert.equal(result.partialReviews, 0);
  assert.equal(result.unmatchedReviews, 0);
});

test("rejects duplicate, unknown, and malformed identities or ratings", () => {
  const review = { blindId: "A001", complete: false, ratings: {} };
  const wrap = (reviews: unknown[]) => ({
    format: "vokai-blind-review-v2",
    reviews,
  });
  assert.throws(
    () => importHumanReview(wrap([review, review]), key),
    /duplicate blind IDs/,
  );
  assert.throws(
    () => importHumanReview(wrap([{ ...review, blindId: "X999" }]), key),
    /unknown blind ID/,
  );
  assert.throws(
    () =>
      importHumanReview(
        wrap([{ ...review, ratings: { sense: "Maybe" } }]),
        key,
      ),
    /rating must/,
  );
  assert.throws(
    () => importHumanReview(wrap([{ ...review, complete: true }]), key),
    /four required ratings/,
  );
  assert.throws(
    () =>
      importHumanReview(wrap([]), {
        ...key,
        entries: [key.entries[0], key.entries[0]],
      }),
    /key contains duplicate/,
  );
});

test("rejects wrong format and malformed notes without leaking note text", () => {
  assert.throws(
    () => importHumanReview({ format: "other", reviews: [] }, key),
    /expected a vokai-blind-review-v2/,
  );
  assert.throws(
    () =>
      importHumanReview(
        {
          format: "vokai-blind-review-v2",
          reviews: [{ blindId: "A001", complete: false, ratings: { note: 4 } }],
        },
        key,
      ),
    /note must be text/,
  );
});
