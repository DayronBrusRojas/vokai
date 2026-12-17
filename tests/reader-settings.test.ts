import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultReaderSettings,
  lineHeightCss,
  lineHeightPixels,
  migrateReaderSettings,
  readerThemeKind,
  resolveReaderTheme,
  spacingPreset,
} from "../src/domain/reader-settings.ts";

test("migrates version 1 settings and keeps the chosen theme", () => {
  const migrated = migrateReaderSettings({
    theme: "noche",
    fontFamily: "literaria",
    font: 24,
    spacing: 2,
    width: "normal",
    align: "justify",
    brightness: 80,
    warmth: 10,
    highlights: false,
  });
  assert.equal(migrated.version, 2);
  assert.equal(migrated.theme, "noche");
  assert.equal(migrated.width, "medium");
  assert.equal(migrated.align, "justify");
  assert.equal(migrated.font, 24);
  assert.equal(migrated.highlights, false);
  assert.equal(migrated.progressBar, true);
  assert.equal(migrated.wakeLock, false);
  assert.equal(migrated.lineHeightPx, null);
});

test("empty and invalid payloads fall back to defaults", () => {
  assert.deepEqual(migrateReaderSettings({}), defaultReaderSettings);
  assert.deepEqual(migrateReaderSettings(null), defaultReaderSettings);
  assert.deepEqual(migrateReaderSettings([1, 2]), defaultReaderSettings);
  const bad = migrateReaderSettings({
    version: 2,
    theme: "neon",
    font: 9999,
    weight: 300,
    width: "huge",
    margin: -5,
    letterSpacing: "wide",
  });
  assert.equal(bad.theme, "sistema");
  assert.equal(bad.font, 40);
  assert.equal(bad.weight, 400);
  assert.equal(bad.width, "auto");
  assert.equal(bad.margin, 0);
  assert.equal(bad.letterSpacing, 0);
});

test("current payloads round-trip unchanged", () => {
  const saved = {
    ...defaultReaderSettings,
    theme: "bosque" as const,
    lineHeightPx: 38,
    weight: 600 as const,
    autoScrollSpeed: 7,
    wakeLock: true,
  };
  assert.deepEqual(
    migrateReaderSettings(JSON.parse(JSON.stringify(saved))),
    saved,
  );
});

test("system theme follows the preferred color scheme", () => {
  assert.equal(resolveReaderTheme("sistema", false), "papel");
  assert.equal(resolveReaderTheme("sistema", true), "noche");
  assert.equal(resolveReaderTheme("sepia", true), "sepia");
  assert.equal(readerThemeKind("oled"), "dark");
  assert.equal(readerThemeKind("menta"), "light");
});

test("line height presets and explicit pixels stay consistent", () => {
  assert.equal(spacingPreset(defaultReaderSettings), "normal");
  assert.equal(lineHeightCss(defaultReaderSettings), "1.75");
  const custom = { ...defaultReaderSettings, lineHeightPx: 40 };
  assert.equal(spacingPreset(custom), null);
  assert.equal(lineHeightCss(custom), "40px");
  assert.equal(lineHeightPixels(defaultReaderSettings), 37);
});
