"use client";

import type { CSSProperties } from "react";
import {
  lineHeightCss,
  readerWidths,
  type ReaderSettings,
} from "../../../../src/domain/reader-settings";
import { READER_FONTS } from "../reader-controls";

/** CSS variables that apply the learner's typography to the reader. */
export function readerStyle(settings: ReaderSettings): CSSProperties {
  const font =
    READER_FONTS.find((item) => item.id === settings.fontFamily)?.css ??
    READER_FONTS[0].css;
  return {
    "--reader-page-width": readerWidths[settings.width],
    "--reader-font-family": font,
    "--reader-font-size": settings.font,
    "--reader-line-height": lineHeightCss(settings),
    "--reader-paragraph-gap": `${settings.paragraphGap}em`,
    "--reader-letter-spacing": `${settings.letterSpacing}px`,
    "--reader-margin": `${settings.margin}px`,
    "--reader-weight": settings.weight,
    "--reader-align": settings.align,
  } as CSSProperties;
}

/** Brightness dimming and warm light layered over the page. */
export function ReaderVeil({ settings }: { settings: ReaderSettings }) {
  const dim = Math.max(0, Math.min(0.62, (100 - settings.brightness) / 100));
  const warmth = Math.max(0, Math.min(0.32, settings.warmth / 120));
  if (!dim && !warmth) return null;
  return (
    <div className="reader-light-veil" aria-hidden="true">
      {dim > 0 && <div className="reader-dim-layer" style={{ opacity: dim }} />}
      {warmth > 0 && (
        <div className="reader-warmth-layer" style={{ opacity: warmth }} />
      )}
    </div>
  );
}

export function ReaderProgressBar({
  value,
  chapters,
}: {
  value: number;
  chapters: number;
}) {
  return (
    <div
      className="reader-topbar"
      role="progressbar"
      aria-label={
        chapters > 1 ? "Progreso del capítulo" : "Progreso de lectura"
      }
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <span style={{ transform: `scaleX(${value})` }} />
    </div>
  );
}
