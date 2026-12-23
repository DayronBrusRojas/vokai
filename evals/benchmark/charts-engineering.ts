import maintainability from "../../docs/benchmark/2026/maintainability.json" with { type: "json" };
import optimizations from "../../docs/benchmark/2026/optimizations.json" with { type: "json" };
import {
  escapeXml,
  FONT_MONO,
  FONT_SANS,
  formatNumber,
  PALETTE,
  renderChartFrame,
  renderHorizontalGrid,
  renderLegend,
} from "./svg-primitives.ts";

export function renderOptimizationsBeforeAfterChart(): string {
  const live = optimizations.liveTranslationRepair;
  const offline = optimizations.offlineBoundedRepair;
  const kokoro = optimizations.kokoroOnnxThreading;

  const pctDelta = (before: number, after: number) =>
    `−${(((before - after) / before) * 100).toFixed(1)}%`;

  const rows = [
    {
      tag: "LIVE SUBTASK",
      label: "Grouped 2-item repair (ms)",
      before: live.serialMedianMs,
      after: live.groupedMedianMs,
      unit: " ms",
      delta: pctDelta(live.serialMedianMs, live.groupedMedianMs),
      tagColor: PALETTE.teal,
    },
    {
      tag: "CONTROLLED",
      label: "Bounded repair calls (4 missing)",
      before: offline.callsBefore,
      after: offline.callsAfter,
      unit: " calls",
      delta: pctDelta(offline.callsBefore, offline.callsAfter),
      tagColor: PALETTE.slate,
    },
    {
      tag: "CONTROLLED",
      label: "First-card latency (25 ms delay)",
      before: offline.firstCardMsBefore,
      after: offline.firstCardMsAfter,
      unit: " ms",
      delta: pctDelta(offline.firstCardMsBefore, offline.firstCardMsAfter),
      tagColor: PALETTE.slate,
    },
    ...kokoro.metrics.map((metric) => ({
      tag: "LOCAL CPU",
      label: `Kokoro ONNX · ${metric.label.replace(" (s)", "")}`,
      before: metric.before,
      after: metric.after,
      unit: " s",
      delta: pctDelta(metric.before, metric.after),
      tagColor: PALETTE.blue,
    })),
  ];

  const xLeft = 290;
  const xRight = 640;
  const yTop = 140;
  const rowGap = 44;

  const legend = renderLegend(
    [
      {
        label: "Before optimization (normalized to 100%)",
        color: PALETTE.amber,
      },
      { label: "After optimization (% of baseline)", color: PALETTE.navy },
    ],
    28,
    116,
    315,
  );

  const bodyRows = rows
    .map((row, idx) => {
      const y = yTop + idx * rowGap;
      const barWidth = xRight - xLeft;
      const afterW = (row.after / row.before) * barWidth;
      const beforeStr = formatNumber(row.before, row.before % 1 ? 2 : 0);
      const afterStr = formatNumber(row.after, row.after % 1 ? 2 : 0);
      return [
        `  <text x="28" y="${y + 13}" font-family="${FONT_MONO}" font-size="9.5" font-weight="700" fill="${row.tagColor}">${escapeXml(row.tag)}</text>`,
        `  <text x="116" y="${y + 13}" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="${PALETTE.ink}">${escapeXml(row.label)}</text>`,
        `  <text x="116" y="${y + 27}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.inkMuted}">${beforeStr} → ${afterStr}${row.unit}</text>`,
        `  <rect x="${xLeft}" y="${y + 2}" width="${barWidth}" height="11" rx="2" fill="${PALETTE.amber}" />`,
        `  <rect x="${xLeft}" y="${y + 16}" width="${afterW.toFixed(1)}" height="11" rx="2" fill="${PALETTE.navy}" />`,
        `  <text x="${xRight + 14}" y="${y + 21}" font-family="${FONT_MONO}" font-size="12" font-weight="700" fill="${PALETTE.teal}">${escapeXml(row.delta)}</text>`,
      ].join("\n");
    })
    .join("\n");

  return renderChartFrame({
    height: 492,
    kicker: "Verified engineering optimizations · Distinct regimes",
    kickerColor: PALETTE.navy,
    title: "Before vs after optimizations (normalized to each baseline)",
    subtitle:
      "Relative reduction within each isolated study; live, controlled offline, and local CPU regimes are tagged separately.",
    footer:
      "Source: docs/benchmark/2026/optimizations.json · See repair.md, generation-performance.md & docs/PERFORMANCE.md.",
    body: `${legend}\n${bodyRows}`,
  });
}

export function renderMaintainabilityEvolutionChart(): string {
  const lines = maintainability.lineMetrics;
  const coupling = maintainability.couplingMetrics;
  const xLeft = 195;
  const xRight = 660;
  const yTop = 148;
  const rowGap = 44;
  const scale = (n: number) => (n / 1400) * (xRight - xLeft);

  const legend = renderLegend(
    [
      { label: "Before D69 (baseline 50a070c)", color: PALETTE.amber },
      { label: "After D69 (PR #6 merged 21528f4)", color: PALETTE.navy },
    ],
    28,
    118,
    285,
  );
  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 8,
    yTop + lines.length * rowGap - 14,
    1400,
    [0, 350, 700, 1050, 1400],
  );

  const bars = lines
    .map((item, idx) => {
      const y = yTop + idx * rowGap;
      const delta = `−${(((item.before - item.after) / item.before) * 100).toFixed(1)}%`;
      return [
        `  <text x="${xLeft - 12}" y="${y + 19}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="${PALETTE.ink}">${escapeXml(item.label)}</text>`,
        `  <rect x="${xLeft}" y="${y}" width="${scale(item.before).toFixed(1)}" height="12" rx="2" fill="${PALETTE.amber}" />`,
        `  <rect x="${xLeft}" y="${y + 14}" width="${scale(item.after).toFixed(1)}" height="12" rx="2" fill="${PALETTE.navy}" />`,
        `  <text x="${xRight + 12}" y="${y + 18}" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${PALETTE.ink}">${formatNumber(item.before)} → ${formatNumber(item.after)} (${delta})</text>`,
      ].join("\n");
    })
    .join("\n");

  const summaryY = yTop + lines.length * rowGap + 24;
  const cards = coupling
    .map((item, idx) => {
      const x = 28 + idx * 258;
      return [
        `  <rect x="${x}" y="${summaryY}" width="244" height="50" rx="6" fill="${PALETTE.surfaceSubtle}" stroke="${PALETTE.border}" />`,
        `  <text x="${x + 12}" y="${summaryY + 20}" font-family="${FONT_SANS}" font-size="11" font-weight="600" fill="${PALETTE.inkSecondary}">${escapeXml(item.label)}</text>`,
        `  <text x="${x + 12}" y="${summaryY + 39}" font-family="${FONT_MONO}" font-size="14" font-weight="700" fill="${PALETTE.teal}">${item.before} → ${item.after} (−100%)</text>`,
      ].join("\n");
    })
    .join("\n");

  const debtCardX = 28 + 2 * 258;
  const debtCard = [
    `  <rect x="${debtCardX}" y="${summaryY}" width="248" height="50" rx="6" fill="${PALETTE.surfaceSubtle}" stroke="${PALETTE.border}" />`,
    `  <text x="${debtCardX + 12}" y="${summaryY + 20}" font-family="${FONT_SANS}" font-size="11" font-weight="600" fill="${PALETTE.inkSecondary}">Documented client UI debt</text>`,
    `  <text x="${debtCardX + 12}" y="${summaryY + 39}" font-family="${FONT_MONO}" font-size="12.5" font-weight="600" fill="${PALETTE.inkMuted}">${maintainability.remainingClientCircularChains} reader lookup UI cycles</text>`,
  ].join("\n");

  return renderChartFrame({
    height: 536,
    kicker: "Static codebase audit · PR #6 (D69)",
    kickerColor: PALETTE.navy,
    title: "Maintainability evolution: lines, function size, and coupling",
    subtitle:
      "Cohesive domain modularization across generation, PostgreSQL storage, visuals, phonetics, and HTTP route boundaries.",
    footer:
      "Source: docs/benchmark/2026/maintainability.json & docs/engineering/maintainability-refactoring.md · All public facades preserved.",
    body: `${legend}\n${grid}\n${bars}\n${cards}\n${debtCard}`,
  });
}
