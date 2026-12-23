import application from "../../docs/benchmark/2026/application.json" with { type: "json" };
import captures from "../../docs/benchmark/2026/captures.json" with { type: "json" };
import decks from "../../docs/benchmark/2026/decks.json" with { type: "json" };
import matched from "../../docs/benchmark/2026/matched-2026-v1.json" with { type: "json" };
import { median, total } from "./report.ts";

export type CaptureRow = (typeof captures.rows)[number];
export type MatchedRow = (typeof matched.rows)[number];

export interface OccurrenceCheck {
  visual: boolean;
  conflict: boolean;
  both: boolean;
  key: string;
  selected: string;
  rendered: string;
  compatible: boolean;
}

export interface MatchedGrade {
  id: string;
  sense: string;
  ipa: string;
  published: boolean;
  exact: boolean;
  description: boolean;
  query: boolean;
  check: OccurrenceCheck | null;
}

export interface HistoricalGroup {
  provider: string;
  harness: string;
  label: string;
  mode: string;
  effort: string;
  calls: number;
  coverage: string;
  identity: string;
  matches: string;
  bad: string;
  ipa: string;
  desc: string;
  queries: string;
  fields: string;
  latency: number;
  errors: number;
  input: number | null;
  output: number | null;
  tokens: number | null;
}

export interface PostHocRepeatedSummary {
  totalScored: number;
  noAlternateCue: number;
  compatibleIpa: number;
  visualAligned: number;
  visualConflict: number;
}

export function requireNumber(
  value: number | null | undefined,
  label: string,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Missing numeric field: ${label}`);
  }
  return value;
}

export function sumCaptureField(
  rows: readonly CaptureRow[],
  key: keyof CaptureRow,
): number {
  return rows.reduce((sum, row) => {
    const raw = row[key];
    if (typeof raw !== "number") {
      throw new Error(`Missing numeric capture field: ${String(key)}`);
    }
    return sum + raw;
  }, 0);
}

export function extractMatchedGrades(
  rows: readonly MatchedRow[],
): MatchedGrade[] {
  const result: MatchedGrade[] = [];
  for (const row of rows) {
    if (!("grades" in row) || !Array.isArray(row.grades)) continue;
    for (const grade of row.grades) {
      result.push({
        id: grade.id,
        sense: grade.sense,
        ipa: grade.ipa,
        published: grade.published,
        exact: grade.exact,
        description: grade.description,
        query: grade.query,
        check: grade.check ?? null,
      });
    }
  }
  return result;
}

export function summarizePostHocRepeatedChecks(): PostHocRepeatedSummary {
  const combinedRows = matched.rows.filter((row) => row.task === "combined");
  const scoredRepeated = extractMatchedGrades(combinedRows).filter(
    (grade) => grade.id.startsWith("dev-het-") && grade.sense !== "missing",
  );
  return {
    totalScored: scoredRepeated.length,
    noAlternateCue: scoredRepeated.filter(
      (grade) => grade.sense !== "known_bad",
    ).length,
    compatibleIpa: scoredRepeated.filter((grade) => grade.check?.compatible)
      .length,
    visualAligned: scoredRepeated.filter((grade) => grade.check?.visual).length,
    visualConflict: scoredRepeated.filter((grade) => grade.check?.conflict)
      .length,
  };
}

export function aggregateHistoricalGroups(): HistoricalGroup[] {
  const rows = captures.rows;
  const combined = rows.filter(
    (row) => row.taskId === "combined" && !row.study.startsWith("h03"),
  );
  const grouped = Object.values(
    Object.groupBy(combined, (row) =>
      JSON.stringify([
        row.study,
        row.provider,
        row.harnessVersion,
        row.protocol,
        row.requestedModel,
        row.effectiveModel,
        row.reportedEffort,
        row.requestedPreference,
        row.assembledHash,
        row.datasetHash,
      ]),
    ),
  );

  const summaries = grouped
    .map((batch) => {
      if (!batch || batch.length === 0) {
        throw new Error("Empty historical group");
      }
      const first = batch[0];
      const requestedTotal = sumCaptureField(batch, "requested");
      const ratio = (field: keyof CaptureRow) =>
        `${sumCaptureField(batch, field)}/${requestedTotal}`;
      return {
        provider: first.provider === "codex" ? "Codex" : "Antigravity",
        harness: `${first.protocol} ${first.harnessVersion ?? "—"}`,
        label: first.effectiveModel ?? "—",
        mode: first.requestedPreference,
        effort: first.reportedEffort ?? "—",
        calls: batch.length,
        coverage: ratio("accepted"),
        identity: ratio("identity"),
        matches: ratio("matches"),
        bad: ratio("bad"),
        ipa: `${sumCaptureField(batch, "ipaMatches")}/${sumCaptureField(batch, "ipaExpected")}`,
        desc: ratio("descriptions"),
        queries: ratio("queries"),
        fields: (["glosses", "examples", "translations"] as const)
          .map((field) => sumCaptureField(batch, field))
          .join(" / "),
        latency: median(batch.map((attempt) => attempt.latencyMs)),
        errors: sumCaptureField(batch, "errors"),
        input: total(batch.map((attempt) => attempt.inputTokens)),
        output: total(batch.map((attempt) => attempt.outputTokens)),
        tokens: total(batch.map((attempt) => attempt.totalTokens)),
      };
    })
    .sort((a, b) => a.latency - b.latency);

  if (
    summaries.length !== 6 ||
    summaries.some((group) => group.calls !== 2) ||
    rows.length !== 24 ||
    application.length !== 17 ||
    rows.some((row) => row.requestedModel !== null) ||
    rows.some((row) => !row.timestamp.startsWith(captures.date))
  ) {
    throw new Error("Frozen study boundary changed");
  }

  return summaries;
}

export function buildDeckScalingRows(): unknown[][] {
  return decks.cases.map((deckCase) => {
    const med = (selector: (run: (typeof deckCase.runs)[number]) => number) =>
      median(deckCase.runs.map(selector));
    const complete = med((run) => run.usefulCards);
    const calls = med((run) => run.modelCalls);
    return [
      deckCase.size,
      deckCase.mode,
      med((run) => run.returnedCards),
      med((run) => run.evidenceExact),
      med((run) => run.duplicateCards),
      med((run) => run.failures),
      calls,
      med((run) => run.repairs),
      med((run) => run.repairsPerCandidate).toFixed(2),
      med((run) => run.firstCardMs),
      med((run) => run.linguisticCompletedMs),
      (complete / calls).toFixed(2),
      med((run) => run.latencyMs / run.usefulCards).toFixed(1),
    ];
  });
}
