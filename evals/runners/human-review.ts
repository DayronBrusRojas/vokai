export const HUMAN_REVIEW_FORMAT = "vokai-blind-review-v2";
export const HUMAN_REVIEW_KEY_FORMAT = "vokai-blind-review-key-v2";

export const HUMAN_REVIEW_CRITERIA = [
  "sense",
  "translation",
  "example",
  "translated",
  "ipa",
] as const;
export type HumanReviewCriterion = (typeof HUMAN_REVIEW_CRITERIA)[number];
export type HumanRating = "Correcto" | "Incorrecto" | "Incierto";

export interface HumanReviewExport {
  format: typeof HUMAN_REVIEW_FORMAT;
  reviews: {
    blindId: string;
    complete: boolean;
    ratings: Partial<Record<HumanReviewCriterion, HumanRating>> & {
      note?: string;
    };
  }[];
}

export interface HumanReviewKey {
  format: typeof HUMAN_REVIEW_KEY_FORMAT;
  entries: { blindId: string; experiment: string; provider: string }[];
}

export interface HumanReviewImport {
  format: "vokai-human-review-import-v2";
  sourceFormat: typeof HUMAN_REVIEW_FORMAT;
  expectedReviews: number;
  receivedReviews: number;
  unmatchedReviews: number;
  untouchedReviews: number;
  partialReviews: number;
  noteCount: number;
  reviews: {
    blindId: string;
    experiment: string;
    provider: string;
    complete: boolean;
    untouched: boolean;
    ratings: Partial<Record<HumanReviewCriterion, HumanRating>>;
  }[];
}

export interface HumanReviewSummary {
  format: "vokai-human-review-summary-v2";
  sourceKind: "human_blind_review";
  interpretation: "recorded_choices_only";
  contextualAccuracy: null;
  coverage: {
    expected: number;
    complete: number;
    partial: number;
    untouched: number;
    absent: number;
  };
  groups: {
    experiment: string;
    provider: string;
    criteria: Record<
      HumanReviewCriterion,
      {
        correct: number;
        incorrect: number;
        uncertain: number;
        unrated: number;
        shareMarkedCorrectAmongDecisive: number | null;
      }
    >;
    completeReviews: number;
    partialReviews: number;
    untouchedReviews: number;
  }[];
  heuristicResults: "not included; human ratings are reported separately";
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(`Invalid blind review: ${message}`);
}

export function importHumanReview(
  rawExport: unknown,
  rawKey: unknown,
): HumanReviewImport {
  if (
    !object(rawExport) ||
    rawExport.format !== HUMAN_REVIEW_FORMAT ||
    !Array.isArray(rawExport.reviews)
  )
    fail("expected a vokai-blind-review-v2 export");
  if (
    !object(rawKey) ||
    rawKey.format !== HUMAN_REVIEW_KEY_FORMAT ||
    !Array.isArray(rawKey.entries)
  )
    fail("expected a private vokai-blind-review-key-v2 key");

  const expected = new Map<string, { experiment: string; provider: string }>();
  for (const entry of rawKey.entries) {
    if (
      !object(entry) ||
      typeof entry.blindId !== "string" ||
      typeof entry.experiment !== "string" ||
      typeof entry.provider !== "string"
    )
      fail("key entry is malformed");
    if (expected.has(entry.blindId)) fail("key contains duplicate blind IDs");
    expected.set(entry.blindId, {
      experiment: entry.experiment,
      provider: entry.provider,
    });
  }

  const seen = new Set<string>();
  let partialReviews = 0;
  let untouchedReviews = 0;
  let noteCount = 0;
  const reviews = rawExport.reviews.map((review) => {
    if (
      !object(review) ||
      typeof review.blindId !== "string" ||
      typeof review.complete !== "boolean" ||
      !object(review.ratings)
    )
      fail("review entry is malformed");
    if (seen.has(review.blindId)) fail("export contains duplicate blind IDs");
    seen.add(review.blindId);
    const identity = expected.get(review.blindId);
    if (!identity) fail("export contains an unknown blind ID");
    const ratings: Partial<Record<HumanReviewCriterion, HumanRating>> = {};
    for (const [criterion, rating] of Object.entries(review.ratings)) {
      if (criterion === "note") {
        if (typeof rating !== "string") fail("note must be text");
        if (rating.trim()) noteCount++;
        continue;
      }
      if (!(HUMAN_REVIEW_CRITERIA as readonly string[]).includes(criterion))
        fail("export contains an unknown rating field");
      if (rating === "") continue;
      if (
        rating !== "Correcto" &&
        rating !== "Incorrecto" &&
        rating !== "Incierto"
      )
        fail("rating must be Correcto, Incorrecto, or Incierto");
      ratings[criterion as HumanReviewCriterion] = rating;
    }
    const computedComplete = [
      "sense",
      "translation",
      "example",
      "translated",
    ].every((criterion) => criterion in ratings);
    if (review.complete && !computedComplete)
      fail("review is marked complete without all four required ratings");
    const untouched =
      Object.keys(ratings).length === 0 &&
      !(typeof review.ratings.note === "string" && review.ratings.note.trim());
    if (untouched) untouchedReviews++;
    else if (!review.complete) partialReviews++;
    return {
      blindId: review.blindId,
      ...identity,
      complete: review.complete,
      untouched,
      ratings,
    };
  });

  return {
    format: "vokai-human-review-import-v2",
    sourceFormat: HUMAN_REVIEW_FORMAT,
    expectedReviews: expected.size,
    receivedReviews: reviews.length,
    unmatchedReviews: expected.size - seen.size,
    untouchedReviews,
    partialReviews,
    noteCount,
    reviews,
  };
}

export function summarizeHumanReview(
  input: HumanReviewImport,
): HumanReviewSummary {
  const grouped = new Map<string, HumanReviewImport["reviews"]>();
  for (const review of input.reviews) {
    const id = `${review.experiment}\0${review.provider}`;
    grouped.set(id, [...(grouped.get(id) ?? []), review]);
  }
  const groups = [...grouped.values()].map((reviews) => {
    const first = reviews[0]!;
    const criteria = Object.fromEntries(
      HUMAN_REVIEW_CRITERIA.map((criterion) => {
        const values = reviews.map((review) => review.ratings[criterion]);
        const correct = values.filter((value) => value === "Correcto").length;
        const incorrect = values.filter(
          (value) => value === "Incorrecto",
        ).length;
        const uncertain = values.filter((value) => value === "Incierto").length;
        const rated = correct + incorrect + uncertain;
        return [
          criterion,
          {
            correct,
            incorrect,
            uncertain,
            unrated: reviews.length - rated,
            shareMarkedCorrectAmongDecisive:
              correct + incorrect ? correct / (correct + incorrect) : null,
          },
        ];
      }),
    ) as HumanReviewSummary["groups"][number]["criteria"];
    return {
      experiment: first.experiment,
      provider: first.provider,
      criteria,
      completeReviews: reviews.filter((review) => review.complete).length,
      partialReviews: reviews.filter(
        (review) => !review.complete && !review.untouched,
      ).length,
      untouchedReviews: reviews.filter((review) => review.untouched).length,
    };
  });
  return {
    format: "vokai-human-review-summary-v2",
    sourceKind: "human_blind_review",
    interpretation: "recorded_choices_only",
    contextualAccuracy: null,
    coverage: {
      expected: input.expectedReviews,
      complete: input.reviews.filter((review) => review.complete).length,
      partial: input.partialReviews,
      untouched: input.untouchedReviews,
      absent: input.unmatchedReviews,
    },
    groups,
    heuristicResults: "not included; human ratings are reported separately",
  };
}
