import application from "../../docs/benchmark/2026/application.json" with { type: "json" };
import captures from "../../docs/benchmark/2026/captures.json" with { type: "json" };
import decks from "../../docs/benchmark/2026/decks.json" with { type: "json" };
import media from "../../docs/benchmark/2026/media.json" with { type: "json" };
import review from "../../docs/benchmark/2026/review.json" with { type: "json" };
import { matchedTable } from "./matched-report.ts";
import { median, repairComparison, total } from "./report.ts";
import {
  aggregateHistoricalGroups,
  buildDeckScalingRows,
  type PostHocRepeatedSummary,
  sumCaptureField,
  summarizePostHocRepeatedChecks,
} from "./report-data.ts";
import { accounting, studyReport } from "./study-report.ts";

export function formatMarkdownTable(
  headers: string[],
  rows: unknown[][],
): string {
  const escapeCell = (value: unknown) =>
    String(value ?? "—")
      .replaceAll("|", "/")
      .replace(/[\r\n]/g, " ");
  return [headers, headers.map(() => "---"), ...rows]
    .map((cells) => `| ${cells.map(escapeCell).join(" | ")} |`)
    .join("\n");
}

function buildCategoryStandingsTable(
  postHoc: PostHocRepeatedSummary,
  totalDeckRuns: number,
): string {
  const [correct, incorrect, uncertain] = review.original.ratings.sentence;
  return formatMarkdownTable(
    [
      "Category",
      "Observed leader on current sample",
      "Evidence & limitations",
      "Status",
    ],
    [
      [
        "Translation Quality",
        "No universal leader (screened: gemini-4-hydrogen 13/16 reader cues; 4/4 valid configs passed literary cues)",
        `${correct} correct, ${incorrect} incorrect, ${uncertain} uncertain in partial blind review; 16-case reader literal screen is synonym-sensitive.`,
        "Open — paired human review required",
      ],
      [
        "Contextual Accuracy",
        "All 4 matched configs: 0/45 alternate cues (3/3 on H03 selector treatment)",
        `Post-hoc screen: ${postHoc.visualAligned}/${postHoc.totalScored} aligned visuals, ${postHoc.visualConflict}/${postHoc.totalScored} conflicts, ${postHoc.compatibleIpa}/${postHoc.totalScored} compatible IPA. Earlier legacy review found ${review.derived.inspectedAlternateSenses} alternate senses from missing offsets.`,
        "Open — heuristic screening, small repeated sample",
      ],
      [
        "Flashcard Generation",
        "gemini-4-hydrogen, gemini-helium, claude-sonnet-5-5 (16/16 cue hits, 16/16 exact cards at low effort)",
        "Deterministic replay verifies citations, offsets and required fields; gpt-6.3-astra hit 14/16 cues and 16/16 exact cards. Medium Sonnet failed 1/2 calls on schema.",
        "Open — no paired human acceptance labels",
      ],
      [
        "Deck Generation",
        "Pipeline verified up to 100 cards offline (48 runs); live PR #4 Codex seeded 10-card deck completed in 92.7 s (6 repairs)",
        `${totalDeckRuns} controlled scripted runs across 10/25/50/100; live 25-card seeded run hit the 16-call sub-study cap before finishing.`,
        "Open — incomplete live scaling curve",
      ],
      [
        "Visual Grounding",
        "Deterministic hybrid router: 7/7 offline fixture checks passed",
        "Live matched runs check description/query presence only; retrieval does not certify blind image relevance.",
        "Open — no blind visual relevance panel",
      ],
      [
        "Latency",
        "gemini-4-hydrogen (7,566 ms low-effort cards; 2,953 ms literary probe) · gemini-helium (3,743 ms reader batches)",
        "Four low-effort card calls and two reader calls per configuration on a single host; small sample, no tail p95.",
        "Provisional — replicate on larger sample",
      ],
      [
        "Token Efficiency",
        "claude-sonnet-5-5 (1,151 tokens/exact card) vs gpt-6.3-astra (2,403 tokens/exact card, 78.6% cached input)",
        "Antigravity ACP does not report per-request token totals (unavailable, not zero). Denominator is structural exact cards, not human-accepted cards.",
        "Partial — provider telemetry incomplete",
      ],
      [
        "Reliability",
        "gemini-4-hydrogen, gemini-helium, gpt-6.3-astra (0 failed matched calls across low+medium; 2/2 valid reader calls)",
        "claude-sonnet-5-5 had 1 schema failure (medium slot 25) and 1 adapter failure (reader batch 2); opus failed literary probe (invalid); fable unavailable.",
        "Observed on dev sample — track across larger runs",
      ],
    ],
  );
}

export function buildReadmeBenchmarkSection(): string {
  const repair = repairComparison(
    captures.rows.filter((row) => row.study === "translation-batch-2026-v1"),
  );
  const live = matchedTable(formatMarkdownTable);
  const postHoc = summarizePostHocRepeatedChecks();
  return `<!-- benchmark:start -->
## Vokai Language Benchmark — 2026 Edition

${live.intro}

${live.summary}

<p align="center"><img src="docs/benchmark/2026/charts/latency-by-model.svg" alt="Median latency by model across matched low-effort card batches, reader batches, and the 100-sentence literary probe" width="820"></p>

Two matched rounds of translation repair took a median **${repair.a} ms** for two serial calls and **${repair.b} ms** for one batch of two (−${repair.reduction}%). Across ${postHoc.totalScored} scored repeated-word slots in the matched study, post-hoc screening found **${postHoc.visualConflict}/${postHoc.totalScored} alternate-sense visual conflicts** and **${postHoc.compatibleIpa}/${postHoc.totalScored} compatible verb/noun IPA variants** once equivalent CMUdict stress variants of *record* are accounted for.

See the [2026 Edition Leaderboard & Charts](docs/benchmark/2026/README.md), [Engineering Report & Protocol](docs/benchmark/README.md), [Provider Capabilities](docs/benchmark/providers.md), and [Request Accounting](docs/benchmark/2026/README.md#experimental-budget). Reproduce all tables and charts offline with \`npm run benchmark:check\`.
<!-- benchmark:end -->`;
}

export function buildFull2026Report(): string {
  const groups = aggregateHistoricalGroups();
  const repair = repairComparison(
    captures.rows.filter((row) => row.study === "translation-batch-2026-v1"),
  );
  const live = matchedTable(formatMarkdownTable);
  const postHoc = summarizePostHocRepeatedChecks();
  const timedApp = application.filter((row) => row.totalTokens !== null);
  const mining = captures.rows.filter(
    (row) => row.study === "mining-schema-v1",
  );
  const selector = captures.rows.filter((row) => row.study.startsWith("h03"));
  const observedCount = captures.rows.length + application.length;
  const visual = media.synthetic.visual;
  const ipa = media.synthetic.pronunciation;
  const totalDeckRuns = decks.cases.flatMap((c) => c.runs).length;

  const historicalSummaryTable = formatMarkdownTable(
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
      `${g.provider} ${g.harness}`,
      g.label,
      g.mode,
      g.matches,
      g.coverage,
      g.errors,
      g.latency,
      g.tokens,
    ]),
  );

  const historicalDetailTable = formatMarkdownTable(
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
      `${g.provider} ${g.mode}`,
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

  const miningTable = formatMarkdownTable(
    [
      "Mining schema",
      "Calls",
      "Targets located",
      "Accepted / returned",
      "Median ms",
    ],
    ["v2", "indexed-schema"].map((arm) => {
      const armRows = mining.filter((row) => row.arm === arm);
      return [
        arm,
        armRows.length,
        `${sumCaptureField(armRows, "hits")}/${sumCaptureField(armRows, "expected")}`,
        `${sumCaptureField(armRows, "accepted")}/${sumCaptureField(armRows, "returned")}`,
        median(armRows.map((row) => row.latencyMs)),
      ];
    }),
  );

  const repairTable = formatMarkdownTable(
    ["Round", "Two serial calls (ms)", "One batch (ms)"],
    repair.pairs.map((pair, idx) => [idx + 1, pair.single, pair.group]),
  );

  const deckScalingTable = formatMarkdownTable(
    [
      "Size",
      "Scenario",
      "Published",
      "Exact evidence",
      "Duplicate lemmas",
      "Lost",
      "Calls",
      "Repairs",
      "Repairs / item",
      "First",
      "Language",
      "Complete / call",
      "ms / complete",
    ],
    buildDeckScalingRows(),
  );

  const categoryTable = buildCategoryStandingsTable(postHoc, totalDeckRuns);

  return `# Vokai Language Benchmark — 2026 Edition

Generated with \`npm run benchmark:report\` from release ${captures.edition}. [Engineering report](../README.md) · [Per-call metadata](captures.json) · [Token counters](counters.json) · [Application](application.json) · [Catalogue](catalog.json)

## Authenticated comparison

${live.intro}

${live.summary}

${live.paired}

Post-hoc repeated-word screen across the ${postHoc.totalScored} scored heteronym slots (from \`matched-2026-v1.json\`): **${postHoc.compatibleIpa}/${postHoc.totalScored} compatible IPA variants**, **${postHoc.visualAligned}/${postHoc.totalScored} target-aligned visual descriptions**, and **${postHoc.visualConflict}/${postHoc.totalScored} alternate-sense visual conflicts**.

![Latency by model](charts/latency-by-model.svg)

![Semantic cues and IPA by configuration](charts/semantic-cues-by-config.svg)

![Quality screening vs speed](charts/quality-vs-speed.svg)

![Reported tokens per exact replayed card](charts/tokens-per-exact-card.svg)

${studyReport(formatMarkdownTable)}

## Category standings (2026.1)

Observed best configurations per dimension on the available 2026.1 evidence. No single model is claimed to be universally superior, and no composite overall score is computed because metrics use incompatible units and incomplete denominators.

${categoryTable}

[Blind review](review.json) covered ${review.original.reviewed}/${review.original.proposals} proposals (${review.original.notes} with notes). The ${review.original.ratings.sense[0]} positive sense marks included valid alternate senses. [Separate inspection](../../engineering/review-findings.md) traced four alternate senses to missing occurrence positions in legacy inputs.

## Historical defaults & reasoning effort

**${captures.date} UTC · Exploratory** · Two four-item calls per configuration on the same eight development cases. Sorted by median request latency. Sense cues are lexical screening flags. Coverage counts published candidates. Errors count failed calls. A dash means unavailable. No exact model ID was requested or confirmed in these runs.

${historicalSummaryTable}

![Effect of reasoning effort across matched and historical studies](charts/reasoning-effort-effect.svg)

${historicalDetailTable}

ACP returned a display label including the selected level. The Codex effort field repeats the CLI setting. Neither proves the internal effort used. All six rows use combined v2. The IPA denominator includes only annotated targets. Visual fields and study fields count nonblank strings, including cases where no search was needed.

## Targeting, repeated occurrences & vocabulary mining

Antigravity ACP 1.6.0, Gemini Helium · low, fast. The H03 selector study changed the input shape on three repeated forms (${selector[0].matches}/${selector[0].requested} → ${selector[1].matches}/${selector[1].requested} heuristic sense cues; ${selector[0].ipaMatches}/${selector[0].ipaExpected} → ${selector[1].ipaMatches}/${selector[1].ipaExpected} model IPA). The mining study kept the v2 instructions and varied only the schema. All calls returned valid results with no retries. Token counts unavailable.

![Repeated-occurrence ablation](charts/repeated-occurrence-ablation.svg)

${miningTable}

## Translation repair & optimizations

Two matched rounds of translation repair took a median **${repair.a} ms** for two serial calls and **${repair.b} ms** for one batch of two (−${repair.reduction}%). This measures service time for a subtask. Antigravity ACP 1.6.0, Gemini Helium · low, fast, translations v2. Six calls, no retries or failures. Both arms preserved all four identities and explicitly retained the sheath twice. [Design and limits](../repair.md)

${repairTable}

![Grouped vs individual translation repair](charts/grouped-vs-individual-translation.svg)

![Before vs after engineering optimizations](charts/optimizations-before-after.svg)

## Deck scaling & repair burden (controlled offline)

[Scripted provider](../decks.md), ${decks.conditions.repetitions} runs per cell. Medians in milliseconds. **Simulated / controlled offline replay — do not compare directly with live network inference.** Complete means essential fields are present. Semantic duplication, human-accepted cards, tokens per useful card and media completion are unknown.

${deckScalingTable}

![Controlled offline deck scaling](charts/deck-scaling-controlled.svg)

![Repair burden across controlled runs and live PR #4 probe](charts/repair-burden.svg)

## Media, deployed workflow & maintainability

[Offline media](../media.md) passed ${visual.passed}/${visual.total} visual checks and ${ipa.passed}/${ipa.total} pronunciation fixtures. Local ${media.real.voice} synthesized ${media.real.samples.filter((s) => s.synthesized).length} samples in ${media.real.elapsedMs} ms. No listening grades. The separate [deployed run](../../engineering/functional-validation.md) first published at 60,805 ms, reached first audio at 72,248 ms, first image at 115,061 ms and stopped at 122,536 ms with five images still pending.

Across the automatic deck, reader and follow-up operations at f6e2dfc, ${application.length} Codex exec JSONL attempts included ${application.filter((row) => row.outcome !== "ok").length} invalid responses and ${application.filter((row) => row.retry).length} retry. Fast mode, CLI 0.177.3 and low when recorded. No confirmed model. ${timedApp.length} attempts reported ${total(timedApp.map((row) => row.totalTokens))} tokens in all (${total(timedApp.map((row) => row.inputTokens))} input including ${total(timedApp.map((row) => row.cachedInputTokens))} cached, ${total(timedApp.map((row) => row.outputTokens))} output). Two missing totals prevent an exact cost per deck. The worker observations are separate from the benchmark captures.

![Maintainability evolution after D69 refactoring](charts/maintainability-evolution.svg)

## Experimental budget

${accounting(observedCount)} [Controls, stop rules and pending work](../README.md)
`;
}
