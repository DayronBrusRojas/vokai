import test from "node:test";
import assert from "node:assert/strict";
import { legacySettings } from "../src/modules/preferences/policy.ts";

test("legacy browser settings retain separate voices, valid zero-like values and the original keys", () => {
  const saved = new Map([
    [
      "vokai-audio",
      JSON.stringify({ voice: "bf_emma", auto: false, rate: 1.2 }),
    ],
    [
      "vokai-audiobook-settings",
      JSON.stringify({
        voiceEn: "af_heart",
        voiceEs: "em_alex",
        speed: "2",
        lang: "en",
      }),
    ],
    ["vokai-context-engine", "local"],
    [
      "vokai-study-prefs:deck",
      JSON.stringify({ autoFront: false, playbackRate: 0.8 }),
    ],
    [
      "vokai-deck-options:deck",
      JSON.stringify({ newLimit: 0, voice: "af_heart", engine: "agent" }),
    ],
  ]);
  const before = Array.from(saved);
  const read = (k: string) => saved.get(k) ?? null;
  assert.deepEqual(legacySettings(read), {
    voice: "af_heart",
    values: {
      voice: "bf_emma",
      autoAudio: false,
      playbackRate: 1.2,
      voiceEs: "em_alex",
      lang: "en",
      engine: "local",
    },
  });
  assert.deepEqual(legacySettings(read, "deck").values, {
    newLimit: 0,
    autoFront: false,
    playbackRate: 0.8,
  });
  assert.deepEqual(Array.from(saved), before);
  assert.deepEqual(legacySettings(() => "{bad json").values, {});
});
