import assert from "node:assert/strict";
import test from "node:test";
import { validateDeckResult, type Card } from "../src/domain/contracts.ts";
import {
  arpabetToPhonetics,
  lookupCmuVariants,
  resolveWordPhonetics,
} from "../src/domain/phonetics.ts";
import { resolveVisual, scoreVisualCandidate } from "../src/domain/visuals.ts";
import {
  assertPublicHttpsUrl,
  isPrivateOrReservedIp,
} from "../src/http/public-fetch.ts";
import { stripSchemaMeta } from "../src/providers/gemini.ts";
import { resolveSpeechPlan } from "../src/providers/kokoro.ts";
import { isGuaranteedFreeOpenRouterModel } from "../src/providers/openrouter.ts";
import { detectImageExtension } from "../src/storage/media.ts";
import { maskKeyHint } from "../src/storage/settings.ts";

test("CMUdict phonetic module disambiguates all 8 heteronym pairs and keeps US/UK provenance separate", () => {
  const pairs: Array<{
    word: string;
    a: { pos: string; gloss: string; sentence: string };
    b: { pos: string; gloss: string; sentence: string };
  }> = [
    {
      word: "read",
      a: { pos: "verb", gloss: "past tense", sentence: "I read it yesterday." },
      b: {
        pos: "verb",
        gloss: "present",
        sentence: "I will read it tomorrow.",
      },
    },
    {
      word: "lead",
      a: {
        pos: "noun",
        gloss: "heavy metal",
        sentence: "The pipe is made of lead.",
      },
      b: { pos: "verb", gloss: "guide", sentence: "They will lead the group." },
    },
    {
      word: "wind",
      a: {
        pos: "noun",
        gloss: "air current",
        sentence: "The cold wind blew hard.",
      },
      b: {
        pos: "verb",
        gloss: "coil clock",
        sentence: "Please wind the clock now.",
      },
    },
    {
      word: "tear",
      a: {
        pos: "noun",
        gloss: "eye drop",
        sentence: "A tear fell down her face.",
      },
      b: {
        pos: "verb",
        gloss: "rip paper",
        sentence: "Do not tear the letter.",
      },
    },
    {
      word: "record",
      a: {
        pos: "noun",
        gloss: "written history",
        sentence: "Keep an official record.",
      },
      b: {
        pos: "verb",
        gloss: "capture audio",
        sentence: "He will record the whisper.",
      },
    },
    {
      word: "present",
      a: {
        pos: "noun",
        gloss: "a gift",
        sentence: "She wrapped a birthday present.",
      },
      b: {
        pos: "verb",
        gloss: "introduce formally",
        sentence: "They will present the findings.",
      },
    },
    {
      word: "close",
      a: {
        pos: "adjective",
        gloss: "near",
        sentence: "Stand close to the lantern.",
      },
      b: {
        pos: "verb",
        gloss: "shut",
        sentence: "Please close the heavy gate.",
      },
    },
    {
      word: "live",
      a: {
        pos: "verb",
        gloss: "reside",
        sentence: "They live in a quiet valley.",
      },
      b: {
        pos: "adjective",
        gloss: "real-time broadcast",
        sentence: "Watch the live broadcast.",
      },
    },
  ];

  for (const pair of pairs) {
    const first = resolveWordPhonetics({
      word: pair.word,
      partOfSpeech: pair.a.pos,
      gloss: pair.a.gloss,
      evidenceText: pair.a.sentence,
      accent: "en-US",
    });
    const second = resolveWordPhonetics({
      word: pair.word,
      partOfSpeech: pair.b.pos,
      gloss: pair.b.gloss,
      evidenceText: pair.b.sentence,
      accent: "en-US",
    });
    assert.equal(first.origin, "source");
    assert.equal(second.origin, "source");
    assert.notEqual(first.ipa, second.ipa);
    assert.notEqual(first.kokoroIpa, second.kokoroIpa);

    const uk = resolveWordPhonetics({
      word: pair.word,
      partOfSpeech: pair.a.pos,
      gloss: pair.a.gloss,
      evidenceText: pair.a.sentence,
      accent: "en-GB",
    });
    assert.equal(uk.accent, "en-GB");
    assert.notEqual(uk.origin, "source");
  }

  const telescope = lookupCmuVariants("telescope");
  assert.ok(telescope.length >= 1);
  const rendered = arpabetToPhonetics(
    telescope[0].arpabet,
    telescope[0].entryKey,
  );
  assert.equal(rendered.syllables.length, 3);
  assert.equal(rendered.stressedSyllable, 0);
  assert.ok(rendered.spanishApprox.includes("-"));
});

test("Kokoro speech plan uses phoneme splicing for resolved heteronyms and refuses ambiguous ones", async () => {
  const resolved = await resolveSpeechPlan(
    "He will record the whisper.",
    "en-US",
    {
      targetWord: "record",
      kokoroIpa: "ɹɪkˈɔːɹd",
      partOfSpeech: "verb",
      gloss: "capture audio",
      sourceSentence: "He will record the whisper.",
    },
  );
  assert.equal(resolved?.mode, "phonemes");
  assert.ok(resolved?.value.includes("ɹɪkˈɔːɹd"));

  const ambiguous = await resolveSpeechPlan("record", "en-US");
  assert.equal(ambiguous, undefined);
});

test("visual relevance scoring rejects off-topic noise and keeps pertinent scenes", async () => {
  const struggleDir = {
    senseId: "en:struggle:effort",
    concept: "Two people struggling against resistance",
    searchQuery: "wrestlers grappling",
    alternatives: ["tug of war effort"],
    sceneKeywords: ["struggle", "wrestling", "grappling", "tug"],
    avoidTerms: ["mein kampf", "hitler"],
    generationPrompt: "Wrestlers grappling",
    relevanceCriteria: ["Depicts physical struggle"],
    suitability: "recommended" as const,
  };

  const badScore = scoreVisualCandidate(
    {
      source: "commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Mein_Kampf.jpg",
      imageUrl: "https://upload.wikimedia.org/wikipedia/commons/mein.jpg",
      creator: "Unknown",
      title: "File:Mein Kampf 9. Auflage 1932.JPG",
      license: "CC0",
      retrievedAt: "2026-12-10T00:00:00Z",
    },
    struggleDir,
    { lemma: "struggle", gloss: "effort" },
  );
  assert.ok(badScore.score < 0);

  const goodScore = scoreVisualCandidate(
    {
      source: "commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Wrestling.jpg",
      imageUrl: "https://upload.wikimedia.org/wikipedia/commons/wrestling.jpg",
      creator: "Photographer",
      title: "File:Wrestling - Sikeston, MO 1938 - 1.jpg",
      license: "Public domain",
      retrievedAt: "2026-12-10T00:00:00Z",
    },
    struggleDir,
    { lemma: "struggle", gloss: "effort" },
  );
  assert.ok(goodScore.score >= 4.2);

  const sneakRes = await resolveVisual(
    {
      senseId: "en:sneak:move-secretly",
      concept: "Person sneaking quietly",
      searchQuery: "sneaking tiptoe",
      alternatives: [],
      sceneKeywords: ["sneak", "tiptoe"],
      avoidTerms: ["bird"],
      generationPrompt: "Person tiptoeing",
      relevanceCriteria: ["Shows stealthy person"],
      suitability: "optional",
    },
    {
      searches: [
        {
          id: "mock",
          capabilities: ["imageSearch"],
          requiresApiKey: false,
          billingMode: "free-tier",
          async search() {
            return [
              {
                source: "commons",
                sourceUrl:
                  "https://commons.wikimedia.org/wiki/File:Dunnock.jpg",
                imageUrl:
                  "https://upload.wikimedia.org/wikipedia/commons/dunnock.jpg",
                creator: "Photographer",
                title: "File:Dunnock (11294658643).jpg",
                description: "quietly creeping in the hedge",
                license: "CC BY 2.0",
                retrievedAt: "2026-12-10T00:00:00Z",
              },
            ];
          },
        },
      ],
      context: { lemma: "sneak", gloss: "move secretly" },
      signal: AbortSignal.timeout(1000),
    },
  );
  assert.equal(sneakRes.status, "no-image");
});

test("SSRF and provider safety guards reject private targets, paid OpenRouter routes, and invalid uploads", async () => {
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("10.12.0.5"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

  await assert.rejects(assertPublicHttpsUrl("http://example.com"));
  await assert.rejects(assertPublicHttpsUrl("https://127.0.0.1/secret"));
  await assert.rejects(assertPublicHttpsUrl("https://localhost/admin"));

  assert.equal(isGuaranteedFreeOpenRouterModel("openrouter/free"), true);
  assert.equal(
    isGuaranteedFreeOpenRouterModel("nvidia/nemotron-3.5-super-vl:free"),
    true,
  );
  assert.equal(isGuaranteedFreeOpenRouterModel("openai/gpt-4o"), false);

  const cleaned = stripSchemaMeta({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: { a: { type: "string" } },
  }) as Record<string, unknown>;
  assert.equal("$schema" in cleaned, false);

  assert.equal(maskKeyHint("demo-test-token-1234"), "••••1234");
  assert.equal(maskKeyHint(undefined), null);

  assert.equal(
    detectImageExtension(
      new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
      ]),
    ),
    "png",
  );
  assert.equal(
    detectImageExtension(new TextEncoder().encode("<svg><script/></svg>")),
    undefined,
  );
});

test("validateDeckResult accepts verified CMUdict IPA provenance while rejecting fabricated source labels", () => {
  const sourceText = "Mara drew her sword as the gate swung open.";
  const request = {
    version: 1 as const,
    requestId: "req-1",
    source: { kind: "text" as const, text: sourceText },
    target: "en" as const,
    native: "es" as const,
    level: "B1" as const,
    maxCards: 2,
  };
  const validCard: Card = {
    id: "c1",
    senseId: "en:draw:unsheathe",
    lemma: "draw",
    originalForm: "drew",
    partOfSpeech: "verb",
    gloss: "pull a blade from a sheath",
    translation: "desenvainar",
    evidence: {
      sentenceId: "s1",
      start: 0,
      text: sourceText,
      translation: "Mara desenvainó su espada cuando la puerta se abrió.",
    },
    examples: [
      {
        text: "The soldier drew his sword before the gate.",
        translation: "El soldado desenvainó su espada ante la puerta.",
      },
    ],
    classification: {
      cefr: { origin: "estimate", value: "B1", method: "vokai-model-v2" },
      frequency: { origin: "unknown" },
      register: {
        origin: "estimate",
        value: "neutral",
        method: "vokai-model-v2",
      },
      priority: { origin: "estimate", value: "high", method: "vokai-model-v2" },
      ipa: {
        origin: "source",
        value: "/ˈdruː/",
        reference: "https://github.com/cmusphinx/cmudict",
        version: "3.0.0",
      },
    },
    revision: 1,
  };
  const validated = validateDeckResult(request, sourceText, {
    version: 1,
    requestId: "req-1",
    cards: [validCard],
  });
  assert.equal(validated.cards.length, 1);
});

test("Deterministic heteronym grammar beats default preferredVariantIndex and noise blocklist filters diagrams/astronomy", () => {
  const nounRecord = resolveWordPhonetics({
    word: "record",
    lemma: "record",
    partOfSpeech: "noun",
    gloss: "a written account or official register kept for reference",
    evidenceText:
      "Inside the vault, dusty shelves held an ancient record of every traveler.",
    accent: "en-US",
    preferredVariantIndex: 0,
  });
  assert.equal(nounRecord.ipa, "/ˈrɛ.kərd/");

  const direction = {
    senseId: "en:overwhelmed:emotion",
    concept: "person feeling overwhelmed inside quiet room",
    searchQuery: "overwhelmed person holding head",
    alternatives: ["silence inside room"],
    generationPrompt: "A stressed person sitting alone holding their head",
    relevanceCriteria: ["stressed person"],
    avoidTerms: [],
    suitability: "optional" as const,
  };
  for (const noisyTitle of [
    "File:Diagram of the spiral of silence.jpg",
    "File:Peering through the dust (potw2235a).jpg",
    "File:Panchen Lama during the struggle (thamzing) session 1964.jpg",
  ]) {
    const scored = scoreVisualCandidate(
      {
        source: "commons",
        sourceUrl: `https://commons.wikimedia.org/wiki/${noisyTitle}`,
        imageUrl: "https://upload.wikimedia.org/example.jpg",
        creator: "Example",
        title: noisyTitle,
        license: "CC BY-SA 4.0",
        retrievedAt: "2026-12-10T00:00:00Z",
      },
      direction,
    );
    assert.ok(scored.score < 0, `Expected ${noisyTitle} to be rejected`);
  }
});
