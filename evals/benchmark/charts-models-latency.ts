import literary from "../../docs/benchmark/2026/literary-2026-v1.json" with { type: "json" };
import reader from "../../docs/benchmark/2026/reader-2026-v1.json" with { type: "json" };
import { matchedRows } from "./matched-report.ts";
import { median } from "./report.ts";
import { aggregateHistoricalGroups } from "./report-data.ts";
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
} from "./svg-primitives.ts";

const MODEL_COLORS: Record<string, string> = {
  "gemini-4-hydrogen": PALETTE.navy,
  "gemini-helium": PALETTE.blue,
  "claude-sonnet-5-5": PALETTE.teal,
  sonnet: PALETTE.teal,
  "gpt-6.3-astra": PALETTE.amber,
};

const MATCHED_MODELS = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "claude-sonnet-5-5",
  "gpt-6.3-astra",
] as const;

export function renderLatencyByModelChart(): string {
  const lowCards = matchedRows().filter((row) => row.effort === "low");
  const readerMedians = Object.entries(
    Object.groupBy(reader.rows, (row) => row.requested),
  ).map(([requested, rows]) => ({
    name: requested === "sonnet" ? "claude-sonnet-5-5" : requested,
    ms: median(rows!.map((r) => r.ms)),
    valid: rows!.filter((r) => r.ok).length,
    total: rows!.length,
  }));
  const literaryValid = literary
    .filter((row) => row.ok)
    .map((row) => ({ name: row.reported ?? row.model, ms: row.ms }));

  const xLeft = 178;
  const xRight = 720;
  const yTop = 144;
  const rowGap = 78;
  const maxMs = 22000;
  const barH = 17;
  const scale = (ms: number) => (ms / maxMs) * (xRight - xLeft);

  const legend = renderLegend(
    [
      { label: "Cards (4-item, low, n=4)", color: PALETTE.navy },
      { label: "Reader (8-sent., n=2)", color: PALETTE.teal },
      { label: "Literary (100-sent. ctx, n=1)", color: PALETTE.amber },
    ],
    28,
    118,
    245,
  );
  const grid = renderHorizontalGrid(
    xLeft,
    xRight,
    yTop - 8,
    yTop + MATCHED_MODELS.length * rowGap - 14,
    maxMs,
    [0, 5000, 10000, 15000, 20000],
    " ms",
  );

  const bars = MATCHED_MODELS.map((model, index) => {
    const yBase = yTop + index * rowGap;
    const cardRow = lowCards.find((r) => r.name === model)!;
    const readerRow = readerMedians.find((r) => r.name === model)!;
    const litRow = literaryValid.find((r) => r.name === model)!;
    const readerNote =
      readerRow.valid < readerRow.total
        ? ` (${readerRow.valid}/${readerRow.total} valid)`
        : "";
    return [
      `  <text x="${xLeft - 12}" y="${yBase + 28}" text-anchor="end" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${PALETTE.ink}">${escapeXml(model)}</text>`,
      `  <rect x="${xLeft}" y="${yBase}" width="${scale(cardRow.ms).toFixed(1)}" height="${barH}" rx="3" fill="${PALETTE.navy}" />`,
      `  <text x="${(xLeft + scale(cardRow.ms) + 8).toFixed(1)}" y="${yBase + 13}" font-family="${FONT_MONO}" font-size="11" fill="${PALETTE.ink}">${formatNumber(cardRow.ms, cardRow.ms % 1 ? 1 : 0)} ms</text>`,
      `  <rect x="${xLeft}" y="${yBase + 21}" width="${scale(readerRow.ms).toFixed(1)}" height="${barH}" rx="3" fill="${PALETTE.teal}" />`,
      `  <text x="${(xLeft + scale(readerRow.ms) + 8).toFixed(1)}" y="${yBase + 34}" font-family="${FONT_MONO}" font-size="11" fill="${PALETTE.inkSecondary}">${formatNumber(readerRow.ms, readerRow.ms % 1 ? 1 : 0)} ms${escapeXml(readerNote)}</text>`,
      `  <rect x="${xLeft}" y="${yBase + 42}" width="${scale(litRow.ms).toFixed(1)}" height="${barH}" rx="3" fill="${PALETTE.amber}" />`,
      `  <text x="${(xLeft + scale(litRow.ms) + 8).toFixed(1)}" y="${yBase + 55}" font-family="${FONT_MONO}" font-size="11" fill="${PALETTE.inkSecondary}">${formatNumber(litRow.ms)} ms</text>`,
    ].join("\n");
  }).join("\n");

  return renderChartFrame({
    height: 510,
    kicker: "Live authenticated inference · 2026-12-20 UTC",
    title: "Median latency by model across three Vokai tasks",
    subtitle:
      "Lower is faster. Explicit selections via ACP 1.6.0, Claude Code 2.1.318, and Codex CLI 0.177.3 (GPT = CLI arg only).",
    footer:
      "Source: docs/benchmark/2026/{matched,reader,literary}-2026-v1.json · Single host · Opus literary call failed (invalid, excluded).",
    body: `${legend}\n${grid}\n${bars}`,
  });
}

export function renderQualityVsSpeedChart(): string {
  const rows = matchedRows();
  const xLeft = 96;
  const xRight = 768;
  const yTop = 148;
  const yBottom = 382;
  const toX = (ms: number) =>
    xLeft + ((ms - 6000) / (22000 - 6000)) * (xRight - xLeft);
  const toY = (pct: number) =>
    yBottom - ((pct - 40) / (105 - 40)) * (yBottom - yTop);

  const xTicks = [6000, 10000, 14000, 18000, 22000]
    .map((tick) => {
      const x = toX(tick);
      return [
        `  <line x1="${x.toFixed(1)}" y1="${yTop}" x2="${x.toFixed(1)}" y2="${yBottom}" stroke="${PALETTE.grid}" />`,
        `  <text x="${x.toFixed(1)}" y="${yBottom + 18}" text-anchor="middle" font-family="${FONT_MONO}" font-size="10.5" fill="${PALETTE.inkMuted}">${formatNumber(tick)} ms</text>`,
      ].join("\n");
    })
    .join("\n");

  const yTicks = [50, 65, 80, 95, 100]
    .map((tick) => {
      const y = toY(tick);
      return [
        `  <line x1="${xLeft}" y1="${y.toFixed(1)}" x2="${xRight}" y2="${y.toFixed(1)}" stroke="${PALETTE.grid}" />`,
        `  <text x="${xLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="${PALETTE.inkMuted}">${tick}%</text>`,
      ].join("\n");
    })
    .join("\n");

  const labelOffsets: Record<string, [number, number]> = {
    "gemini-4-hydrogen|low": [10, -10],
    "gemini-helium|low": [10, 16],
    "claude-sonnet-5-5|low": [10, -10],
    "gpt-6.3-astra|low": [-128, 18],
    "gemini-4-hydrogen|medium": [10, -10],
    "gemini-helium|medium": [10, 16],
    "gpt-6.3-astra|medium": [-134, -10],
    "claude-sonnet-5-5|medium": [12, 4],
  };

  const points = rows
    .map((row) => {
      const pct = (row.matches / row.slots) * 100;
      const x = toX(row.ms);
      const y = toY(pct);
      const color = MODEL_COLORS[row.name] ?? PALETTE.slate;
      const [dx, dy] = labelOffsets[`${row.name}|${row.effort}`] ?? [10, -8];
      const marker =
        row.effort === "low"
          ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" fill="${color}" stroke="${PALETTE.surface}" stroke-width="1.5" />`
          : `<rect x="${(x - 5.5).toFixed(1)}" y="${(y - 5.5).toFixed(1)}" width="11" height="11" fill="${color}" stroke="${PALETTE.surface}" stroke-width="1.5" />`;
      const tag = `${row.name.replace("gemini-", "g-").replace("claude-", "")} (${row.effort[0]})`;
      return `  ${marker}\n  <text x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" fill="${PALETTE.ink}">${escapeXml(tag)}</text>`;
    })
    .join("\n");

  const legend = renderLegend(
    [
      { label: "gemini-4-hydrogen", color: PALETTE.navy },
      { label: "gemini-helium", color: PALETTE.blue },
      { label: "claude-sonnet-5-5", color: PALETTE.teal },
      { label: "gpt-6.3-astra", color: PALETTE.amber },
    ],
    28,
    118,
    185,
  );
  const axes = [
    `  <text x="${(xLeft + xRight) / 2}" y="${yBottom + 38}" text-anchor="middle" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="${PALETTE.inkSecondary}">Median batch latency (ms) — faster is left</text>`,
    `  <text x="24" y="${(yTop + yBottom) / 2}" text-anchor="middle" transform="rotate(-90 24 ${(yTop + yBottom) / 2})" font-family="${FONT_SANS}" font-size="11.5" font-weight="600" fill="${PALETTE.inkSecondary}">Heuristic sense-cue hit rate (%)</text>`,
    `  <text x="${xRight}" y="${yTop - 10}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="${PALETTE.inkMuted}">Circle = low (n=4) · Square = medium (n=2)</text>`,
  ].join("\n");

  return renderChartFrame({
    height: 468,
    kicker: "Live inference · Quality screening vs speed frontier",
    title: "Heuristic cue-hit rate vs median request latency",
    subtitle:
      "Upper-left is faster with higher heuristic cue agreement. Sonnet medium dropped to 50% (4/8) due to one schema rejection.",
    footer:
      "Source: docs/benchmark/2026/matched-2026-v1.json · Heuristic screening cannot rank human pedagogical quality.",
    body: `${legend}\n${xTicks}\n${yTicks}\n${axes}\n${points}`,
  });
}

export function renderReasoningEffortChart(): string {
  const paired = matchedRows();
  const historical = aggregateHistoricalGroups();
  const xLeft = 175;
  const xMid = 395;
  const xRightLeft = 565;
  const xRight = 748;
  const maxMs = 24000;
  const leftScale = (ms: number) => (ms / maxMs) * (xMid - xLeft);
  const rightScale = (ms: number) => (ms / maxMs) * (xRight - xRightLeft);

  const leftPanel = MATCHED_MODELS.map((model, idx) => {
    const y = 166 + idx * 54;
    const low = paired.find((r) => r.name === model && r.effort === "low")!;
    const med = paired.find((r) => r.name === model && r.effort === "medium")!;
    const failMark = med.errors > 0 ? " (1 err)" : "";
    return [
      `  <text x="${xLeft - 10}" y="${y + 20}" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${PALETTE.ink}">${escapeXml(model)}</text>`,
      `  <rect x="${xLeft}" y="${y}" width="${leftScale(low.pairedMs).toFixed(1)}" height="14" rx="2" fill="${PALETTE.blue}" />`,
      `  <text x="${(xLeft + leftScale(low.pairedMs) + 6).toFixed(1)}" y="${y + 11}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.ink}">${formatNumber(low.pairedMs, 0)} ms</text>`,
      `  <rect x="${xLeft}" y="${y + 17}" width="${leftScale(med.pairedMs).toFixed(1)}" height="14" rx="2" fill="${PALETTE.amber}" />`,
      `  <text x="${(xLeft + leftScale(med.pairedMs) + 6).toFixed(1)}" y="${y + 28}" font-family="${FONT_MONO}" font-size="10" fill="${med.errors > 0 ? PALETTE.crimson : PALETTE.inkSecondary}">${formatNumber(med.pairedMs, 0)} ms${failMark}</text>`,
    ].join("\n");
  }).join("\n");

  const histOrder = [
    { provider: "Antigravity", mode: "fast", label: "AG · fast (low)" },
    { provider: "Antigravity", mode: "balanced", label: "AG · balanced" },
    { provider: "Antigravity", mode: "advanced", label: "AG · advanced" },
    { provider: "Codex", mode: "fast", label: "Codex · fast" },
    { provider: "Codex", mode: "balanced", label: "Codex · balanced" },
    { provider: "Codex", mode: "advanced", label: "Codex · advanced" },
  ];

  const rightPanel = histOrder
    .map((entry, idx) => {
      const y = 166 + idx * 36;
      const row = historical.find(
        (h) => h.provider === entry.provider && h.mode === entry.mode,
      )!;
      const color =
        entry.mode === "fast"
          ? PALETTE.blue
          : entry.mode === "balanced"
            ? PALETTE.teal
            : PALETTE.navy;
      return [
        `  <text x="${xRightLeft - 10}" y="${y + 14}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="${PALETTE.ink}">${escapeXml(entry.label)}</text>`,
        `  <rect x="${xRightLeft}" y="${y + 2}" width="${rightScale(row.latency).toFixed(1)}" height="15" rx="2" fill="${color}" />`,
        `  <text x="${(xRightLeft + rightScale(row.latency) + 5).toFixed(1)}" y="${y + 13}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.inkSecondary}">${formatNumber(row.latency, 0)} ms (${row.matches})</text>`,
      ].join("\n");
    })
    .join("\n");

  const headings = [
    renderPanelHeading(
      28,
      118,
      "A. Matched explicit models (paired batch 0)",
      "Blue = low · Amber = medium (2 calls each on identical 4 targets)",
    ),
    renderPanelHeading(
      455,
      118,
      "B. Historical defaults (8 dev cases, n=2)",
      "Sense cues in parentheses · Higher effort ≠ higher hits",
    ),
    `  <line x1="442" y1="106" x2="442" y2="392" stroke="${PALETTE.grid}" />`,
  ].join("\n");

  return renderChartFrame({
    height: 438,
    kicker: "Live inference · Two separate studies (do not pool)",
    title: "Effect of requested reasoning effort on latency and cue hits",
    subtitle:
      "Increasing effort raised latency across both studies without monotonic gains in heuristic sense-cue agreement.",
    footer:
      "Source: docs/benchmark/2026/matched-2026-v1.json (Panel A) & captures.json (Panel B) · Codex effort is CLI arg only.",
    body: `${headings}\n${leftPanel}\n${rightPanel}`,
  });
}
