import type { CaseEvaluation, EvalRun, MetricValue } from "../schemas/run.ts";

function ratio(
  numerator: number,
  denominator: number,
  missing: number,
  evaluationKind: MetricValue["evaluationKind"],
  note: string,
): MetricValue {
  return {
    value:
      denominator > 0 ? Number((numerator / denominator).toFixed(4)) : null,
    numerator,
    denominator,
    missing,
    evaluationKind,
    note,
  };
}

function meanRubric(
  values: Array<number | null>,
  totalCases: number,
  note: string,
): MetricValue {
  const present = values.filter((v): v is number => v !== null);
  const sum = present.reduce((acc, v) => acc + v, 0);
  return {
    value:
      present.length > 0 ? Number((sum / present.length).toFixed(4)) : null,
    numerator: sum,
    denominator: present.length,
    missing: totalCases - present.length,
    evaluationKind: "rubric",
    note,
  };
}

/**
 * Aggregates individual case evaluations into deterministic, linguistic, and
 * operational summaries with explicit numerators, denominators, missing counts,
 * and unpublished-candidate counts so rejections cannot hide poor coverage.
 */
export function aggregateEvaluations(
  cases: readonly CaseEvaluation[],
): EvalRun["summary"] {
  const total = cases.length;
  const withResponse = cases.filter((c) => c.deterministic.hasResponse);
  const citationEvaluated = cases.filter(
    (c) => c.deterministic.citationIntegrity !== null,
  );
  const offsetEvaluated = cases.filter(
    (c) => c.deterministic.offsetAccuracy !== null,
  );
  const identityEvaluated = cases.filter(
    (c) => c.deterministic.candidateIdentityValid !== null,
  );
  const phrasalEvaluated = cases.filter(
    (c) => c.deterministic.phrasalParticleIntact !== null,
  );
  const pronunciationCases = cases.filter(
    (c) => c.linguistic.contextualPronunciation !== "not_applicable",
  );
  const ambiguityCases = cases.filter(
    (c) => c.linguistic.ambiguityHandling !== "not_applicable",
  );

  const rejectionReasons: Record<string, number> = {};
  const byReviewStatus: Record<string, number> = {};
  const bySplit: Record<string, number> = {};
  for (const item of cases) {
    byReviewStatus[item.reviewStatus] =
      (byReviewStatus[item.reviewStatus] ?? 0) + 1;
    bySplit[item.split] = (bySplit[item.split] ?? 0) + 1;
    for (const reason of item.deterministic.rejectionReasons) {
      rejectionReasons[reason] = (rejectionReasons[reason] ?? 0) + 1;
    }
  }

  const publishedCount = cases.filter((c) => c.published).length;
  const unpublishedCandidates = total - publishedCount;
  const requiresHumanJudgmentCount = cases.filter(
    (c) => c.linguistic.requiresHumanJudgment,
  ).length;

  const opRequests = cases
    .map((c) => c.operational.requests)
    .filter((v): v is number => v !== null);
  const totalRequests = opRequests.reduce((acc, v) => acc + v, 0);

  const repairAttempts = cases
    .map((c) => c.operational.repairsAttempted)
    .filter((v): v is number => v !== null);
  const totalRepairsAttempted = repairAttempts.reduce((acc, v) => acc + v, 0);
  const totalRepairsStructural = cases.reduce(
    (acc, c) => acc + (c.operational.repairsStructurallyAccepted ?? 0),
    0,
  );
  const semanticRepairCases = cases.filter(
    (c) => c.operational.repairsSemanticallyCorrect !== null,
  );
  const totalRepairsSemantic = semanticRepairCases.reduce(
    (acc, c) => acc + (c.operational.repairsSemanticallyCorrect ?? 0),
    0,
  );
  const latencies = cases
    .map((c) => c.operational.latencyMs)
    .filter((v): v is number => v !== null);
  const verifiedTokens = cases.filter(
    (c) =>
      c.operational.tokenSource === "provider" &&
      c.operational.totalTokens !== null,
  );
  const totalVerifiedTokens = verifiedTokens.reduce(
    (acc, c) => acc + (c.operational.totalTokens ?? 0),
    0,
  );

  // Useful cards include only published cases that are not known_bad/untranslated and not missing particles.
  const usefulCards = cases.filter(
    (c) =>
      c.published &&
      c.linguistic.senseMatch !== "known_bad" &&
      c.linguistic.translationFidelity.autoFlag !== "untranslated" &&
      c.linguistic.exampleCoherence.autoParticleOrRootOk !== false,
  ).length;

  return {
    deterministic: {
      structuralValidity: ratio(
        cases.filter((c) => c.deterministic.structurallyValid).length,
        total,
        total - withResponse.length,
        "deterministic",
        "Structurally valid responses over all requested cases (unpublished count in denominator).",
      ),
      citationIntegrity: ratio(
        citationEvaluated.filter((c) => c.deterministic.citationIntegrity)
          .length,
        citationEvaluated.length,
        total - citationEvaluated.length,
        "deterministic",
        "Exact source-excerpt matches over cases providing citedEvidence.",
      ),
      offsetAccuracy: ratio(
        offsetEvaluated.filter((c) => c.deterministic.offsetAccuracy).length,
        offsetEvaluated.length,
        total - offsetEvaluated.length,
        "deterministic",
        "Exact UTF-16 target offsets over cases providing targetOffset.",
      ),
      candidateIdentityIntegrity: ratio(
        identityEvaluated.filter((c) => c.deterministic.candidateIdentityValid)
          .length,
        identityEvaluated.length,
        total - identityEvaluated.length,
        "deterministic",
        "Unique authorized candidate associations over batched raw responses.",
      ),
      duplicateRate: ratio(
        cases.filter((c) => c.deterministic.duplicateDetected).length,
        total,
        0,
        "deterministic",
        "Cases impacted by duplicate candidate IDs over all evaluated cases.",
      ),
      rejectionRate: ratio(
        unpublishedCandidates,
        total,
        0,
        "deterministic",
        "Unpublished or rejected candidates over all requested cases.",
      ),
      phrasalParticleRetention: ratio(
        phrasalEvaluated.filter((c) => c.deterministic.phrasalParticleIntact)
          .length,
        phrasalEvaluated.length,
        total - phrasalEvaluated.length,
        "deterministic",
        "Phrasal-verb examples preserving required particle(s).",
      ),
    },
    linguistic: {
      contextualSenseMatchTriage: ratio(
        cases.filter((c) => c.linguistic.senseMatch === "acceptable").length,
        total,
        cases.filter((c) => c.linguistic.senseMatch === "missing").length,
        "heuristic_triage",
        "Synonym/stem list match only; NOT proof of semantic fidelity without human review.",
      ),
      knownBadTranslationRate: ratio(
        cases.filter(
          (c) =>
            c.linguistic.translationFidelity.autoFlag === "known_bad" ||
            c.linguistic.translationFidelity.autoFlag === "untranslated",
        ).length,
        total,
        cases.filter(
          (c) => c.linguistic.translationFidelity.autoFlag === "missing",
        ).length,
        "heuristic_triage",
        "Known incorrect senses or untranslated echoes detected deterministically.",
      ),
      translationFidelityRubric: meanRubric(
        cases.map((c) => c.linguistic.translationFidelity.rubricScore),
        total,
        "Mean rubric score (0-2) across rated cases only; null when unrated.",
      ),
      exampleCoherenceRubric: meanRubric(
        cases.map((c) => c.linguistic.exampleCoherence.rubricScore),
        total,
        "Mean rubric score (0-2) for gloss-to-example coherence; null when unrated.",
      ),
      naturalnessRubric: meanRubric(
        cases.map((c) => c.linguistic.naturalness.rubricScore),
        total,
        "Mean rubric score (0-2) for Spanish naturalness; null when unrated.",
      ),
      contextualPronunciationAccuracy: ratio(
        pronunciationCases.filter(
          (c) => c.linguistic.contextualPronunciation === "correct",
        ).length,
        pronunciationCases.length,
        pronunciationCases.filter(
          (c) => c.linguistic.contextualPronunciation === "missing",
        ).length,
        "deterministic",
        "Exact CMUdict entryKey/IPA match across cases with expectedPronunciation.",
      ),
      ambiguityHandlingRate: ratio(
        ambiguityCases.filter(
          (c) => c.linguistic.ambiguityHandling === "appropriate",
        ).length,
        ambiguityCases.length,
        ambiguityCases.filter(
          (c) => c.linguistic.ambiguityHandling === "needs_human_review",
        ).length,
        "heuristic_triage",
        "Ambiguous cases explicitly flagged cautious instead of overconfident.",
      ),
    },
    operational: {
      requestsPerJob: ratio(
        totalRequests,
        opRequests.length > 0 ? 1 : 0,
        total - opRequests.length,
        "operational",
        "Total reported provider requests across the evaluated run.",
      ),
      usefulCardsPerRequest: ratio(
        usefulCards,
        totalRequests,
        total - opRequests.length,
        "operational",
        "Published non-rejected cards passing automated triage per provider request.",
      ),
      repairStructuralSuccessRate: ratio(
        totalRepairsStructural,
        totalRepairsAttempted,
        total - repairAttempts.length,
        "operational",
        "Repairs passing structural checks over repairs attempted.",
      ),
      repairSemanticSuccessRate: ratio(
        totalRepairsSemantic,
        semanticRepairCases.length > 0 ? totalRepairsAttempted : 0,
        total - semanticRepairCases.length,
        "operational",
        "Semantically verified successful repairs; null when semantic repair review is absent.",
      ),
      meanLatencyMs: ratio(
        latencies.reduce((acc, v) => acc + v, 0),
        latencies.length,
        total - latencies.length,
        "operational",
        "Mean latency (ms) over cases with measured duration.",
      ),
      verifiedTotalTokens: ratio(
        totalVerifiedTokens,
        verifiedTokens.length,
        total - verifiedTokens.length,
        "operational",
        "Provider-reported total tokens only; stays null when tokenSource is unavailable (e.g. ACP).",
      ),
    },
    rejectionReasons,
    byReviewStatus,
    bySplit,
    unpublishedCandidates,
    requiresHumanJudgmentCount,
  };
}
