import type { EvalComparison } from "../metrics/compare.ts";
import type { EvalRun, MetricValue } from "../schemas/run.ts";

function fmtMetric(m: MetricValue) {
  const val = m.value === null ? "n/a" : m.value.toFixed(4);
  return `\`${val}\` (${m.numerator}/${m.denominator}, missing: ${m.missing}, ${m.evaluationKind})`;
}

/**
 * Renders a human-readable Markdown evaluation report from an EvalRun, plus an
 * optional comparison against a baseline run. Always stamps synthetic fixtures
 * prominently so they cannot be mistaken for live model quality.
 */
export function renderEvalReport(
  run: EvalRun,
  comparison?: EvalComparison,
): string {
  const lines: string[] = [
    `# Vokai Evals Report — \`${run.trace.experimentId}\``,
    "",
    `> **Notice:** ${run.disclaimer}`,
    "",
    "## Run Trace",
    "",
    `- **Source kind:** \`${run.trace.sourceKind}\``,
    `- **Date:** \`${run.trace.timestamp}\``,
    `- **Git commit:** \`${run.trace.gitCommit}\` (dirty: \`${run.trace.gitDirty}\`)`,
    `- **Dataset:** \`${run.trace.datasetVersion}\` (\`${run.trace.datasetHash.slice(0, 16)}…\`, ${run.trace.caseCount} cases)`,
    `- **Rubric version:** \`${run.trace.rubricVersion}\``,
    `- **Provider / Model:** \`${run.trace.provider}\` / \`${run.trace.effectiveModel ?? "unavailable"}\``,
    `- **Prompt:** \`${run.trace.promptId ?? "n/a"}\` @ \`${run.trace.promptVersion ?? "n/a"}\``,
    `- **Template hash:** \`${run.trace.templateHash ? run.trace.templateHash.slice(0, 16) + "…" : "n/a"}\``,
    `- **Assembled hash:** \`${run.trace.assembledHash ? run.trace.assembledHash.slice(0, 16) + "…" : "n/a"}\``,
    "",
    "## Label Review Status Breakdown",
    "",
    ...Object.entries(run.summary.byReviewStatus).map(
      ([status, count]) => `- \`${status}\`: **${count}**`,
    ),
    `- Unpublished / rejected candidates: **${run.summary.unpublishedCandidates}** / ${run.trace.caseCount}`,
    `- Cases still requiring human judgment: **${run.summary.requiresHumanJudgmentCount}** / ${run.trace.caseCount}`,
    "",
    "## Deterministic Integrity Metrics",
    "",
    ...Object.entries(run.summary.deterministic).map(
      ([name, metric]) =>
        `- **${name}:** ${fmtMetric(metric)} — ${metric.note}`,
    ),
    "",
    "## Linguistic Quality Metrics",
    "",
    ...Object.entries(run.summary.linguistic).map(
      ([name, metric]) =>
        `- **${name}:** ${fmtMetric(metric)} — ${metric.note}`,
    ),
    "",
    "## Operational Metrics",
    "",
    ...Object.entries(run.summary.operational).map(
      ([name, metric]) =>
        `- **${name}:** ${fmtMetric(metric)} — ${metric.note}`,
    ),
    "",
    "## Rejection Reasons",
    "",
    ...(Object.keys(run.summary.rejectionReasons).length
      ? Object.entries(run.summary.rejectionReasons)
          .sort((a, b) => b[1] - a[1])
          .map(([reason, count]) => `- \`${reason}\`: **${count}**`)
      : ["- None"]),
    "",
    "## Failing or Flagged Cases",
    "",
  ];

  const flagged = run.cases.filter(
    (c) =>
      !c.published ||
      c.deterministic.rejectionReasons.length > 0 ||
      c.linguistic.senseMatch === "known_bad",
  );
  if (!flagged.length) {
    lines.push("- None");
  } else {
    lines.push("| Case | Split | Category | Published | Reasons | Sense |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const item of flagged) {
      const reasons = item.deterministic.rejectionReasons.join(", ") || "—";
      lines.push(
        `| \`${item.caseId}\` | ${item.split} | ${item.category} | ${item.published} | ${reasons} | ${item.linguistic.senseMatch} |`,
      );
    }
  }

  if (comparison) {
    lines.push("");
    lines.push(
      `## Comparison: \`${comparison.baselineExperimentId}\` -> \`${comparison.candidateExperimentId}\``,
    );
    lines.push("");
    if (comparison.comparabilityWarnings.length) {
      lines.push("**Comparability warnings:**");
      for (const warning of comparison.comparabilityWarnings) {
        lines.push(`- ${warning}`);
      }
      lines.push("");
    }
    lines.push("| Group | Metric | Baseline | Candidate | Delta |");
    lines.push("| --- | --- | ---: | ---: | ---: |");
    for (const row of comparison.deltas) {
      const b = row.baseline === null ? "n/a" : row.baseline.toFixed(4);
      const c = row.candidate === null ? "n/a" : row.candidate.toFixed(4);
      const d =
        row.delta === null
          ? "n/a"
          : `${row.delta >= 0 ? "+" : ""}${row.delta.toFixed(4)}`;
      lines.push(`| ${row.group} | ${row.metric} | ${b} | ${c} | ${d} |`);
    }
    lines.push("");
    lines.push(
      `- **Improved cases (${comparison.improvedCases.length}):** ${comparison.improvedCases.join(", ") || "none"}`,
    );
    lines.push(
      `- **Regressed cases (${comparison.regressedCases.length}):** ${comparison.regressedCases.join(", ") || "none"}`,
    );
    lines.push(`- **Unchanged cases:** ${comparison.unchangedCount}`);
  }

  lines.push("");
  return lines.join("\n");
}
