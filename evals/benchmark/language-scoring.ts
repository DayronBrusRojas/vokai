import {
  responseSchema,
  LANGUAGE_BENCHMARK_VERSION,
  type LanguageBenchmarkReport,
  type LanguageCase,
  type LanguageMetric,
  type Response,
} from "./language.ts";

function includesFolded(haystack: string, needle: string) {
  return haystack
    .toLocaleLowerCase("en")
    .includes(needle.toLocaleLowerCase("en"));
}

function scoreCase(c: LanguageCase, response: Response): LanguageMetric {
  const deterministicFailures: string[] = [];
  const heuristicFlags: string[] = [];
  let deterministicChecks = 0;
  let heuristicChecks = 0;
  const translation = response.translation ?? "";
  const meaning = response.targetMeaning ?? "";
  const example = response.example ?? "";
  const occurrences = c.expected.occurrences ?? [];

  for (const phrase of c.expected.translationMustPreserve ?? []) {
    deterministicChecks++;
    if (!includesFolded(translation, phrase))
      deterministicFailures.push(`missing_required_detail:${phrase}`);
  }
  for (const phrase of c.expected.translationMustNotInvent ?? []) {
    deterministicChecks++;
    if (includesFolded(translation, phrase))
      deterministicFailures.push(`invented_detail:${phrase}`);
  }
  if (c.expected.level) {
    deterministicChecks++;
    if (response.vocabularyLevel !== c.expected.level)
      deterministicFailures.push("vocabulary_level_mismatch");
  }
  for (const phrase of c.expected.exampleMustContain ?? []) {
    deterministicChecks++;
    if (!includesFolded(example, phrase))
      deterministicFailures.push(`example_missing:${phrase}`);
  }
  for (const phrase of c.expected.exampleMustNotContain ?? []) {
    deterministicChecks++;
    if (includesFolded(example, phrase))
      deterministicFailures.push(`example_contains:${phrase}`);
  }
  if (occurrences.length) {
    deterministicChecks++;
    const actual = response.targetOccurrences ?? [];
    if (
      actual.some(
        (o) =>
          o.start < 0 ||
          o.end <= o.start ||
          o.end > c.text.length ||
          c.text.slice(o.start, o.end).toLocaleLowerCase("en") !==
            (
              c.target ??
              c.text.slice(occurrences[0]!.start, occurrences[0]!.end)
            ).toLocaleLowerCase("en"),
      )
    )
      deterministicFailures.push("invalid_or_wrong_input_span");
  }

  const expectedMeaning = c.expected.meanings ?? [];
  if (expectedMeaning.length) {
    heuristicChecks++;
    if (
      !expectedMeaning.some((candidate) => includesFolded(meaning, candidate))
    )
      heuristicFlags.push("meaning_needs_human_review");
  }
  if (c.task === "flashcard_example") {
    heuristicChecks++;
    if (!example || example.length < 12)
      heuristicFlags.push("example_relevance_or_quality_review");
  }
  if (
    c.task === "translation" ||
    c.task === "dialogue" ||
    c.task === "literary_ambiguity" ||
    c.task === "context" ||
    c.task === "detail_omission"
  ) {
    heuristicChecks++;
    if (!translation.trim()) heuristicFlags.push("translation_missing");
  }
  if (occurrences.length) {
    heuristicChecks++;
    if (
      occurrences.some((expected) => {
        const actual = response.targetOccurrences?.find(
          (a) => a.start === expected.start && a.end === expected.end,
        );
        return (
          actual &&
          expected.meaning &&
          !includesFolded(actual.meaning ?? "", expected.meaning)
        );
      })
    )
      heuristicFlags.push("wrong_meaning_association");
  }
  return {
    caseId: c.id,
    task: c.task,
    deterministic: {
      pass: deterministicChecks - deterministicFailures.length,
      checks: deterministicChecks,
      failures: deterministicFailures,
    },
    heuristic: {
      pass: heuristicChecks - heuristicFlags.length,
      checks: heuristicChecks,
      flags: heuristicFlags,
    },
    human: { required: true, questions: c.expected.humanReview },
  };
}

export function replayLanguageBenchmark(
  cases: readonly LanguageCase[],
  responses: readonly Response[],
): LanguageBenchmarkReport {
  responses = responses.map((r) => responseSchema.parse(r));
  const rejected = responses.filter((r) => r.rejected).length;
  const answered = responses.filter(
    (r) =>
      !r.rejected &&
      (r.translation?.trim() ||
        r.example?.trim() ||
        r.targetMeaning?.trim() ||
        r.targetOccurrences?.length ||
        r.vocabularyLevel?.trim()),
  ).length;
  const byId = new Map(
    responses.map((response) => [
      response.caseId,
      response.rejected ? { caseId: response.caseId } : response,
    ]),
  );
  if (byId.size !== responses.length)
    throw new Error("duplicate response caseId");
  const metrics = cases.map((c) => {
    const response = byId.get(c.id);
    if (!response) throw new Error(`missing response: ${c.id}`);
    return scoreCase(c, response);
  });
  if (
    responses.some((response) => !cases.some((c) => c.id === response.caseId))
  )
    throw new Error("response references unknown case");
  const expectedOccurrences = cases.flatMap((c) =>
    (c.expected.occurrences ?? []).map((occurrence) => ({ c, occurrence })),
  );
  let matched = 0,
    omitted = 0,
    wrongInputAssociation = 0,
    wrongMeaningAssociation = 0;
  for (const { c, occurrence } of expectedOccurrences) {
    const actual = byId.get(c.id)!.targetOccurrences ?? [];
    const sameForm = actual.filter(
      (item) =>
        item.start >= 0 &&
        item.end <= c.text.length &&
        c.text.slice(item.start, item.end) ===
          c.text.slice(occurrence.start, occurrence.end),
    );
    const found = sameForm.find(
      (item) => item.start === occurrence.start && item.end === occurrence.end,
    );
    if (!found) {
      if (
        sameForm.some(
          (item) =>
            !c.expected.occurrences!.some(
              (o) => o.start === item.start && o.end === item.end,
            ),
        ) ||
        new Set(sameForm.map((item) => item.start)).size < sameForm.length
      )
        wrongInputAssociation++;
      else omitted++;
    } else {
      matched++;
      if (
        occurrence.meaning &&
        (!found.meaning || !includesFolded(found.meaning, occurrence.meaning))
      )
        wrongMeaningAssociation++;
    }
  }
  const sum = (kind: "deterministic" | "heuristic") => ({
    pass: metrics.reduce((n, m) => n + m[kind].pass, 0),
    checks: metrics.reduce((n, m) => n + m[kind].checks, 0),
  });
  const deterministic = sum("deterministic");
  const heuristic = sum("heuristic");
  const denominator = expectedOccurrences.length;
  return {
    version: LANGUAGE_BENCHMARK_VERSION,
    cases: cases.length,
    responseCount: responses.length,
    coverage: {
      answered,
      rejected,
      omitted: cases.length - answered - rejected,
    },
    metrics,
    repeatedOccurrences: {
      expected: denominator,
      matched,
      omitted,
      wrongInputAssociation,
      wrongMeaningAssociation,
      omissionRate: denominator ? omitted / denominator : null,
      inputAssociationErrorRate: denominator
        ? (omitted + wrongInputAssociation) / denominator
        : null,
      meaningAssociationErrorRate: denominator
        ? wrongMeaningAssociation / denominator
        : null,
    },
    deterministic: {
      ...deterministic,
      rate: deterministic.checks
        ? deterministic.pass / deterministic.checks
        : null,
    },
    heuristic: {
      ...heuristic,
      rate: heuristic.checks ? heuristic.pass / heuristic.checks : null,
    },
    humanReviewRequired: metrics.length,
  };
}
