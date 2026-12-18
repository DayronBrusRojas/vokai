import { isSurrogateBoundarySplit } from "../../src/domain/study-evidence.ts";
import { indexCombinedBatch } from "../../src/workflow/generation/entry-association.ts";
import { parseCombinedEntry } from "../../src/workflow/generation/model-requests.ts";
import type { EvalCase } from "../schemas/dataset.ts";
import type {
  CaseEvaluation,
  RecordedCaseResponse,
  RejectionReason,
} from "../schemas/run.ts";

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replaceAll("\u2019", "'")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function matchesTermList(haystack: string, candidates: readonly string[]) {
  const normalized = normalizeText(haystack);
  if (!normalized) return false;
  const words = new Set(normalized.split(" "));
  return candidates.some((candidate) => {
    const target = normalizeText(candidate);
    if (!target) return false;
    if (normalized === target) return true;
    if (target.includes(" ")) return normalized.includes(target);
    return words.has(target);
  });
}

function isLikelyUntranslatedEcho(
  spanishMeaning: string,
  spanishOriginal: string,
  targetCase: EvalCase,
) {
  const meaningNorm = normalizeText(spanishMeaning);
  const lemmaNorm = normalizeText(targetCase.lemma);
  const formNorm = normalizeText(targetCase.targetForm);
  const origNorm = normalizeText(spanishOriginal);
  const sourceNorm = normalizeText(targetCase.text);
  if (meaningNorm && (meaningNorm === lemmaNorm || meaningNorm === formNorm)) {
    return true;
  }
  if (origNorm && origNorm === sourceNorm) return true;
  return false;
}

function checkPhrasalParticles(
  example: string,
  requiredParticles?: readonly string[],
) {
  if (!requiredParticles?.length) return null;
  const tokens = new Set(normalizeText(example).split(" ").filter(Boolean));
  return requiredParticles.every((particle) =>
    tokens.has(normalizeText(particle)),
  );
}

/**
 * Evaluates a single eval case against a recorded response (or missing response).
 * Deterministic checks are strictly separated from heuristic triage and rubric
 * ratings — string comparisons never claim proof of semantic fidelity.
 */
export function scoreCase(
  evalCase: EvalCase,
  recorded?: RecordedCaseResponse,
): CaseEvaluation {
  const rejectionReasons = new Set<RejectionReason>();
  const op = recorded?.operational;
  const tokenSource =
    op?.tokenSource === "provider" && typeof op.totalTokens === "number"
      ? "provider"
      : "unavailable";
  const operational: CaseEvaluation["operational"] = {
    requests: op?.requests ?? null,
    repairsAttempted: op?.repairsAttempted ?? null,
    repairsStructurallyAccepted: op?.repairsStructurallyAccepted ?? null,
    repairsSemanticallyCorrect: op?.repairsSemanticallyCorrect ?? null,
    latencyMs: op?.latencyMs ?? null,
    totalTokens: tokenSource === "provider" ? (op?.totalTokens ?? null) : null,
    tokenSource,
  };

  if (!recorded) {
    rejectionReasons.add("missing_response");
    return {
      caseId: evalCase.id,
      split: evalCase.split,
      category: evalCase.category,
      reviewStatus: evalCase.reviewStatus,
      published: false,
      deterministic: {
        hasResponse: false,
        structurallyValid: false,
        citationIntegrity: null,
        offsetAccuracy: null,
        candidateIdentityValid: null,
        duplicateDetected: false,
        phrasalParticleIntact: null,
        rejectionReasons: [...rejectionReasons],
      },
      linguistic: {
        senseMatch: "missing",
        matchedSenseId: null,
        translationFidelity: {
          autoFlag: "missing",
          rubricScore: null,
          rubricSource: null,
        },
        exampleCoherence: {
          autoParticleOrRootOk: null,
          rubricScore: null,
          rubricSource: null,
        },
        naturalness: { rubricScore: null, rubricSource: null },
        contextualPronunciation: evalCase.expectedPronunciation
          ? "missing"
          : "not_applicable",
        ambiguityHandling:
          evalCase.category === "ambiguous"
            ? "needs_human_review"
            : "not_applicable",
        requiresHumanJudgment: true,
      },
      operational,
    };
  }

  let candidateIdentityValid: boolean | null = null;
  let duplicateDetected = false;
  let parsedEntry: Record<string, unknown> | undefined = recorded.output;

  if (recorded.rawCombinedBatch) {
    const { requestedCandidates, entries } = recorded.rawCombinedBatch;
    const targetReq = requestedCandidates.find(
      (item) => item.caseId === evalCase.id,
    );
    const allowedIds = new Set(
      requestedCandidates.map((item) => item.candidate),
    );
    const indexed = indexCombinedBatch({
      cachedEntries: [],
      freshEntries: entries,
      allowedFreshCandidates: allowedIds,
    });
    if (indexed.unknownIds.length > 0) {
      rejectionReasons.add("unknown_candidate_id");
    }
    if (targetReq) {
      if (indexed.duplicateIds.includes(targetReq.candidate)) {
        duplicateDetected = true;
        candidateIdentityValid = false;
        rejectionReasons.add("duplicate_candidate_id");
        parsedEntry = undefined;
      } else {
        const pair = indexed.pairs.get(targetReq.candidate);
        if (pair) {
          candidateIdentityValid = true;
          parsedEntry = { ...pair.meaning, ...pair.translation };
        } else {
          candidateIdentityValid =
            indexed.unknownIds.length === 0 &&
            !indexed.invalidIds.includes(targetReq.candidate);
          parsedEntry = undefined;
        }
      }
    }
  }

  const combinedCheck = parsedEntry
    ? parseCombinedEntry({
        candidate: 1,
        ...parsedEntry,
      })
    : undefined;
  const structurallyValid = Boolean(combinedCheck?.success);
  if (!structurallyValid) {
    rejectionReasons.add("schema_invalid");
  }

  let citationIntegrity: boolean | null = null;
  let offsetAccuracy: boolean | null = null;
  if (recorded.citedEvidence) {
    const {
      text: citedText,
      start,
      targetOffset,
      originalForm,
    } = recorded.citedEvidence;
    const expectedExcerpt = evalCase.text.slice(
      start,
      start + citedText.length,
    );
    citationIntegrity =
      citedText.length > 0 &&
      start >= 0 &&
      start + citedText.length <= evalCase.text.length &&
      expectedExcerpt === citedText;
    if (!citationIntegrity) rejectionReasons.add("citation_mismatch");

    if (targetOffset !== undefined) {
      const formToCheck = originalForm ?? evalCase.targetForm;
      const absStart = start + targetOffset;
      const absEnd = absStart + formToCheck.length;
      offsetAccuracy =
        citationIntegrity &&
        !isSurrogateBoundarySplit(evalCase.text, absStart) &&
        !isSurrogateBoundarySplit(evalCase.text, absEnd) &&
        absStart === evalCase.startOffset &&
        absEnd === evalCase.endOffset &&
        citedText.slice(targetOffset, targetOffset + formToCheck.length) ===
          evalCase.targetForm;
      if (!offsetAccuracy) rejectionReasons.add("offset_mismatch");
    }
  }

  const data = combinedCheck?.success ? combinedCheck.data : undefined;
  const spanishMeaning =
    data?.spanishMeaning ?? String(parsedEntry?.spanishMeaning ?? "");
  const spanishOriginal =
    data?.spanishOriginal ?? String(parsedEntry?.spanishOriginal ?? "");
  const example = data?.example ?? String(parsedEntry?.example ?? "");

  const phrasalParticleIntact = example
    ? checkPhrasalParticles(example, evalCase.requiredParticles)
    : evalCase.requiredParticles?.length
      ? false
      : null;
  if (phrasalParticleIntact === false) {
    rejectionReasons.add("missing_phrasal_particle");
  }

  // Heuristic triage (never claimed as proof of semantic fidelity).
  let senseMatch: CaseEvaluation["linguistic"]["senseMatch"] =
    "needs_human_review";
  let matchedSenseId: string | null = null;
  let autoTranslationFlag: CaseEvaluation["linguistic"]["translationFidelity"]["autoFlag"] =
    "needs_human_review";

  if (!parsedEntry) {
    senseMatch = "missing";
    autoTranslationFlag = "missing";
  } else if (
    isLikelyUntranslatedEcho(spanishMeaning, spanishOriginal, evalCase)
  ) {
    senseMatch = "known_bad";
    autoTranslationFlag = "untranslated";
    rejectionReasons.add("untranslated_echo");
  } else if (
    evalCase.knownBadInterpretations.some((bad) =>
      matchesTermList(spanishMeaning, bad.spanishTerms),
    )
  ) {
    senseMatch = "known_bad";
    autoTranslationFlag = "known_bad";
    rejectionReasons.add("known_bad_translation");
  } else {
    const matched = evalCase.acceptableSenses.find((sense) =>
      matchesTermList(spanishMeaning, sense.spanishMeanings),
    );
    if (matched) {
      senseMatch = "acceptable";
      matchedSenseId = matched.id;
      autoTranslationFlag = "pass_candidate";
    }
  }

  let contextualPronunciation: CaseEvaluation["linguistic"]["contextualPronunciation"] =
    "not_applicable";
  if (evalCase.expectedPronunciation) {
    if (!recorded.pronunciation) {
      contextualPronunciation = "missing";
    } else if (recorded.pronunciation.ambiguous) {
      contextualPronunciation = "ambiguous_flagged";
    } else if (
      recorded.pronunciation.entryKey ===
        evalCase.expectedPronunciation.entryKey ||
      recorded.pronunciation.ipa === evalCase.expectedPronunciation.ipa
    ) {
      contextualPronunciation = "correct";
    } else {
      contextualPronunciation = "wrong";
      rejectionReasons.add("wrong_pronunciation");
    }
  }

  let ambiguityHandling: CaseEvaluation["linguistic"]["ambiguityHandling"] =
    "not_applicable";
  if (evalCase.category === "ambiguous") {
    if (recorded.flaggedAmbiguous || recorded.pronunciation?.ambiguous) {
      ambiguityHandling = "appropriate";
    } else if (recorded.rubricRating?.ambiguityHandling === 2) {
      ambiguityHandling = "appropriate";
    } else if (recorded.rubricRating?.ambiguityHandling === 0) {
      ambiguityHandling = "overconfident";
      rejectionReasons.add("unhandled_ambiguity");
    } else if (parsedEntry) {
      ambiguityHandling = "overconfident";
      rejectionReasons.add("unhandled_ambiguity");
    } else {
      ambiguityHandling = "needs_human_review";
    }
  }

  const rubric = recorded.rubricRating;
  const published =
    structurallyValid &&
    candidateIdentityValid !== false &&
    citationIntegrity !== false &&
    offsetAccuracy !== false &&
    !duplicateDetected;

  const requiresHumanJudgment =
    evalCase.reviewStatus === "ai_proposed" ||
    evalCase.reviewStatus === "pending_review" ||
    autoTranslationFlag === "needs_human_review" ||
    autoTranslationFlag === "pass_candidate" ||
    rubric?.raterKind !== "human";

  return {
    caseId: evalCase.id,
    split: evalCase.split,
    category: evalCase.category,
    reviewStatus: evalCase.reviewStatus,
    published,
    deterministic: {
      hasResponse: true,
      structurallyValid,
      citationIntegrity,
      offsetAccuracy,
      candidateIdentityValid,
      duplicateDetected,
      phrasalParticleIntact,
      rejectionReasons: [...rejectionReasons],
    },
    linguistic: {
      senseMatch,
      matchedSenseId,
      translationFidelity: {
        autoFlag: autoTranslationFlag,
        rubricScore: rubric?.translationFidelity ?? null,
        rubricSource: rubric?.raterKind ?? null,
      },
      exampleCoherence: {
        autoParticleOrRootOk: phrasalParticleIntact,
        rubricScore: rubric?.exampleCoherence ?? null,
        rubricSource: rubric?.raterKind ?? null,
      },
      naturalness: {
        rubricScore: rubric?.naturalness ?? null,
        rubricSource: rubric?.raterKind ?? null,
      },
      contextualPronunciation,
      ambiguityHandling,
      requiresHumanJudgment,
    },
    operational,
  };
}
