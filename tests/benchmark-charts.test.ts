import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import counters from "../docs/benchmark/2026/counters.json" with { type: "json" };
import maintainability from "../docs/benchmark/2026/maintainability.json" with { type: "json" };
import matched from "../docs/benchmark/2026/matched-2026-v1.json" with { type: "json" };
import optimizations from "../docs/benchmark/2026/optimizations.json" with { type: "json" };
import { generateAllBenchmarkCharts } from "../evals/benchmark/charts.ts";
import {
  aggregateHistoricalGroups,
  summarizePostHocRepeatedChecks,
} from "../evals/benchmark/report-data.ts";
import {
  buildFull2026Report,
  buildReadmeBenchmarkSection,
} from "../evals/benchmark/report-sections.ts";

const normalize = (content: string) =>
  content.replaceAll("\r\n", "\n").trimEnd() + "\n";

test("all 11 benchmark SVG charts are well-formed, gradient-free, and match disk", async () => {
  const charts = generateAllBenchmarkCharts();
  assert.equal(charts.length, 11);

  for (const chart of charts) {
    assert.ok(chart.svg.startsWith("<svg "), `${chart.id} starts with <svg`);
    assert.ok(chart.svg.endsWith("</svg>"), `${chart.id} ends with </svg>`);
    assert.ok(chart.svg.includes('viewBox="0 0 880 '), `${chart.id} viewBox`);
    assert.equal(
      /linearGradient|radialGradient/i.test(chart.svg),
      false,
      `${chart.id} must not use gradients`,
    );
    const onDisk = await readFile(chart.filePath, "utf8");
    assert.equal(
      normalize(onDisk),
      normalize(chart.svg),
      `${chart.filePath} matches generator output`,
    );
  }
});

test("chart figures stay consistent with frozen 2026 datasets", () => {
  const charts = new Map(
    generateAllBenchmarkCharts().map((chart) => [chart.id, chart.svg]),
  );

  assert.match(charts.get("latency-by-model")!, /7,566 ms/);
  assert.match(charts.get("latency-by-model")!, /19,591 ms/);
  assert.match(charts.get("tokens-per-exact-card")!, /1,151 tok\/card/);
  assert.match(charts.get("tokens-per-exact-card")!, /2,403 tok\/card/);
  assert.match(
    charts.get("tokens-per-exact-card")!,
    /Not reported by provider/,
  );
  assert.match(charts.get("grouped-vs-individual-translation")!, /−48\.6%/);
  assert.match(charts.get("grouped-vs-individual-translation")!, /2,463\.5 ms/);
  assert.match(charts.get("deck-scaling-controlled")!, /CONTROLLED OFFLINE/i);
  assert.match(charts.get("repair-burden")!, /LIVE RELEASE PROBE/);
  assert.match(charts.get("repeated-occurrence-ablation")!, /45\/45/);
  assert.match(charts.get("optimizations-before-after")!, /9 → 3 calls/);
  assert.match(charts.get("maintainability-evolution")!, /1,311 → 540/);
  assert.match(charts.get("maintainability-evolution")!, /3 → 0/);
});

test("recovered counters and post-hoc occurrence checks stay consistent with matched data", () => {
  const postHoc = summarizePostHocRepeatedChecks();
  assert.equal(postHoc.totalScored, 45);
  assert.equal(postHoc.noAlternateCue, 45);
  assert.equal(postHoc.compatibleIpa, 45);
  assert.equal(postHoc.visualAligned, 45);
  assert.equal(postHoc.visualConflict, 0);

  assert.equal(aggregateHistoricalGroups().length, 6);
  assert.equal(counters.length, 48);
  assert.equal(
    counters.filter((entry) => entry.study === "matched").length,
    matched.rows.length,
  );
  assert.equal(optimizations.offlineBoundedRepair.callsBefore, 9);
  assert.equal(optimizations.offlineBoundedRepair.callsAfter, 3);
  assert.equal(maintainability.decision, "D69");
});

test("generated benchmark markdown embeds all 11 charts and matches committed report", async () => {
  const report = buildFull2026Report();
  const readmeSection = buildReadmeBenchmarkSection();
  for (const chart of generateAllBenchmarkCharts()) {
    const relativeName = chart.filePath.replace("docs/benchmark/2026/", "");
    assert.ok(
      report.includes(relativeName),
      `2026 README embeds ${relativeName}`,
    );
  }
  assert.ok(
    readmeSection.includes("docs/benchmark/2026/charts/latency-by-model.svg"),
  );
  const committed = await readFile("docs/benchmark/2026/README.md", "utf8");
  assert.equal(normalize(committed), normalize(report));
});

test("relative links in public benchmark and architecture docs resolve on disk", async () => {
  const docsToCheck = [
    "README.md",
    "docs/ARCHITECTURE.md",
    "docs/WORKFLOW.md",
    "docs/engineering/README.md",
    "docs/benchmark/README.md",
    "docs/benchmark/2026/README.md",
    "docs/benchmark/authenticated.md",
  ];
  const linkPattern = /(?:!?\[[^\]]*\]\(|<img[^>]+src=")([^")]+)[") ]/g;

  for (const docPath of docsToCheck) {
    const content = await readFile(docPath, "utf8");
    const baseDir = dirname(resolve(docPath));
    for (const match of content.matchAll(linkPattern)) {
      const target = match[1];
      if (
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("#") ||
        target.startsWith("mailto:")
      ) {
        continue;
      }
      const cleanPath = target.split("#")[0];
      if (!cleanPath) continue;
      const resolved = resolve(baseDir, cleanPath);
      await access(resolved);
    }
  }
});
