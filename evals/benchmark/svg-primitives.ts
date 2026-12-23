/**
 * Pure, deterministic SVG primitives for Vokai benchmark charts.
 * Uses solid high-contrast colors on a crisp white editorial surface (zero gradients)
 * so charts render legibly in both GitHub light and dark themes on desktop and mobile.
 */

export const PALETTE = {
  surface: "#FFFFFF",
  surfaceSubtle: "#F8FAFC",
  border: "#CBD5E1",
  grid: "#E2E8F0",
  ink: "#0F172A",
  inkSecondary: "#334155",
  inkMuted: "#64748B",
  navy: "#1E3A8A",
  blue: "#2563EB",
  teal: "#0D9488",
  amber: "#D97706",
  crimson: "#B91C1C",
  slate: "#475569",
  unavailableFill: "#F1F5F9",
  unavailableStroke: "#94A3B8",
} as const;

export const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
export const FONT_MONO =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export interface ChartFrameOptions {
  width?: number;
  height: number;
  kicker: string;
  kickerColor?: string;
  title: string;
  subtitle: string;
  footer: string;
  body: string;
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function formatNumber(value: number, decimals = 0): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function renderChartFrame(options: ChartFrameOptions): string {
  const width = options.width ?? 880;
  const height = options.height;
  const accent = options.kickerColor ?? PALETTE.navy;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(options.title)}">`,
    `  <title>${escapeXml(options.title)}</title>`,
    `  <desc>${escapeXml(options.subtitle)}</desc>`,
    `  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${PALETTE.surface}" stroke="${PALETTE.border}" />`,
    `  <rect x="28" y="22" width="4" height="14" rx="1" fill="${accent}" />`,
    `  <text x="40" y="33" font-family="${FONT_MONO}" font-size="11" font-weight="600" letter-spacing="0.08em" fill="${accent}">${escapeXml(options.kicker.toUpperCase())}</text>`,
    `  <text x="28" y="59" font-family="${FONT_SANS}" font-size="19" font-weight="700" fill="${PALETTE.ink}">${escapeXml(options.title)}</text>`,
    `  <text x="28" y="79" font-family="${FONT_SANS}" font-size="11.5" fill="${PALETTE.inkMuted}">${escapeXml(options.subtitle)}</text>`,
    `  <line x1="28" y1="92" x2="${width - 28}" y2="92" stroke="${PALETTE.grid}" stroke-width="1" />`,
    options.body,
    `  <line x1="28" y1="${height - 34}" x2="${width - 28}" y2="${height - 34}" stroke="${PALETTE.grid}" stroke-width="1" />`,
    `  <text x="28" y="${height - 14}" font-family="${FONT_MONO}" font-size="10" fill="${PALETTE.inkMuted}">${escapeXml(options.footer)}</text>`,
    `</svg>`,
  ].join("\n");
}

export interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
}

export function renderLegend(
  items: LegendItem[],
  startX: number,
  y: number,
  spacing = 170,
): string {
  return items
    .map((item, idx) => {
      const x = startX + idx * spacing;
      const swatch = item.dashed
        ? `<rect x="${x}" y="${y - 9}" width="12" height="10" rx="2" fill="${PALETTE.unavailableFill}" stroke="${item.color}" stroke-dasharray="3 2" />`
        : `<rect x="${x}" y="${y - 9}" width="12" height="10" rx="2" fill="${item.color}" />`;
      return `  ${swatch}\n  <text x="${x + 18}" y="${y}" font-family="${FONT_SANS}" font-size="11.5" font-weight="500" fill="${PALETTE.inkSecondary}">${escapeXml(item.label)}</text>`;
    })
    .join("\n");
}

export function renderHorizontalGrid(
  xLeft: number,
  xRight: number,
  yTop: number,
  yBottom: number,
  maxValue: number,
  ticks: number[],
  unit = "",
): string {
  const width = xRight - xLeft;
  return ticks
    .map((tick) => {
      const ratio = maxValue === 0 ? 0 : tick / maxValue;
      const x = xLeft + ratio * width;
      return [
        `  <line x1="${x.toFixed(1)}" y1="${yTop}" x2="${x.toFixed(1)}" y2="${yBottom}" stroke="${PALETTE.grid}" stroke-width="1" />`,
        `  <text x="${x.toFixed(1)}" y="${yBottom + 16}" text-anchor="middle" font-family="${FONT_MONO}" font-size="10.5" fill="${PALETTE.inkMuted}">${escapeXml(formatNumber(tick) + unit)}</text>`,
      ].join("\n");
    })
    .join("\n");
}

export function renderVerticalGrid(
  xLeft: number,
  xRight: number,
  yTop: number,
  yBottom: number,
  maxValue: number,
  ticks: number[],
  formatTick: (value: number) => string = (v) => formatNumber(v),
): string {
  const height = yBottom - yTop;
  return ticks
    .map((tick) => {
      const ratio = maxValue === 0 ? 0 : tick / maxValue;
      const y = yBottom - ratio * height;
      return [
        `  <line x1="${xLeft}" y1="${y.toFixed(1)}" x2="${xRight}" y2="${y.toFixed(1)}" stroke="${PALETTE.grid}" stroke-width="1" />`,
        `  <text x="${xLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" fill="${PALETTE.inkMuted}">${escapeXml(formatTick(tick))}</text>`,
      ].join("\n");
    })
    .join("\n");
}

export function renderPanelHeading(
  x: number,
  y: number,
  label: string,
  sublabel?: string,
): string {
  const main = `  <text x="${x}" y="${y}" font-family="${FONT_SANS}" font-size="13" font-weight="700" fill="${PALETTE.ink}">${escapeXml(label)}</text>`;
  if (!sublabel) return main;
  return `${main}\n  <text x="${x}" y="${y + 15}" font-family="${FONT_SANS}" font-size="11" fill="${PALETTE.inkMuted}">${escapeXml(sublabel)}</text>`;
}

export function renderUnavailableBar(
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
): string {
  return [
    `  <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="4" fill="${PALETTE.unavailableFill}" stroke="${PALETTE.unavailableStroke}" stroke-dasharray="4 3" />`,
    `  <text x="${x + 10}" y="${y + height / 2 + 4}" font-family="${FONT_MONO}" font-size="11" fill="${PALETTE.inkMuted}">${escapeXml(label)}</text>`,
  ].join("\n");
}
