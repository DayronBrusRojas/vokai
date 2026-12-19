import type { EvalRun, MetricValue } from "../schemas/run.ts";

export interface MetricDelta {
  group: "deterministic" | "linguistic" | "operational";
  metric: string;
  baseline: number | null;
  candidate: number | null;
  delta: number | null;
}

export interface EvalComparison {
  baselineExperimentId: string;
  candidateExperimentId: string;
  comparabilityWarnings: string[];
  deltas: MetricDelta[];
  improvedCases: string[];
  regressedCases: string[];
  unchangedCount: number;
}

function compareMetricGroup(
  group: MetricDelta["group"],
  base: Record<string, MetricValue>,
  cand: Record<string, MetricValue>,
): MetricDelta[] {
  const keys = [
    ...new Set([...Object.keys(base), ...Object.keys(cand)]),
  ].sort();
  return keys.map((metric) => {
    const b = base[metric]?.value ?? null;
    const c = cand[metric]?.value ?? null;
    return {
      group,
      metric,
      baseline: b,
      candidate: c,
      delta: b !== null && c !== null ? Number((c - b).toFixed(4)) : null,
    };
  });
}

function casePass(evalCase: EvalRun["cases"][number]) {
  return (
    evalCase.published &&
    evalCase.deterministic.rejectionReasons.length === 0 &&
    evalCase.linguistic.senseMatch !== "known_bad"
  );
}

/**
 * Compares two EvalRun results, highlighting comparability hazards (different
 * dataset hash, rubric version, prompt version, or source kind) and listing
 * newly passing / newly failing cases.
 */
export function compareRuns(
  baseline: EvalRun,
  candidate: EvalRun,
): EvalComparison {
  const comparabilityWarnings: string[] = [];
  if (baseline.trace.datasetHash !== candidate.trace.datasetHash) {
    comparabilityWarnings.push(
      "datasetHash differs between runs; results are not directly comparable on identical cases.",
    );
  }
  if (baseline.trace.rubricVersion !== candidate.trace.rubricVersion) {
    comparabilityWarnings.push(
      "rubricVersion differs between runs; rubric score deltas may reflect scale changes.",
    );
  }
  if (baseline.trace.sourceKind !== candidate.trace.sourceKind) {
    comparabilityWarnings.push(
      `sourceKind differs (${baseline.trace.sourceKind} vs ${candidate.trace.sourceKind}).`,
    );
  }
  if (
    baseline.trace.promptVersion !== candidate.trace.promptVersion ||
    baseline.trace.templateHash !== candidate.trace.templateHash
  ) {
    comparabilityWarnings.push(
      `prompt configuration differs (${baseline.trace.promptVersion ?? "none"} vs ${candidate.trace.promptVersion ?? "none"}).`,
    );
  }

  const deltas = [
    ...compareMetricGroup(
      "deterministic",
      baseline.summary.deterministic,
      candidate.summary.deterministic,
    ),
    ...compareMetricGroup(
      "linguistic",
      baseline.summary.linguistic,
      candidate.summary.linguistic,
    ),
    ...compareMetricGroup(
      "operational",
      baseline.summary.operational,
      candidate.summary.operational,
    ),
  ];

  const baseById = new Map(baseline.cases.map((c) => [c.caseId, c]));
  const candById = new Map(candidate.cases.map((c) => [c.caseId, c]));
  const allIds = [...new Set([...baseById.keys(), ...candById.keys()])].sort();

  const improvedCases: string[] = [];
  const regressedCases: string[] = [];
  let unchangedCount = 0;

  for (const id of allIds) {
    const b = baseById.get(id);
    const c = candById.get(id);
    if (!b || !c) {
      unchangedCount++;
      continue;
    }
    const bp = casePass(b);
    const cp = casePass(c);
    if (!bp && cp) improvedCases.push(id);
    else if (bp && !cp) regressedCases.push(id);
    else unchangedCount++;
  }

  return {
    baselineExperimentId: baseline.trace.experimentId,
    candidateExperimentId: candidate.trace.experimentId,
    comparabilityWarnings,
    deltas,
    improvedCases,
    regressedCases,
    unchangedCount,
  };
}
