import captures from "../../docs/benchmark/2026/captures.json" with { type: "json" };
import decks from "../../docs/benchmark/2026/decks.json" with { type: "json" };
import release from "../../docs/benchmark/2026/release-pr4.json" with { type: "json" };
import { median } from "./report.ts";
import {
  requireNumber,
  summarizePostHocRepeatedChecks,
} from "./report-data.ts";
import {
  escapeXml,
  FONT_MONO,
  FONT_SANS,
  formatNumber,
  PALETTE,
  renderChartFrame,
  renderHorizontalGrid,
  renderLegend,
  renderPanelHeading,
  renderVerticalGrid,
} from "./svg-primitives.ts";

const DECK_SIZES = [10, 25, 50, 100] as const;

export function renderDeckScalingChart(): string {
  const scenarios = [
    { key: "valid", label: "Valid (0 faults)", color: PALETTE.navy },
    { key: "failed", label: "First batch failed", color: PALETTE.blue },
    { key: "missing", label: "Omission + repair", color: PALETTE.amber },
    { key: "exhausted", label: "Exhausted repairs", color: PALETTE.crimson },
  ] as const;

  const metricMedian = (
    size: number,
    mode: string,
    field: "modelCalls" | "linguisticCompletedMs",
  ) => {
    const entry = decks.cases.find((c) => c.size === size && c.mode === mode)!;
    return median(entry.runs.map((run) => run[field]));
  };

  const renderGroupedPanel = (
    left: number,
    right: number,
    maxVal: number,
    field: "modelCalls" | "linguisticCompletedMs",
  ) => {
    const yTop = 166;
    const yBottom = 362;
    const groupW = (right - left) / DECK_SIZES.length;
    return DECK_SIZES.map((size, sIdx) => {
      const xStart = left + sIdx * groupW + 10;
      const barW = 13;
      const bars = scenarios
        .map((sc, idx) => {
          const val = metricMedian(size, sc.key, field);
          const h = (val / maxVal) * (yBottom - yTop);
          const x = xStart + idx * (barW + 2);
          return `  <rect x="${x.toFixed(1)}" y="${(yBottom - h).toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="2" fill="${sc.color}" />`;
        })
        .join("\n");
      return `${bars}\n  <text x="${(xStart + 28).toFixed(1)}" y="${yBottom + 18}" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${PALETTE.ink}">${size} cards</text>`;
    }).join("\n");
  };

  const legend = renderLegend(
    scenarios.map((s) => ({ label: s.label, color: s.color })),
    28,
    118,
    190,
  );
  const headings = [
    renderPanelHeading(28, 146, "A. Total model calls (median)"),
    renderPanelHeading(436, 146, "B. Linguistic completion (ms, median)"),
  ].join("\n");
  const pAGrid = renderVerticalGrid(76, 396, 166, 362, 60, [0, 15, 30, 45, 60]);
  const pBGrid = renderVerticalGrid(
    472,
    788,
    166,
    362,
    4500,
    [0, 1500, 3000, 4500],
  );

  return renderChartFrame({
    height: 432,
    kicker: "Controlled offline replay · Scripted provider (not live)",
    kickerColor: PALETTE.slate,
    title: "Deck generation scaling across sizes 10, 25, 50, and 100",
    subtitle:
      "48 runs (3/cell, 1 ms scripted delay, no audio/image search). Omissions triple calls at 100 cards (13 → 39).",
    footer:
      "Source: docs/benchmark/2026/decks.json · Repro: npm run benchmark:decks · Exhausted leaves 8/21/43/87 cards by design.",
    body: `${legend}\n${headings}\n${pAGrid}\n${renderGroupedPanel(76, 396, 60, "modelCalls")}\n${pBGrid}\n${renderGroupedPanel(472, 788, 4500, "linguisticCompletedMs")}`,
  });
}

export function renderRepairBurdenChart(): string {
  const rows = DECK_SIZES.map((size) => {
    const missing = decks.cases.find(
      (c) => c.size === size && c.mode === "missing",
    )!;
    const failed = decks.cases.find(
      (c) => c.size === size && c.mode === "failed",
    )!;
    return {
      size,
      missingRate: median(missing.runs.map((r) => r.repairsPerCandidate)),
      missingRepairs: median(missing.runs.map((r) => r.repairs)),
      failedRate: median(failed.runs.map((r) => r.repairsPerCandidate)),
      failedRepairs: median(failed.runs.map((r) => r.repairs)),
    };
  });

  const xLeft = 118;
  const xRight = 438;
  const yTop = 160;
  const rowGap = 48;
  const scale = (v: number) => (v / 0.7) * (xRight - xLeft);

  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 8,
    yTop + rows.length * rowGap - 14,
    0.7,
    [0, 0.2, 0.4, 0.6],
  );
  const leftBars = rows
    .map((item, idx) => {
      const y = yTop + idx * rowGap;
      return [
        `  <text x="${xLeft - 10}" y="${y + 20}" text-anchor="end" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="${PALETTE.ink}">${item.size} cards</text>`,
        `  <rect x="${xLeft}" y="${y}" width="${scale(item.missingRate).toFixed(1)}" height="14" rx="2" fill="${PALETTE.amber}" />`,
        `  <text x="${(xLeft + scale(item.missingRate) + 6).toFixed(1)}" y="${y + 11}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.ink}">${item.missingRate.toFixed(2)} (${item.missingRepairs} rep.)</text>`,
        `  <rect x="${xLeft}" y="${y + 17}" width="${scale(item.failedRate).toFixed(1)}" height="14" rx="2" fill="${PALETTE.blue}" />`,
        `  <text x="${(xLeft + scale(item.failedRate) + 6).toFixed(1)}" y="${y + 28}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.inkSecondary}">${item.failedRate.toFixed(2)} (${item.failedRepairs} rep.)</text>`,
      ].join("\n");
    })
    .join("\n");

  const ten = release.ten;
  const liveCardX = 486;
  const liveCard = [
    `  <rect x="${liveCardX}" y="148" width="360" height="202" rx="8" fill="${PALETTE.surfaceSubtle}" stroke="${PALETTE.border}" />`,
    `  <text x="${liveCardX + 16}" y="172" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="${PALETTE.crimson}">LIVE RELEASE PROBE (SEPARATE)</text>`,
    `  <text x="${liveCardX + 16}" y="194" font-family="${FONT_SANS}" font-size="13" font-weight="700" fill="${PALETTE.ink}">PR #4 Seeded 10-Card Worker (Codex)</text>`,
    `  <text x="${liveCardX + 16}" y="220" font-family="${FONT_MONO}" font-size="11.5" fill="${PALETTE.inkSecondary}">Repairs / candidate:  ${(ten.repairs / ten.size).toFixed(2)} (${ten.repairs} / ${ten.size})</text>`,
    `  <text x="${liveCardX + 16}" y="242" font-family="${FONT_MONO}" font-size="11.5" fill="${PALETTE.inkSecondary}">Total calls:          ${ten.calls.length} (1 invalid batch)</text>`,
    `  <text x="${liveCardX + 16}" y="264" font-family="${FONT_MONO}" font-size="11.5" fill="${PALETTE.inkSecondary}">Published exact:      ${ten.published}/${ten.size} (0 duplicates)</text>`,
    `  <text x="${liveCardX + 16}" y="286" font-family="${FONT_MONO}" font-size="11.5" fill="${PALETTE.inkSecondary}">First card / total:   ${formatNumber(ten.firstMs)} / ${formatNumber(ten.elapsedMs)} ms</text>`,
    `  <text x="${liveCardX + 16}" y="314" font-family="${FONT_SANS}" font-size="11" fill="${PALETTE.inkMuted}">25-card live probe stopped at 16-call sub-study cap</text>`,
    `  <text x="${liveCardX + 16}" y="330" font-family="${FONT_SANS}" font-size="11" fill="${PALETTE.inkMuted}">before completion (no live scaling curve claimed).</text>`,
  ].join("\n");

  const headings = renderPanelHeading(
    28,
    126,
    "Controlled offline repair rate (repairs / candidate)",
    "Amber = batch omission · Blue = first-batch schema failure",
  );

  return renderChartFrame({
    height: 410,
    kicker: "Controlled offline vs live worker probe (strictly separated)",
    kickerColor: PALETTE.amber,
    title: "Repair burden across deck sizes and live PR #4 deployment",
    subtitle:
      "Bounded group repair recovers omitted or failed batches while preserving candidate IDs and exact source offsets.",
    footer:
      "Source: docs/benchmark/2026/decks.json (left) & release-pr4.json at 50a070c (right) · Do not pool simulated and live rates.",
    body: `${headings}\n${grid}\n${leftBars}\n${liveCard}`,
  });
}

export function renderRepeatedOccurrenceChart(): string {
  const legacy = captures.rows.find((r) => r.study === "h03-legacy-v1")!;
  const selector = captures.rows.find((r) => r.study === "h03-occurrence-v1")!;
  const postHoc = summarizePostHocRepeatedChecks();

  const legacyMatches = requireNumber(legacy.matches, "legacy.matches");
  const legacyReq = requireNumber(legacy.requested, "legacy.requested");
  const legacyIpa = requireNumber(legacy.ipaMatches, "legacy.ipaMatches");
  const legacyIpaExp = requireNumber(legacy.ipaExpected, "legacy.ipaExpected");
  const selMatches = requireNumber(selector.matches, "selector.matches");
  const selReq = requireNumber(selector.requested, "selector.requested");
  const selIpa = requireNumber(selector.ipaMatches, "selector.ipaMatches");
  const selIpaExp = requireNumber(selector.ipaExpected, "selector.ipaExpected");

  const items = [
    {
      group: `H03 Legacy (no offset, n=${legacyReq})`,
      label: "Heuristic sense cues",
      pct: (legacyMatches / legacyReq) * 100,
      ratio: `${legacyMatches}/${legacyReq}`,
      color: PALETTE.amber,
    },
    {
      group: `H03 Legacy (no offset, n=${legacyIpaExp})`,
      label: "Model IPA choice",
      pct: (legacyIpa / legacyIpaExp) * 100,
      ratio: `${legacyIpa}/${legacyIpaExp}`,
      color: PALETTE.crimson,
    },
    {
      group: `H03 With selector (D66, n=${selReq})`,
      label: "Heuristic sense cues",
      pct: (selMatches / selReq) * 100,
      ratio: `${selMatches}/${selReq}`,
      color: PALETTE.teal,
    },
    {
      group: `H03 With selector (D66, n=${selIpaExp})`,
      label: "Model IPA choice",
      pct: (selIpa / selIpaExp) * 100,
      ratio: `${selIpa}/${selIpaExp}`,
      color: PALETTE.blue,
    },
    {
      group: `Matched 2026 (4 models, n=${postHoc.totalScored})`,
      label: "No alternate-sense cue",
      pct: (postHoc.noAlternateCue / postHoc.totalScored) * 100,
      ratio: `${postHoc.noAlternateCue}/${postHoc.totalScored}`,
      color: PALETTE.navy,
    },
    {
      group: `Matched 2026 (4 models, n=${postHoc.totalScored})`,
      label: "Compatible IPA & visual check",
      pct:
        (Math.min(postHoc.compatibleIpa, postHoc.visualAligned) /
          postHoc.totalScored) *
        100,
      ratio: `${postHoc.compatibleIpa}/${postHoc.totalScored} IPA · ${postHoc.visualAligned}/${postHoc.totalScored} vis`,
      color: PALETTE.teal,
    },
  ];

  const xLeft = 285;
  const xRight = 685;
  const yTop = 128;
  const rowGap = 40;
  const scale = (pct: number) => (pct / 100) * (xRight - xLeft);

  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 6,
    yTop + items.length * rowGap - 10,
    100,
    [0, 25, 50, 75, 100],
    "%",
  );
  const bars = items
    .map((item, idx) => {
      const y = yTop + idx * rowGap;
      const w = Math.max(scale(item.pct), item.pct === 0 ? 4 : 0);
      return [
        `  <text x="${xLeft - 12}" y="${y + 11}" text-anchor="end" font-family="${FONT_SANS}" font-size="11" font-weight="600" fill="${PALETTE.ink}">${escapeXml(item.group)}</text>`,
        `  <text x="${xLeft - 12}" y="${y + 24}" text-anchor="end" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.inkMuted}">${escapeXml(item.label)}</text>`,
        `  <rect x="${xLeft}" y="${y + 4}" width="${w.toFixed(1)}" height="20" rx="3" fill="${item.color}" />`,
        `  <text x="${(xLeft + w + 8).toFixed(1)}" y="${y + 18}" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${PALETTE.ink}">${escapeXml(item.ratio)}</text>`,
      ].join("\n");
    })
    .join("\n");

  return renderChartFrame({
    height: 422,
    kicker: "Live inference · H03 ablation & D66 follow-up",
    kickerColor: PALETTE.navy,
    title: "Repeated-word disambiguation before and after occurrence selector",
    subtitle:
      "Passing verified UTF-16 offset + 1-based ordinal fixed alternate-sense errors on repeated heteronyms (wind, lead, record).",
    footer:
      "Source: docs/benchmark/2026/captures.json (0e985f8) & matched-2026-v1.json · 3 recurring dev words; not unseen-text accuracy.",
    body: `${grid}\n${bars}`,
  });
}
