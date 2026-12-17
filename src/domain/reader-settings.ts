/**
 * Reader appearance model. Pure and framework-free so it can be unit tested and
 * migrated from older localStorage payloads.
 */
export const readerSettingsVersion = 2;

export type ReaderTheme =
  | "sistema"
  | "papel"
  | "claro"
  | "sepia"
  | "bruma"
  | "menta"
  | "noche"
  | "grafito"
  | "bosque"
  | "cacao"
  | "oled";
export type ReaderFontFamily =
  "serif" | "literaria" | "sans" | "legible" | "mono";
export type ReaderWidth = "auto" | "narrow" | "medium" | "wide";
export type ReaderAlign = "left" | "center" | "right" | "justify";
export type ReaderSpacing = "compact" | "normal" | "wide";
export type ReaderWeight = 400 | 500 | 600 | 700;

export type ReaderSettings = {
  version: typeof readerSettingsVersion;
  theme: ReaderTheme;
  fontFamily: ReaderFontFamily;
  /** Font size in px. */
  font: number;
  /** Line-height multiplier, used unless `lineHeightPx` is set. */
  spacing: number;
  /** Explicit line height in px chosen from the advanced slider. */
  lineHeightPx: number | null;
  width: ReaderWidth;
  align: ReaderAlign;
  /** Paragraph gap in em. */
  paragraphGap: number;
  /** Letter spacing in px. */
  letterSpacing: number;
  /** Extra side margin in px. */
  margin: number;
  weight: ReaderWeight;
  brightness: number;
  warmth: number;
  highlights: boolean;
  upcomingTranslations: boolean;
  wakeLock: boolean;
  progressBar: boolean;
  /** Auto scroll speed from 1 (slow) to 10 (fast). */
  autoScrollSpeed: number;
};

export const defaultReaderSettings: ReaderSettings = {
  version: readerSettingsVersion,
  theme: "sistema",
  fontFamily: "serif",
  font: 21,
  spacing: 1.75,
  lineHeightPx: null,
  width: "auto",
  align: "left",
  paragraphGap: 1.13,
  letterSpacing: 0,
  margin: 0,
  weight: 400,
  brightness: 100,
  warmth: 0,
  highlights: true,
  upcomingTranslations: true,
  wakeLock: false,
  progressBar: true,
  autoScrollSpeed: 3,
};

export const readerSpacings: Record<ReaderSpacing, number> = {
  compact: 1.5,
  normal: 1.75,
  wide: 2.1,
};

export const readerLimits = {
  font: { min: 14, max: 40 },
  lineHeightPx: { min: 16, max: 72 },
  paragraphGap: { min: 0, max: 2.5 },
  letterSpacing: { min: -0.5, max: 3 },
  margin: { min: 0, max: 120 },
  autoScrollSpeed: { min: 1, max: 10 },
} as const;

type ThemeKind = "system" | "light" | "dark";
export const readerThemes: {
  id: ReaderTheme;
  label: string;
  kind: ThemeKind;
  bg: string;
  fg: string;
}[] = [
  {
    id: "sistema",
    label: "Según el sistema",
    kind: "system",
    bg: "#f7f2e7",
    fg: "#1b1d21",
  },
  { id: "papel", label: "Papel", kind: "light", bg: "#f7f2e7", fg: "#243e31" },
  { id: "claro", label: "Claro", kind: "light", bg: "#ffffff", fg: "#1c1e21" },
  { id: "sepia", label: "Sepia", kind: "light", bg: "#efe4ce", fg: "#3b2f21" },
  { id: "bruma", label: "Bruma", kind: "light", bg: "#e8edf1", fg: "#26323d" },
  { id: "menta", label: "Menta", kind: "light", bg: "#e5eee6", fg: "#22362b" },
  { id: "noche", label: "Noche", kind: "dark", bg: "#1b1d21", fg: "#dcd9d0" },
  {
    id: "grafito",
    label: "Grafito",
    kind: "dark",
    bg: "#2a2c30",
    fg: "#e1ded6",
  },
  { id: "bosque", label: "Bosque", kind: "dark", bg: "#16221c", fg: "#d3dccf" },
  { id: "cacao", label: "Cacao", kind: "dark", bg: "#241b17", fg: "#e2d6c8" },
  { id: "oled", label: "Negro", kind: "dark", bg: "#000000", fg: "#cfccc4" },
];

export const readerThemeIds = readerThemes.map((theme) => theme.id);

/** Concrete palette used when the learner follows the system preference. */
export function resolveReaderTheme(
  theme: ReaderTheme,
  prefersDark: boolean,
): Exclude<ReaderTheme, "sistema"> {
  return theme === "sistema" ? (prefersDark ? "noche" : "papel") : theme;
}

export function readerThemeKind(
  theme: Exclude<ReaderTheme, "sistema">,
): "light" | "dark" {
  return readerThemes.find((item) => item.id === theme)?.kind === "dark"
    ? "dark"
    : "light";
}

export const readerWidths: Record<ReaderWidth, string> = {
  auto: "clamp(30rem, calc(var(--reader-font-size, 21) * 1px * 34), 56rem)",
  narrow: "34rem",
  medium: "43rem",
  wide: "54rem",
};

export function lineHeightCss(settings: ReaderSettings) {
  return settings.lineHeightPx === null
    ? String(settings.spacing)
    : `${settings.lineHeightPx}px`;
}

/** Resolved line height in px, for the advanced slider. */
export function lineHeightPixels(settings: ReaderSettings) {
  return settings.lineHeightPx ?? Math.round(settings.font * settings.spacing);
}

export function spacingPreset(settings: ReaderSettings): ReaderSpacing | null {
  if (settings.lineHeightPx !== null) return null;
  const found = (Object.entries(readerSpacings) as [ReaderSpacing, number][])
    .sort(
      (a, b) =>
        Math.abs(a[1] - settings.spacing) - Math.abs(b[1] - settings.spacing),
    )
    .at(0);
  return found && Math.abs(found[1] - settings.spacing) <= 0.15
    ? found[0]
    : null;
}

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
const pick = <T extends string | number>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T => (options.includes(value as T) ? (value as T) : fallback);
const flag = (value: unknown, fallback: boolean) =>
  typeof value === "boolean" ? value : fallback;

/**
 * Read a saved payload of any previous shape. Version 1 stored `theme` as one
 * of papel/claro/sepia/noche/oled, `width` as narrow/normal/wide and `align`
 * as left/justify. Unknown or invalid values fall back to defaults.
 */
export function migrateReaderSettings(raw: unknown): ReaderSettings {
  const d = defaultReaderSettings;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...d };
  const old = raw as Record<string, unknown>;
  const legacy =
    old.version !== readerSettingsVersion && Object.keys(old).length > 0;
  // v1 users chose a theme explicitly, so keep it instead of following the system.
  const width =
    old.width === "normal" ? "medium" : (old.width as ReaderWidth | undefined);
  const spacing = clamp(old.spacing, 1.1, 3, d.spacing);
  const font = clamp(
    old.font,
    readerLimits.font.min,
    readerLimits.font.max,
    d.font,
  );
  return {
    version: readerSettingsVersion,
    theme: pick(old.theme, readerThemeIds, legacy ? "papel" : d.theme),
    fontFamily: pick(
      old.fontFamily,
      ["serif", "literaria", "sans", "legible", "mono"] as const,
      d.fontFamily,
    ),
    font: Math.round(font),
    spacing,
    lineHeightPx:
      old.lineHeightPx === null || old.lineHeightPx === undefined
        ? null
        : Math.round(
            clamp(
              old.lineHeightPx,
              readerLimits.lineHeightPx.min,
              readerLimits.lineHeightPx.max,
              font * spacing,
            ),
          ),
    width: pick(width, ["auto", "narrow", "medium", "wide"] as const, d.width),
    align: pick(
      old.align,
      ["left", "center", "right", "justify"] as const,
      d.align,
    ),
    paragraphGap: clamp(
      old.paragraphGap,
      readerLimits.paragraphGap.min,
      readerLimits.paragraphGap.max,
      d.paragraphGap,
    ),
    letterSpacing: clamp(
      old.letterSpacing,
      readerLimits.letterSpacing.min,
      readerLimits.letterSpacing.max,
      d.letterSpacing,
    ),
    margin: Math.round(
      clamp(
        old.margin,
        readerLimits.margin.min,
        readerLimits.margin.max,
        d.margin,
      ),
    ),
    weight: pick(old.weight, [400, 500, 600, 700] as const, d.weight),
    brightness: clamp(old.brightness, 40, 100, d.brightness),
    warmth: clamp(old.warmth, 0, 40, d.warmth),
    highlights: flag(old.highlights, d.highlights),
    upcomingTranslations: flag(
      old.upcomingTranslations,
      d.upcomingTranslations,
    ),
    wakeLock: flag(old.wakeLock, d.wakeLock),
    progressBar: flag(old.progressBar, d.progressBar),
    autoScrollSpeed: Math.round(
      clamp(
        old.autoScrollSpeed,
        readerLimits.autoScrollSpeed.min,
        readerLimits.autoScrollSpeed.max,
        d.autoScrollSpeed,
      ),
    ),
  };
}

/** Pixels per second for the auto scroll slider (1–10). */
export const autoScrollPixelsPerSecond = (speed: number) =>
  Math.round(14 + speed * 12);

/** Parses stored reader settings; unreadable data falls back to defaults. */
export function parseReaderSettings(raw: string | null): ReaderSettings {
  try {
    return raw ? migrateReaderSettings(JSON.parse(raw)) : defaultReaderSettings;
  } catch {
    return defaultReaderSettings;
  }
}
