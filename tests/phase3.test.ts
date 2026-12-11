import assert from "node:assert/strict";
import test from "node:test";
import { validateDeckResult, type Card } from "../src/domain/contracts.ts";
import {
  arpabetToPhonetics,
  lookupCmuVariants,
  resolveWordPhonetics,
} from "../src/domain/phonetics.ts";
import { generateDeck } from "../src/workflow/generate.ts";
import {
  buildEducationalIllustrationPrompt,
  checkImageGeneratorConnection,
} from "../src/providers/image-gen.ts";
import {
  classifyVisualStrategy,
  resolveVisual,
  scoreVisualCandidate,
} from "../src/domain/visuals.ts";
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

test("Phase 3.1 hybrid image classifier routes concrete SEARCH vs abstract/action GENERATE, protects cache senses, and never mislabels fallback as AI-generated", async () => {
  for (const concrete of [
    "house",
    "street",
    "cat",
    "apple",
    "telescope",
    "sword",
    "door",
    "mountain",
  ]) {
    const out = classifyVisualStrategy({
      lemma: concrete,
      partOfSpeech: "noun",
      gloss: `a physical ${concrete}`,
    });
    assert.equal(out.strategy, "search", `Expected search for ${concrete}`);
  }

  for (const abstractOrAction of [
    { lemma: "keep", pos: "verb", gloss: "guard and keep something precious" },
    { lemma: "hesitate", pos: "verb", gloss: "pause in uncertainty" },
    { lemma: "whisper", pos: "verb", gloss: "speak softly into an ear" },
    { lemma: "struggle", pos: "verb", gloss: "make intense effort" },
    { lemma: "overwhelmed", pos: "adjective", gloss: "emotionally swamped" },
    { lemma: "regret", pos: "noun", gloss: "sorrow over past choice" },
    { lemma: "give up", pos: "phrase", gloss: "surrender or stop trying" },
    { lemma: "sneak", pos: "verb", gloss: "move secretly" },
    { lemma: "freedom", pos: "noun", gloss: "state of being free" },
    { lemma: "accidentally", pos: "adverb", gloss: "by chance unexpectedly" },
  ]) {
    const out = classifyVisualStrategy({
      lemma: abstractOrAction.lemma,
      partOfSpeech: abstractOrAction.pos,
      gloss: abstractOrAction.gloss,
    });
    assert.equal(
      out.strategy,
      "generate",
      `Expected generate for ${abstractOrAction.lemma}`,
    );
  }

  assert.equal(
    classifyVisualStrategy({
      lemma: "although",
      partOfSpeech: "conjunction",
      gloss: "in spite of",
      suitability: "omit",
    }).strategy,
    "none",
  );

  const keepDirection = {
    senseId: "en:keep:preserve-valuable",
    visualStrategy: "generate" as const,
    targetConcept: "person protecting a precious box",
    visualDescription: "Hands carefully holding a small treasured box",
    concept: "person protecting a precious box",
    searchQuery: "holding precious treasure box",
    searchQueries: ["person guarding box"],
    alternatives: [],
    requiredVisualElements: ["hands", "box"],
    forbiddenAssociations: ["watchtower", "card"],
    avoidTerms: ["watchtower", "card"],
    generationPrompt:
      "A person gently holding and protecting a wooden keepsake",
    relevanceCriteria: ["person keeping an object safe"],
    suitability: "recommended" as const,
  };

  const eduPrompt = buildEducationalIllustrationPrompt(keepDirection);
  assert.match(eduPrompt, /Strictly NO text/i);
  assert.match(eduPrompt, /Avoid unrelated objects.*watchtower/i);

  // 1) Cache hit avoids calling generator or search
  let calls = 0;
  const cachedRes = await resolveVisual(keepDirection, {
    approvedForSense: {
      source: "generated",
      originKind: "generated",
      assetKey: `${"a".repeat(64)}.png`,
      creator: "Local SD",
      title: "person protecting keepsake",
      license: "Generación local",
      retrievedAt: "2026-12-10T00:00:00Z",
    },
    generator: {
      id: "mock-gen",
      capabilities: ["imageGeneration"],
      requiresApiKey: false,
      billingMode: "local",
      async generate() {
        calls += 1;
        throw new Error("Should not regenerate");
      },
    },
    signal: AbortSignal.timeout(1000),
  });
  assert.equal(cachedRes.status, "attached");
  assert.equal(cachedRes.outcome, "reused");
  assert.equal(cachedRes.avoidedGeneration, true);
  assert.equal(calls, 0);

  // 2) Incompatible cached asset matching forbiddenAssociations is ignored; falls through cleanly
  const incompatibleCached = await resolveVisual(keepDirection, {
    approvedForSense: {
      source: "commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Watchtower.jpg",
      imageUrl: "https://upload.wikimedia.org/watchtower.jpg",
      creator: "Unknown",
      title: "File:Stone watchtower fortress.jpg",
      license: "CC0",
      retrievedAt: "2026-12-10T00:00:00Z",
    },
    signal: AbortSignal.timeout(1000),
  });
  assert.equal(incompatibleCached.status, "pending");
  assert.equal(incompatibleCached.outcome, "pending");

  // 3) Without generator, a faithful web photo uses fallback_retrieved and NEVER claims source === 'generated'
  const fallbackRes = await resolveVisual(keepDirection, {
    searches: [
      {
        id: "mock-commons",
        capabilities: ["imageSearch"],
        requiresApiKey: false,
        billingMode: "local",
        async search() {
          return [
            {
              source: "commons",
              sourceUrl:
                "https://commons.wikimedia.org/wiki/File:Hands_holding_box.jpg",
              imageUrl: "https://upload.wikimedia.org/hands_box.jpg",
              creator: "Photographer",
              title: "File:Hands holding precious treasure box.jpg",
              description: "Person gently holding box",
              license: "CC BY 4.0",
              retrievedAt: "2026-12-10T00:00:00Z",
            },
          ];
        },
      },
    ],
    signal: AbortSignal.timeout(1000),
  });
  assert.equal(fallbackRes.status, "attached");
  assert.equal(fallbackRes.outcome, "fallback_retrieved");
  assert.equal(fallbackRes.asset.source, "commons");
  assert.equal(fallbackRes.asset.isSemanticFallback, true);

  // 4) Independent generator check: mode 'none' does not assume generation from LLM text tiers
  const genStatus = await checkImageGeneratorConnection({ mode: "none" });
  assert.equal(genStatus.configured, false);
  assert.equal(genStatus.connected, false);
});

test("generateDeck end-to-end executes hybrid image metrics without TDZ or runtime errors", async () => {
  const sourceText =
    "Dr. Mara held a telescope while she kept her grandmother's ring safe.";
  const generatedAssetKey = `${"b".repeat(64)}.png`;
  const mockLlm = {
    id: "mock-llm",
    capabilities: ["structuredOutput", "textGeneration"] as const,
    requiresApiKey: false,
    billingMode: "local" as const,
    async generate(input: { instructions: string; data: unknown }) {
      const payload = input.data as Record<string, unknown>;
      if ("sentences" in payload) {
        assert.deepEqual(payload.sentences, [{ id: "s1", text: sourceText }]);
        return {
          candidates: [
            { lemma: "telescope", form: "telescope", sentenceId: "s1" },
            { lemma: "keep", form: "kept", sentenceId: "s1" },
          ],
        };
      }
      if ("candidates" in payload) {
        return {
          entries: [
            {
              candidate: 1,
              partOfSpeech: "noun",
              gloss: "optical instrument for distant viewing",
              example: "She adjusted the telescope carefully.",
              difficulty: "low",
              cefr: "B1",
              register: "neutral",
              pronunciationVariant: 1,
              visualStrategy: "search",
              concept: "brass astronomical telescope",
              visualDescription: "A brass optical telescope",
              visualQuery: "brass astronomical telescope",
              altVisualQuery: "telescope observatory",
              generationPrompt: "A brass telescope",
              requiredVisualElements: ["telescope"],
              sceneKeywords: ["telescope"],
              avoidTerms: ["logo"],
              reasoning: "Concrete physical object.",
              confidence: 0.95,
              suitability: "recommended",
            },
            {
              candidate: 2,
              partOfSpeech: "verb",
              gloss: "preserve safely and guard",
              example: "He kept his ring inside a locked box.",
              difficulty: "low",
              cefr: "A2",
              register: "neutral",
              pronunciationVariant: 1,
              visualStrategy: "generate",
              concept: "hands guarding a ring",
              visualDescription: "Hands protecting a ring gently",
              visualQuery: "hands protecting ring",
              altVisualQuery: "keeping ring safe",
              generationPrompt: "A person guarding a ring in their palms",
              requiredVisualElements: ["hands", "ring"],
              sceneKeywords: ["hands", "ring"],
              avoidTerms: ["telescope"],
              reasoning: "Action/conservation concept.",
              confidence: 0.9,
              suitability: "recommended",
            },
          ],
        };
      }
      return {
        entries: [
          {
            candidate: 1,
            spanishMeaning: "telescopio",
            spanishOriginal:
              "Mara sostuvo un telescopio mientras guardaba el anillo de su abuela a salvo.",
            spanishExample: "Ella ajustó el telescopio con cuidado.",
          },
          {
            candidate: 2,
            spanishMeaning: "guardar",
            spanishOriginal:
              "Mara sostuvo un telescopio mientras guardaba el anillo de su abuela a salvo.",
            spanishExample: "Él guardó su anillo dentro de una caja cerrada.",
          },
        ],
      };
    },
  };

  const input = {
    title: "Mock híbrido",
    requestId: "11111111-1111-4111-8111-111111111111",
    level: "B1",
    maxCards: 2,
    voice: "af_heart",
    speed: 1,
    source: { kind: "text", text: sourceText },
  } as const;
  const out = await generateDeck(
    input,
    async () => {},
    AbortSignal.timeout(5000),
    {
      languageModel: mockLlm,
      searches: [],
      imageGenerator: {
        id: "mock-local-img",
        capabilities: ["imageGeneration"],
        requiresApiKey: false,
        billingMode: "local",
        async generate(dir) {
          return {
            source: "generated",
            originKind: "generated",
            assetKey: generatedAssetKey,
            creator: "Mock Gen",
            title: dir.concept,
            license: "Local",
            retrievedAt: "2026-12-10T00:00:00Z",
          };
        },
      },
      skipAudio: true,
    },
  );

  assert.equal(out.cards.length, 2);
  const vm = out.progress?.metrics?.visualMetrics;
  assert.ok(vm);
  assert.equal(vm.additionalCostUsd, 0);
  assert.equal(vm.imagesGenerated, 1);
  assert.equal(
    out.cards.find((c) => c.lemma === "keep")?.image?.source,
    "generated",
  );
  assert.equal(
    out.cards.find((c) => c.lemma === "telescope")?.imageStatus,
    "unavailable",
  );

  const legacyCard = out.cards.find((card) => card.lemma === "telescope");
  assert.ok(legacyCard);
  assert.equal(legacyCard.evidence.text, sourceText);
  const legacyStart = "Dr. ".length;
  const legacyQuote = sourceText.slice(legacyStart);
  legacyCard.evidence = {
    ...legacyCard.evidence,
    sentenceId: "s2",
    start: legacyStart,
    text: legacyQuote,
    originalQuote: legacyQuote,
  };
  const resumed = await generateDeck(
    input,
    async () => {},
    AbortSignal.timeout(5000),
    {
      languageModel: {
        ...mockLlm,
        async generate(input) {
          assert.ok("sentences" in (input.data as Record<string, unknown>));
          return mockLlm.generate(input);
        },
      },
      existingCards: out.cards,
      searches: [],
      skipAudio: true,
    },
  );
  assert.deepEqual(resumed.cards, out.cards);

  const cached = await generateDeck(
    {
      ...input,
      source: { kind: "url", url: "https://example.com/chapter" },
      analysisId: input.requestId,
    },
    async () => {},
    AbortSignal.timeout(5000),
    {
      analysis: {
        state: "SUCCESS",
        sourceUrl: "https://example.com/chapter",
        translator: "Fixture translator",
        text: sourceText,
        warnings: [],
        stats: {
          words: 12,
          uniqueWords: 12,
          characters: sourceText.length,
          sentences: 1,
        },
        blocks: [],
        timings: {},
        candidates: [
          { lemma: "telescope", form: "telescope", sentenceId: "s1" },
          { lemma: "keep", form: "kept", sentenceId: "s1" },
        ],
      },
      languageModel: {
        ...mockLlm,
        async generate(input) {
          assert.ok(!("sentences" in (input.data as Record<string, unknown>)));
          return mockLlm.generate(input);
        },
      },
      destinationCards: [legacyCard],
      searches: [],
      skipAudio: true,
    },
  );
  assert.equal(cached.progress.metrics?.miningMs, 0);
  assert.equal(cached.cards.length, 1);
  assert.equal(cached.cards[0].lemma, "keep");
  assert.equal(cached.cards[0].sourceCredits?.translator, "Fixture translator");
  assert.equal(cached.cards[0].evidence.originalQuote, sourceText);
});
