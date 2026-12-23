import captures from "../../docs/benchmark/2026/captures.json" with { type: "json" };
import matched from "../../docs/benchmark/2026/matched-2026-v1.json" with { type: "json" };
import { matchedRows } from "./matched-report.ts";
import { repairComparison } from "./report.ts";
import { extractMatchedGrades } from "./report-data.ts";
import {
  escapeXml,
  FONT_MONO,
  FONT_SANS,
  formatNumber,
  PALETTE,
  renderChartFrame,
  renderHorizontalGrid,
  renderLegend,
  renderUnavailableBar,
} from "./svg-primitives.ts";

export function renderSemanticCuesChart(): string {
  const combined = matched.rows.filter((row) => row.task === "combined");
  const configs = matchedRows().map((summary) => {
    const rows = combined.filter(
      (row) =>
        (row.requested === "sonnet" ? row.reported : row.requested) ===
          summary.name && row.flag === summary.effort,
    );
    const scoredHet = extractMatchedGrades(rows).filter(
      (grade) => grade.id.startsWith("dev-het-") && grade.sense !== "missing",
    );
    const compatIpa = scoredHet.filter(
      (grade) => grade.check?.compatible,
    ).length;
    return {
      label: `${summary.name} (${summary.effort})`,
      cuePct: (summary.matches / summary.slots) * 100,
      cueRatio: `${summary.matches}/${summary.slots}`,
      strictIpaPct:
        summary.measured > 0 ? (summary.ipa / summary.measured) * 100 : 0,
      strictRatio: `${summary.ipa}/${summary.measured}`,
      compatIpaPct:
        scoredHet.length > 0 ? (compatIpa / scoredHet.length) * 100 : 0,
      compatRatio: `${compatIpa}/${scoredHet.length}`,
      failed: summary.errors > 0,
    };
  });

  const xLeft = 228;
  const xRight = 720;
  const yTop = 144;
  const rowGap = 44;
  const scale = (pct: number) => (pct / 100) * (xRight - xLeft);

  const legend = renderLegend(
    [
      { label: "Gloss sense cues (heuristic)", color: PALETTE.navy },
      { label: "Compatible IPA (CMUdict verb/noun)", color: PALETTE.teal },
      { label: "Strict single-key IPA", color: PALETTE.amber },
    ],
    28,
    118,
    245,
  );
  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 6,
    yTop + configs.length * rowGap - 10,
    100,
    [0, 25, 50, 75, 100],
    "%",
  );

  const rowsSvg = configs
    .map((item, idx) => {
      const y = yTop + idx * rowGap;
      const failTag = item.failed ? " *" : "";
      return [
        `  <text x="${xLeft - 12}" y="${y + 20}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="${item.failed ? PALETTE.crimson : PALETTE.ink}">${escapeXml(item.label + failTag)}</text>`,
        `  <rect x="${xLeft}" y="${y}" width="${scale(item.cuePct).toFixed(1)}" height="10" rx="2" fill="${PALETTE.navy}" />`,
        `  <text x="${(xLeft + scale(item.cuePct) + 6).toFixed(1)}" y="${y + 9}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.ink}">${item.cueRatio}</text>`,
        `  <rect x="${xLeft}" y="${y + 12}" width="${scale(item.compatIpaPct).toFixed(1)}" height="10" rx="2" fill="${PALETTE.teal}" />`,
        `  <text x="${(xLeft + scale(item.compatIpaPct) + 6).toFixed(1)}" y="${y + 21}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.teal}">${item.compatRatio}</text>`,
        `  <rect x="${xLeft}" y="${y + 24}" width="${scale(item.strictIpaPct).toFixed(1)}" height="10" rx="2" fill="${PALETTE.amber}" />`,
        `  <text x="${(xLeft + scale(item.strictIpaPct) + 6).toFixed(1)}" y="${y + 33}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.inkMuted}">${item.strictRatio}</text>`,
      ].join("\n");
    })
    .join("\n");

  return renderChartFrame({
    height: 550,
    kicker: "Live inference · Heuristic screening (not human accuracy)",
    kickerColor: PALETTE.teal,
    title: "Heuristic sense-cue hits and heteronym IPA by configuration",
    subtitle:
      "Low: 16 slots (4 calls). Medium: 8 paired slots (2 calls). *Sonnet medium failed slot 25 on schema (4/8 missing).",
    footer:
      "Source: docs/benchmark/2026/matched-2026-v1.json · Compatible IPA accepts CMUdict verb variant record(3) /rɪ.ˈkɔrd/.",
    body: `${legend}\n${grid}\n${rowsSvg}`,
  });
}

export function renderTokensPerExactCardChart(): string {
  const combinedLow = matched.rows.filter(
    (row) => row.task === "combined" && row.flag === "low",
  );
  const models = [
    { key: "sonnet", label: "claude-sonnet-5-5", provider: "Claude Code" },
    { key: "gpt-6.3-astra", label: "gpt-6.3-astra", provider: "Codex CLI" },
    {
      key: "gemini-4-hydrogen",
      label: "gemini-4-hydrogen",
      provider: "Antigravity ACP",
    },
    {
      key: "gemini-helium",
      label: "gemini-helium",
      provider: "Antigravity ACP",
    },
  ];

  const xLeft = 205;
  const xRight = 720;
  const yTop = 150;
  const rowGap = 54;
  const maxPerCard = 2800;
  const scale = (tokens: number) => (tokens / maxPerCard) * (xRight - xLeft);

  const legend = renderLegend(
    [
      { label: "Uncached input / card", color: PALETTE.navy },
      { label: "Cached input / card", color: PALETTE.blue },
      { label: "Output / card", color: PALETTE.teal },
      { label: "Unavailable", color: PALETTE.unavailableStroke, dashed: true },
    ],
    28,
    120,
    185,
  );
  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 8,
    yTop + models.length * rowGap - 14,
    maxPerCard,
    [0, 700, 1400, 2100, 2800],
  );

  const bars = models
    .map((model, idx) => {
      const y = yTop + idx * rowGap;
      const rows = combinedLow.filter((r) => r.requested === model.key);
      const exactCards = extractMatchedGrades(rows).filter(
        (g) => g.published && g.exact,
      ).length;
      const hasTokens = rows.every(
        (r) =>
          typeof r.tokens === "number" &&
          typeof r.input === "number" &&
          typeof r.output === "number",
      );
      const label = [
        `  <text x="${xLeft - 12}" y="${y + 14}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${PALETTE.ink}">${escapeXml(model.label)}</text>`,
        `  <text x="${xLeft - 12}" y="${y + 28}" text-anchor="end" font-family="${FONT_SANS}" font-size="10.5" fill="${PALETTE.inkMuted}">${escapeXml(model.provider)}</text>`,
      ].join("\n");

      if (!hasTokens) {
        return `${label}\n${renderUnavailableBar(xLeft, y + 2, 340, 26, "Not reported by provider (ACP exposes context occupancy only)")}`;
      }

      const totalTokens = rows.reduce((s, r) => s + (r.tokens ?? 0), 0);
      const totalInput = rows.reduce((s, r) => s + (r.input ?? 0), 0);
      const totalCached = rows.reduce((s, r) => s + (r.cached ?? 0), 0);
      const totalOutput = rows.reduce((s, r) => s + (r.output ?? 0), 0);
      const wUncached = scale((totalInput - totalCached) / exactCards);
      const wCached = scale(totalCached / exactCards);
      const wOutput = scale(totalOutput / exactCards);
      const perCard = Math.round(totalTokens / exactCards);

      return [
        label,
        `  <rect x="${xLeft}" y="${y + 2}" width="${wUncached.toFixed(1)}" height="26" fill="${PALETTE.navy}" />`,
        `  <rect x="${(xLeft + wUncached).toFixed(1)}" y="${y + 2}" width="${wCached.toFixed(1)}" height="26" fill="${PALETTE.blue}" />`,
        `  <rect x="${(xLeft + wUncached + wCached).toFixed(1)}" y="${y + 2}" width="${wOutput.toFixed(1)}" height="26" fill="${PALETTE.teal}" />`,
        `  <text x="${(xLeft + wUncached + wCached + wOutput + 8).toFixed(1)}" y="${y + 19}" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="${PALETTE.ink}">${formatNumber(perCard)} tok/card</text>`,
      ].join("\n");
    })
    .join("\n");

  return renderChartFrame({
    height: 422,
    kicker: "Live inference · Structural denominator (16 exact cards / model)",
    kickerColor: PALETTE.blue,
    title: "Reported tokens per exact replayed card (low effort)",
    subtitle:
      "Human-accepted useful card denominator is unavailable. Cache-read tokens are included once; tokenizers differ by provider.",
    footer:
      "Source: docs/benchmark/2026/matched-2026-v1.json & counters.json · Missing ACP counts are shown as unavailable, never zero.",
    body: `${legend}\n${grid}\n${bars}`,
  });
}

export function renderGroupedVsIndividualTranslationChart(): string {
  const rows = captures.rows.filter(
    (row) => row.study === "translation-batch-2026-v1",
  );
  const comparison = repairComparison(rows);
  const items = [
    {
      label: "Round 1 (A1+A2 vs B12)",
      serial: comparison.pairs[0].single,
      grouped: comparison.pairs[0].group,
    },
    {
      label: "Round 2 (B12 vs A1+A2)",
      serial: comparison.pairs[1].single,
      grouped: comparison.pairs[1].group,
    },
    {
      label: `Median (−${comparison.reduction}%)`,
      serial: comparison.a,
      grouped: comparison.b,
      highlight: true,
    },
  ];

  const xLeft = 205;
  const xRight = 720;
  const yTop = 148;
  const rowGap = 62;
  const maxMs = 5500;
  const scale = (ms: number) => (ms / maxMs) * (xRight - xLeft);

  const legend = renderLegend(
    [
      { label: "Two serial individual calls (A1 + A2)", color: PALETTE.amber },
      { label: "One grouped 2-item batch (B12)", color: PALETTE.teal },
    ],
    28,
    118,
    300,
  );
  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 8,
    yTop + items.length * rowGap - 14,
    maxMs,
    [0, 1000, 2000, 3000, 4000, 5000],
    " ms",
  );

  const bars = items
    .map((item, idx) => {
      const y = yTop + idx * rowGap;
      const weight = item.highlight ? "700" : "600";
      return [
        `  <text x="${xLeft - 12}" y="${y + 23}" text-anchor="end" font-family="${FONT_SANS}" font-size="12" font-weight="${weight}" fill="${PALETTE.ink}">${escapeXml(item.label)}</text>`,
        `  <rect x="${xLeft}" y="${y}" width="${scale(item.serial).toFixed(1)}" height="18" rx="3" fill="${PALETTE.amber}" />`,
        `  <text x="${(xLeft + scale(item.serial) + 8).toFixed(1)}" y="${y + 13}" font-family="${FONT_MONO}" font-size="11" font-weight="${weight}" fill="${PALETTE.ink}">${formatNumber(item.serial, item.serial % 1 ? 1 : 0)} ms</text>`,
        `  <rect x="${xLeft}" y="${y + 22}" width="${scale(item.grouped).toFixed(1)}" height="18" rx="3" fill="${PALETTE.teal}" />`,
        `  <text x="${(xLeft + scale(item.grouped) + 8).toFixed(1)}" y="${y + 35}" font-family="${FONT_MONO}" font-size="11" font-weight="${weight}" fill="${PALETTE.teal}">${formatNumber(item.grouped, item.grouped % 1 ? 1 : 0)} ms</text>`,
      ].join("\n");
    })
    .join("\n");

  return renderChartFrame({
    height: 392,
    kicker: "Live counterbalanced crossover · Commit 2a9fa8e",
    kickerColor: PALETTE.teal,
    title: "Grouped vs individual translation repair (service latency)",
    subtitle:
      "Antigravity ACP 1.6.0 (Gemini Helium · low), translations@v2, 6 live calls, 0 retries. 4/4 IDs & sheath kept.",
    footer:
      "Source: docs/benchmark/2026/captures.json (translation-batch-2026-v1) · Measures subtask latency, not whole-deck speedup.",
    body: `${legend}\n${grid}\n${bars}`,
  });
}
