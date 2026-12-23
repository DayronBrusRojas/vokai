import capture from "../../docs/benchmark/2026/matched-2026-v1.json" with { type: "json" };
import { median, total } from "./report.ts";

type Row = (typeof capture.rows)[number];
const combined = capture.rows.filter((r) => r.task === "combined");
export function matchedRows(rows: Row[] = combined) {
  if (
    rows.length !== 24 ||
    rows.some(
      (r, i) =>
        !r.requested ||
        r.requested !== r.transmitted ||
        r.grades?.length !== 4 ||
        rows.slice(0, i).some((p) => p.slot === r.slot),
    )
  )
    throw Error("Changed paired sample");
  const groups = Object.values(
    Object.groupBy(rows, (r) => r.requested + " " + r.flag),
  );
  if (groups.length !== 8) throw Error("Missing configuration");
  for (const batch of [0, 1, 2]) {
    const g = rows.filter((r) => r.batch === batch);
    if (
      new Set(g.map((r) => r.inputHash)).size !== 1 ||
      new Set(g.map((r) => r.assembledHash)).size !== 1
    )
      throw Error("Mismatched input");
  }
  return groups
    .map((group) => {
      const g = group!,
        r = g[0];
      const paired = g.filter((a) => a.batch === 0);
      if (
        paired.length !== 2 ||
        g
          .map((a) => a.batch)
          .sort()
          .join() !== (r.flag === "low" ? "0,0,1,2" : "0,0") ||
        !["low", "medium"].includes(r.flag ?? "") ||
        g.some(
          (a) =>
            a.harness !== r.harness ||
            a.version !== r.version ||
            a.reported !== r.reported ||
            a.level !== r.level ||
            a.provider !== r.provider,
        )
      )
        throw Error("Unbalanced comparison");
      const grades = g.map((a) => a.grades!).flat();
      const repeated = grades.filter((c) => c.id.startsWith("dev-het-"));
      const measured = repeated.filter((c) => c.sense !== "missing");
      const cards = grades.filter((c) => c.published && c.exact).length;
      const tokens = total(g.map((a) => a.tokens));
      return {
        name: r.requested === "sonnet" ? r.reported! : r.requested!,
        via: r.harness + " " + r.version,
        effort: r.flag,
        confirmed: r.level,
        calls: g.length,
        errors: g.filter((a) => !a.ok).length,
        slots: grades.length,
        cards,
        matches: grades.filter((c) => c.sense === "acceptable").length,
        knownBad: measured.filter((c) => c.sense === "known_bad").length,
        measured: measured.length,
        ipa: measured.filter((c) => c.ipa === "correct").length,
        queries: grades.filter((c) => c.query).length,
        descriptions: grades.filter((c) => c.description).length,
        ms: median(g.map((a) => a.ms)),
        pairedMs: median(paired.map((a) => a.ms)),
        tokens,
        perCard: tokens && cards ? Math.round(tokens / cards) : null,
      };
    })
    .sort((a, b) => a.ms - b.ms);
}

export function matchedTable(
  table: (headers: string[], items: unknown[][]) => string,
) {
  const all = matchedRows();
  const low = all.filter((g) => g.effort === "low");
  const summary = table(
    [
      "Requested configuration",
      "Harness",
      "Calls",
      "Cue hits",
      "Exact cards",
      "Median ms",
      "Tokens / exact card",
    ],
    low.map((g) => [
      g.name,
      g.via,
      g.calls,
      g.matches + "/" + g.slots,
      g.cards + "/" + g.slots,
      g.ms,
      g.perCard,
    ]),
  );
  const chart = low
    .map(
      (g) =>
        g.name.padEnd(21) +
        "█".repeat(Math.round(g.ms / 1000)) +
        " " +
        g.ms +
        " ms",
    )
    .join("\n");
  const paired = table(
    [
      "Configuration",
      "Flag",
      "Reported level",
      "Paired median ms",
      "Failed calls",
      "Alternate cues / scored",
      "Exact IPA key / scored",
      "Descriptions",
      "Queries",
    ],
    all.map((g) => [
      g.name,
      g.effort,
      g.confirmed,
      g.pairedMs,
      g.errors + "/" + g.calls,
      g.knownBad + "/" + g.measured,
      g.ipa + "/" + g.measured,
      g.descriptions + "/" + g.slots,
      g.queries + "/" + g.slots,
    ]),
  );
  const intro =
    "20 December 2026 UTC · Explicit selection · Four low-effort calls per row, 16 target slots across 12 distinct development cases. Each request contains four targets. The two calls on repeated words are replicates. Sonnet is the reported resolution of the sonnet alias. GPT is the CLI argument only. The two Gemini IDs were confirmed by ACP. Exact cards count published cards with matching evidence in offline replay. Cue hits screen Spanish glosses. Human usefulness is unknown.";
  return { summary, chart, paired, intro };
}
