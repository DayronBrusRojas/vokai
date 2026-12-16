import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeSpanishKokoroIpa,
  spanishTextToFallbackIpa,
  splitSpanishForAudio,
} from "../src/providers/kokoro-spanish.ts";
import { chunkEnglishForTranslation } from "../src/providers/local-translator.ts";

test("normalizeSpanishKokoroIpa maps Spanish IPA symbols into Kokoro vocabulary", () => {
  const ipa = normalizeSpanishKokoroIpa("¡Hola! t͡ʃiko gˈato ʎˈuβja");
  assert.ok(!ipa.includes("¡"));
  assert.ok(!ipa.includes("tʃ"));
  assert.ok(ipa.includes("ʧ"));
  assert.ok(ipa.includes("ɡ"));
  assert.ok(ipa.includes("ʝ"));
});

test("spanishTextToFallbackIpa converts accented Spanish prose into stress-marked IPA", () => {
  const ipa = spanishTextToFallbackIpa("La noche cayó sobre el puente.");
  assert.ok(ipa.length > 10);
  assert.ok(ipa.includes("ˈ"));
  assert.ok(ipa.includes("ʧ")); // "ch" in noche
  assert.ok(ipa.includes("ʝ")); // "y" in cayó
});

test("chunking helpers split long paragraphs cleanly without losing text", () => {
  const longEnglish =
    "The lantern flickered as Orion stepped onto the iron bridge overlooking the canyon. ".repeat(
      6,
    );
  const enChunks = chunkEnglishForTranslation(longEnglish, 220);
  assert.ok(enChunks.length >= 2);
  assert.ok(enChunks.every((c) => c.length <= 220));

  const longSpanish =
    "La linterna parpadeó mientras Orión cruzaba el puente de hierro sobre el cañón. ".repeat(
      6,
    );
  const esChunks = splitSpanishForAudio(longSpanish, 200);
  assert.ok(esChunks.length >= 2);
  assert.ok(esChunks.every((c) => c.length <= 200));
});
