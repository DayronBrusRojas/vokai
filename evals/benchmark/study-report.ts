import cards from "../../docs/benchmark/2026/matched-2026-v1.json" with { type: "json" };
import reader from "../../docs/benchmark/2026/reader-2026-v1.json" with { type: "json" };
import lit from "../../docs/benchmark/2026/literary-2026-v1.json" with { type: "json" };
import aliases from "../../docs/benchmark/2026/aliases-2026-v1.json" with { type: "json" };
import release from "../../docs/benchmark/2026/release-pr4.json" with { type: "json" };
import { median } from "./report.ts";
export function accounting(previous: number) {
  const used =
    previous +
    cards.rows.length +
    reader.rows.length +
    lit.length +
    release.claims.length +
    aliases.length;
  return `${previous} earlier attempts + ${cards.rows.length} matched calls + ${release.claims.length} deployment probes + ${reader.rows.length} reader calls + ${lit.length} literary probes + ${aliases.length} alias probes = ${used} observed. Six previous reservations remain counted. **${used + 6}/148 accounted for, ${148 - used - 6} unused.** Includes invalid results and repairs. No new billing enabled. The historical plan is a dry estimate only.`;
}
export function studyReport(
  table: (headers: string[], items: unknown[][]) => string,
) {
  const data = Object.entries(
    Object.groupBy(reader.rows, (r) => r.requested),
  ).map(([model, group]) => {
    const g = group!;
    if (g.length !== 2 || g[0].batch === g[1].batch)
      throw Error("Missing reader batch");
    const grades = g.map((r) => r.grades).flat();
    const pair = cards.rows.filter(
      (r) => r.task === "translations" && r.requested === model,
    );
    return [
      model,
      g.filter((r) => r.ok).length + "/2",
      grades.filter((r) => r.covered).length + "/16",
      grades.reduce((s, c) => s + c.hits, 0) +
        "/" +
        grades.reduce((s, c) => s + c.cues, 0),
      median(g.map((r) => r.ms)),
      pair.filter((r) => r.explicitSheath).length + "/2",
      median(pair.map((r) => r.ms)),
    ];
  });
  const t = release.ten;
  return `Paired medians compare only the two calls per effort on the same four targets. Other columns include all attempts at that effort. The medium Sonnet batch in slot 25 returned null verb forms for a noun. Its four slots count as missing. Across the other 45 repeated targets, no gloss matched an alternate-sense cue. The three words recur across configurations. This cannot establish an error rate on unseen text. Exact IPA agreement penalizes an alternative stressed verb vowel in *record*. [Interpretation and protocol](../authenticated.md) · [Card and repair rows](matched-2026-v1.json).

### Reader and literary translation

${table(["Requested", "Valid calls", "Coverage", "Literal cues", "Reader median ms", "Sheath explicit", "Pair median ms"], data)}

[Reader](reader-2026-v1.json) used two batches of eight language-2026.1 cases per configuration. Medians include failed calls. Literal matches are sensitive to synonyms. The last two columns describe separate two-item translations repeated twice. A missing noun can be implicit in a verb. Naturalness is ungraded.

[Long-context probe](literary-2026-v1.json) used 100 preceding sentences and three new paragraphs. The dialogue, thought and detail checks are string tests. A dash means no valid response.

${table(
  [
    "Requested",
    "Reported",
    "Paragraphs",
    "Dialogue",
    "Thought",
    "Brass + third + blue",
    "ms",
  ],
  lit.map((r) => [
    r.model,
    r.reported,
    r.covered + "/3",
    r.ok ? r.dialogue : null,
    r.ok ? r.thought : null,
    r.ok ? r.brass && r.third && r.blue : null,
    r.ms,
  ]),
)}

Separate [alias probes](aliases-2026-v1.json) used the short translation task. ${aliases.map((r) => r.model + " → " + (r.reported ?? r.error)).join(", ")}. No effective Claude effort is reported.

### Deployment measurement

[PR 4 release](release-pr4.json) · ${t.commit} · Codex default, fast, one-off worker, seeded candidates and no media. ${t.published}/${t.size} cards, ${t.exact} exact citations, ${t.duplicates} repeated lemmas. First checkpoint ${t.firstMs} ms, elapsed ${t.elapsedMs} ms, ${t.calls.length} calls including ${t.repairs} repairs. The first run stopped after four calls. A new capped run recovered the ten-card case and exhausted the shared 16-call cap during the 25-card case. No completed live scaling curve. Earlier automatic timings use a different workload.`;
}
