import review from "../../docs/benchmark/2026/review.json" with { type: "json" };
const [correct, incorrect, uncertain] = review.original.ratings.sentence;
import { readFile, writeFile } from "node:fs/promises";
import captures from "../../docs/benchmark/2026/captures.json" with { type: "json" };
import application from "../../docs/benchmark/2026/application.json" with { type: "json" };
import decks from "../../docs/benchmark/2026/decks.json" with { type: "json" };
import media from "../../docs/benchmark/2026/media.json" with { type: "json" };
import catalog from "../../docs/benchmark/2026/catalog.json" with { type: "json" };
import { median, total, quotaPlan, repairComparison } from "./report.ts";

const models = catalog.flatMap(
  (p) =>
    p.models?.map((m) => m.id) ??
    p.options?.find((o) => o.category === "model")?.options.map((m) => m.id) ??
    [],
);
const plan = quotaPlan(models);
if (process.argv.includes("--plan")) {
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}
const rows = captures.rows;
type Row = (typeof rows)[number];
const combined = rows.filter(
  (r) => r.taskId === "combined" && !r.study.startsWith("h03"),
);
const repair = repairComparison(
  rows.filter((r) => r.study === "translation-batch-2026-v1"),
);
const sum = (group: Row[], key: keyof Row) =>
  group.reduce((s, r) => {
    const v = r[key];
    if (typeof v !== "number") throw Error("Missing " + key);
    return s + v;
  }, 0);
const groups = Object.values(
  Object.groupBy(combined, (r) =>
    JSON.stringify([
      r.study,
      r.provider,
      r.harnessVersion,
      r.protocol,
      r.requestedModel,
      r.effectiveModel,
      r.reportedEffort,
      r.requestedPreference,
      r.assembledHash,
      r.datasetHash,
    ]),
  ),
)
  .map((batch) => {
    const g = batch!,
      r = g[0],
      n = sum(g, "requested");
    const score = (key: keyof Row) => sum(g, key) + "/" + n;
    return {
      provider: r.provider === "codex" ? "Codex" : "Antigravity",
      harness: r.protocol + " " + (r.harnessVersion ?? "—"),
      label: r.effectiveModel ?? "—",
      mode: r.requestedPreference,
      effort: r.reportedEffort ?? "—",
      calls: g.length,
      coverage: score("accepted"),
      identity: score("identity"),
      matches: score("matches"),
      bad: score("bad"),
      ipa: sum(g, "ipaMatches") + "/" + sum(g, "ipaExpected"),
      desc: score("descriptions"),
      queries: score("queries"),
      fields: ["glosses", "examples", "translations"]
        .map((k) => sum(g, k as keyof Row))
        .join(" / "),
      latency: median(g.map((a) => a.latencyMs)),
      errors: sum(g, "errors"),
      input: total(g.map((a) => a.inputTokens)),
      output: total(g.map((a) => a.outputTokens)),
      tokens: total(g.map((a) => a.totalTokens)),
    };
  })
  .sort((a, b) => a.latency - b.latency);
if (
  groups.length !== 6 ||
  groups.some((g) => g.calls !== 2) ||
  rows.length !== 24 ||
  application.length !== 17 ||
  rows.some((r) => r.requestedModel !== null) ||
  rows.some((r) => !r.timestamp.startsWith(captures.date))
)
  throw Error("Frozen study boundary changed");
function table(headers: string[], items: unknown[][]) {
  return [headers, headers.map(() => "---"), ...items]
    .map(
      (line) =>
        "| " +
        line
          .map((c) =>
            String(c ?? "—")
              .replaceAll("|", "/")
              .replace(/[\r\n]/g, " "),
          )
          .join(" | ") +
        " |",
    )
    .join("\n");
}
const summary = table(
  [
    "Harness",
    "Reported model label",
    "Mode",
    "Sense cues",
    "Covered",
    "Errors",
    "Median ms",
    "Tokens",
  ],
  groups.map((g) => [
    g.provider + " " + g.harness,
    g.label,
    g.mode,
    g.matches,
    g.coverage,
    g.errors,
    g.latency,
    g.tokens,
  ]),
);
const title = "Vokai Language Benchmark — 2026 Edition";
const intro = `**${captures.date} UTC · Exploratory** · Two four-item calls per configuration on the same eight development cases. Sorted by median request latency. Sense cues are lexical screening flags. Coverage counts published candidates. Errors count failed calls. A dash means unavailable. No exact model ID was requested or confirmed in these runs.`;
const batch = `Two matched rounds of translation repair took a median **${repair.a} ms** for two serial calls and **${repair.b} ms** for one batch of two (−${repair.reduction}%). This measures service time for a subtask.`;
const root = `<!-- benchmark:start -->
## ${title}

${intro}

${summary}

${batch} The [full leaderboard](docs/benchmark/2026/README.md) separates contextual fit, mining, cards, decks, media and efficiency. [Reproduce the evidence](docs/benchmark/README.md) with \`npm run benchmark:check\`. [Provider capabilities](docs/benchmark/providers.md) and [proposed budget](docs/benchmark/2026/README.md#experimental-budget) explain which comparisons remain open.
<!-- benchmark:end -->`;
const timed = application.filter((r) => r.totalTokens !== null);
const detail = table(
  [
    "Provider / mode",
    "CLI effort field",
    "Input",
    "Output",
    "Identity",
    "Bad translation cues",
    "IPA",
    "Gloss / example / translation present",
    "Visual description",
    "Query",
  ],
  groups.map((g) => [
    g.provider + " " + g.mode,
    g.effort,
    g.input,
    g.output,
    g.identity,
    g.bad,
    g.ipa,
    g.fields,
    g.desc,
    g.queries,
  ]),
);
const mining = rows.filter((r) => r.study === "mining-schema-v1");
const selector = rows.filter((r) => r.study.startsWith("h03"));
const modes = decks.cases.map((c) => {
  const r = c.runs[0],
    m = (f: (v: typeof r) => number) => median(c.runs.map(f));
  const complete = m((v) => v.usefulCards),
    calls = m((v) => v.modelCalls);
  return [
    c.size,
    c.mode,
    m((v) => v.returnedCards),
    m((v) => v.evidenceExact),
    m((v) => v.duplicateCards),
    m((v) => v.failures),
    calls,
    m((v) => v.repairs),
    m((v) => v.repairsPerCandidate).toFixed(2),
    m((v) => v.firstCardMs),
    m((v) => v.linguisticCompletedMs),
    (complete / calls).toFixed(2),
    m((v) => v.latencyMs / v.usefulCards).toFixed(1),
  ];
});
const observed = rows.length + application.length;
const visual = media.synthetic.visual,
  ipa = media.synthetic.pronunciation;
const report = `# ${title}

Generated with \`npm run benchmark:report\` from release ${captures.edition}. [Engineering report](../README.md) · [Per-call metadata](captures.json) · [Application](application.json) · [Catalogue](catalog.json)

${intro}

${summary}

### Median time per four-card request

\`\`\`text
${groups.map((g) => (g.provider + " " + g.mode).padEnd(23) + "█".repeat(Math.round(g.latency / 1000)) + " " + g.latency + " ms").join("\n")}
\`\`\`

One block represents about one second. The balanced ACP configuration matched the most reference cues on this sample. More effort did not consistently improve agreement. There is no independent replication here. Harness builds differ or are unavailable, and no configuration has a confirmed model revision. No tail percentile is reported for these tiny strata.

${detail}

ACP returned a display label including the selected level. The Codex effort field repeats the CLI setting. Neither proves the internal effort used. All six rows use combined v2. The IPA denominator includes only annotated targets. Visual fields and study fields count nonblank strings, including cases where no search was needed. More strings do not imply better pedagogy. Cached and reasoning counts are unavailable for this comparison.

## Category standings

| Category | Evidence | Decision |
| --- | --- | --- |
| Best Translation | ${correct} correct, ${incorrect} incorrect and ${uncertain} uncertain sentence rating across a partial blind sample. Two matched repair rounds below. | Open. Naturalness and fidelity require paired review. |
| Best Contextual Understanding | Alternate senses in ${review.derived.inspectedAlternateSenses} inspected proposals. The selector changed cue matches from ${selector[0].matches}/${selector[0].requested} to ${selector[1].matches}/${selector[1].requested}. | Open. Three dev cases and fixed order. |
| Best Vocabulary Selection | Both mining arms below located the annotated spans. | Open. Additional words have no utility labels. |
| Best Deck Generation | ${decks.cases.flatMap((c) => c.runs).length} scripted runs, one live automatic flow published 7/8. | Open. No human-accepted scaling curve. |
| Best Visual Grounding | ${visual.passed}/${visual.total} fixture checks, two images retrieved in the seven-card flow. | Open. Retrieval does not certify relevance. |
| Best Efficiency | Incomplete token coverage and no independent denominator of useful cards. | Open. |
| Best Latency | Two requests per configuration in the table above. | Open. Replicate under matched conditions. |

[Blind review](review.json) covered ${review.original.reviewed}/${review.original.proposals} proposals. The ${review.original.ratings.sense[0]} positive sense marks included valid alternate senses. [Separate inspection](../../engineering/review-findings.md) found a missing position in legacy requests. Contextual accuracy remains unknown.

No overall score. The measures have different units, missing denominators and no approved weighting.

## Targeting and vocabulary

Antigravity ACP 1.6.0, Gemini Helium · low, fast. The selector study changed the input shape on three repeated forms. The mining study kept the v2 instructions and varied only the schema. All calls returned valid results with no retries. Token counts unavailable.

${table(
  [
    "Mining schema",
    "Calls",
    "Targets located",
    "Accepted / returned",
    "Median ms",
  ],
  ["v2", "indexed-schema"].map((arm) => {
    const g = mining.filter((r) => r.arm === arm);
    return [
      arm,
      g.length,
      sum(g, "hits") + "/" + sum(g, "expected"),
      sum(g, "accepted") + "/" + sum(g, "returned"),
      median(g.map((r) => r.latencyMs)),
    ];
  }),
)}

## Translation repair

${batch} Antigravity ACP 1.6.0, Gemini Helium · low, fast, translations v2. Six calls, no retries or failures. Both arms preserved all four identities and explicitly retained the sheath twice. [Design and limits](../repair.md)

${table(
  ["Round", "Two serial calls (ms)", "One batch (ms)"],
  repair.pairs.map((p, i) => [i + 1, p.single, p.group]),
)}

## Deck scaling

[Scripted provider](../decks.md), ${decks.conditions.repetitions} runs per cell. Medians in milliseconds. Complete means essential fields are present. First measures a publication checkpoint. Language measures completion before media. The final two columns use structurally complete cards as a proxy. Semantic duplication, accepted cards, tokens per useful card and media completion are unknown.

${table(["Size", "Scenario", "Published", "Exact evidence", "Duplicate lemmas", "Lost", "Calls", "Repairs", "Repairs / item", "First", "Language", "Complete / call", "ms / complete"], modes)}

## Media and deployed workflow

[Offline media](../media.md) passed ${ipa.passed}/${ipa.total} pronunciation fixtures. Local ${media.real.voice} synthesized ${media.real.samples.filter((s) => s.synthesized).length} samples in ${media.real.elapsedMs} ms. No listening grades. The separate [deployed run](../../engineering/functional-validation.md) first published at 60,805 ms, reached first audio at 72,248 ms, first image at 115,061 ms and stopped at 122,536 ms with five images still pending.

Across the automatic deck, reader and follow-up operations at f6e2dfc, ${application.length} Codex exec JSONL attempts included ${application.filter((r) => r.outcome !== "ok").length} invalid responses and ${application.filter((r) => r.retry).length} retry. Fast mode, CLI 0.177.3 and low when recorded. No confirmed model. ${timed.length} attempts reported ${total(timed.map((r) => r.totalTokens))} tokens in all (${total(timed.map((r) => r.inputTokens))} input including ${total(timed.map((r) => r.cachedInputTokens))} cached, ${total(timed.map((r) => r.outputTokens))} output). Two missing totals prevent an exact cost per deck. The worker observations are separate from the benchmark captures.

## Experimental budget

${rows.length} archived calls + ${application.length} application attempts = ${observed} observed. Six unresolved reservations remain counted. ${observed + 6}/52 accounted, ${52 - observed - 6} available. No automatic spending. The [catalogue snapshot](catalog.json) exposed ${models.join(", ")}. Each proposed cell pairs one ID with low, medium or high, subject to a fresh capability and allowance check. Claude requires personal sign-in and remains outside these totals.

${table(
  [
    "Stage",
    "Repeats",
    "Base / repeat",
    "Repairs",
    "Retries",
    "Max / cell",
    "Max for " + plan.cells.length + " cells",
  ],
  plan.stages.map((s) => [
    s.name,
    s.repeats,
    s.base,
    s.repairs,
    s.retries,
    s.perCell,
    s.ceiling,
  ]),
)}

**Approval requested only for calibration** as an additional ${plan.stages[0].ceiling} attempts, increasing the ceiling to ${52 + plan.stages[0].ceiling} and preserving the existing five. No paid fallback. The other stages are separate alternatives for planning. Unused allowances expire with their stage. [Controls, stop rules and pending work](../README.md)
`;
const normalize = (s: string) => s.replaceAll("\r\n", "\n").trimEnd() + "\n";
async function publish(file: string, body: string) {
  if (process.argv.includes("--check")) {
    if (normalize(await readFile(file, "utf8")) !== normalize(body))
      throw Error("Stale " + file);
  } else await writeFile(file, normalize(body));
}
const readme = normalize(await readFile("README.md", "utf8"));
const updated = readme.replace(
  /<!-- benchmark:start -->[\s\S]*?<!-- benchmark:end -->/,
  root,
);
if (!readme.includes("<!-- benchmark:start -->") || !updated.includes(root))
  throw Error("Missing README markers");
await publish("README.md", updated);
await publish("docs/benchmark/2026/README.md", report);
console.log(
  "2026.1 public tables and chart " +
    (process.argv.includes("--check") ? "verified" : "generated"),
);
