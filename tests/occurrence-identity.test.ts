import assert from "node:assert/strict";
import test from "node:test";
import {
  candidateKey,
  type DocumentCandidate,
} from "../src/domain/document.ts";
import { resolveWordPhonetics } from "../src/domain/phonetics.ts";
import type { LanguageModelProvider } from "../src/domain/providers.ts";
import { contextualSenseKey, readingCitation } from "../src/domain/reading.ts";
import { normalizePassage } from "../src/domain/stages.ts";
import {
  citeStudyExcerpt,
  findTargetOffsets,
  resolveCandidateOccurrence,
} from "../src/domain/study-evidence.ts";
import { generateDeck, mineVocabulary } from "../src/workflow/generate.ts";
import { resolveReadingTerm } from "../src/workflow/reading-lookup.ts";

function fakeProvider(
  respond: (input: {
    data: unknown;
    outputSchema: Record<string, unknown>;
  }) => unknown,
  combinedLearning = true,
): LanguageModelProvider {
  return {
    id: "fake-h02",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "local",
    combinedLearning,
    async generate(input) {
      return respond(input);
    },
  };
}

function baseDeckInput(text: string, maxCards = 6) {
  return {
    requestId: crypto.randomUUID(),
    title: "H02 Regression",
    level: "B2" as const,
    maxCards,
    source: { kind: "text" as const, text },
    voice: "af_heart" as const,
    speed: 1,
  };
}

function baseMeaning(overrides: Record<string, unknown>) {
  return {
    candidate: 1,
    partOfSpeech: "noun",
    gloss: "default gloss",
    example: "They checked the record in the archive.",
    difficulty: "medium",
    cefr: "B2",
    register: "neutral",
    pronunciationVariant: 1,
    visualStrategy: "none",
    concept: "",
    visualDescription: "",
    visualQuery: "",
    altVisualQuery: "",
    generationPrompt: "",
    requiredVisualElements: [],
    sceneKeywords: [],
    avoidTerms: [],
    reasoning: "",
    confidence: 0.9,
    suitability: "omit",
    ...overrides,
  };
}

test("H02: heteronym pairs preserve independent occurrence identities, citations, and pronunciations", async () => {
  const cases = [
    {
      text: "They had to record the record.",
      word: "record",
      first: { start: 12, end: 18, pos: "verb", key: "record" },
      second: { start: 23, end: 29, pos: "noun", key: "record(2)" },
      senses: [
        {
          pos: "verb",
          gloss: "capture sound or information",
          meaning: "grabar",
          example: "Please record the meeting today.",
          esExample: "Por favor graba la reunión hoy.",
        },
        {
          pos: "noun",
          gloss: "written account or best achievement",
          meaning: "registro",
          example: "She broke the school record.",
          esExample: "Rompió el récord de la escuela.",
        },
      ],
    },
    {
      text: "The wind made her wind the clock.",
      word: "wind",
      first: { start: 4, end: 8, pos: "noun", key: "wind(2)" },
      second: { start: 18, end: 22, pos: "verb", key: "wind" },
      senses: [
        {
          pos: "noun",
          gloss: "moving current of air",
          meaning: "viento",
          example: "A cold wind blew through the street.",
          esExample: "Un viento frío sopló por la calle.",
        },
        {
          pos: "verb",
          gloss: "turn a mechanism to make it run",
          meaning: "dar cuerda",
          example: "He forgot to wind his pocket watch.",
          esExample: "Olvidó dar cuerda a su reloj de bolsillo.",
        },
      ],
    },
    {
      text: "He will lead the team away from the lead pipes.",
      word: "lead",
      first: { start: 8, end: 12, pos: "verb", key: "lead(2)" },
      second: { start: 36, end: 40, pos: "noun", key: "lead" },
      senses: [
        {
          pos: "verb",
          gloss: "guide or direct people",
          meaning: "guiar",
          example: "She will lead the new expedition.",
          esExample: "Ella guiará la nueva expedición.",
        },
        {
          pos: "noun",
          gloss: "heavy gray toxic metal",
          meaning: "plomo",
          example: "Old roofs sometimes contained lead sheets.",
          esExample: "Los techos viejos a veces tenían láminas de plomo.",
        },
      ],
    },
  ];

  for (const item of cases) {
    // 1. Phonetics disambiguates by occurrence offset + local context even with generic POS/gloss.
    const p1 = resolveWordPhonetics({
      word: item.word,
      lemma: item.word,
      partOfSpeech: "other",
      gloss: "target word",
      evidenceText: item.text,
      targetOffset: item.first.start,
      targetEnd: item.first.end,
      accent: "en-US",
    });
    const p2 = resolveWordPhonetics({
      word: item.word,
      lemma: item.word,
      partOfSpeech: "other",
      gloss: "target word",
      evidenceText: item.text,
      targetOffset: item.second.start,
      targetEnd: item.second.end,
      accent: "en-US",
    });
    assert.equal(p1.provenance?.entryKey, item.first.key);
    assert.equal(p2.provenance?.entryKey, item.second.key);
    assert.notEqual(p1.ipa, p2.ipa);
    assert.equal(p1.matchedByContext, true);
    assert.equal(p2.matchedByContext, true);

    // 2. End-to-end mining + generation (out-of-order response!) keeps both distinct senses & offsets.
    const provider = fakeProvider(({ data, outputSchema }) => {
      const props = outputSchema.properties as Record<string, unknown>;
      if ("candidates" in props) {
        return {
          candidates: [
            // Out of order: second occurrence listed BEFORE first.
            {
              lemma: item.word,
              form: item.word,
              sentenceId: "s1",
              startOffset: item.second.start,
              endOffset: item.second.end,
            },
            {
              lemma: item.word,
              form: item.word,
              sentenceId: "s1",
              startOffset: item.first.start,
              endOffset: item.first.end,
            },
          ],
        };
      }
      const requested = (
        data as {
          candidates: Array<{
            candidate: number;
            sentence: string;
            targetOffset: number;
            targetOccurrence: { number: number; of: number };
          }>;
        }
      ).candidates;
      return {
        entries: requested.map((c) => {
          const sense = item.senses[c.targetOccurrence.number - 1];
          assert.equal(c.targetOccurrence.of, 2);
          assert.equal(
            c.targetOffset,
            sense === item.senses[0] ? item.first.start : item.second.start,
          );
          return baseMeaning({
            candidate: c.candidate,
            partOfSpeech: sense.pos,
            gloss: sense.gloss,
            example: sense.example,
            spanishMeaning: sense.meaning,
            spanishOriginal: `Traducción contextual (${sense.meaning}).`,
            spanishExample: sense.esExample,
          });
        }),
      };
    });

    const result = await generateDeck(
      baseDeckInput(item.text, 4),
      async () => {},
      new AbortController().signal,
      { languageModel: provider, skipAudio: true },
    );

    assert.equal(result.cards.length, 2);
    const firstCard = result.cards.find(
      (c) => c.evidence.targetOffset === item.first.start,
    )!;
    const secondCard = result.cards.find(
      (c) => c.evidence.targetOffset === item.second.start,
    )!;
    assert.ok(firstCard && secondCard);
    assert.notEqual(
      firstCard.generationCandidateKey,
      secondCard.generationCandidateKey,
    );
    assert.equal(firstCard.phonetics?.provenance?.entryKey, item.first.key);
    assert.equal(secondCard.phonetics?.provenance?.entryKey, item.second.key);
    assert.notEqual(firstCard.phonetics?.ipa, secondCard.phonetics?.ipa);
    // Invariant: excerpt slice at targetOffset matches exact originalForm.
    for (const card of result.cards) {
      assert.equal(
        card.evidence.text.slice(
          card.evidence.targetOffset!,
          card.evidence.targetOffset! + card.originalForm.length,
        ),
        card.originalForm,
      );
    }
  }
});

test("reader scopes pronunciation and repeated phrases to the selection in the quote", async () => {
  const provider = fakeProvider(() => ({
    lookup: {
      lemma: "wind",
      partOfSpeech: "other",
      meaning: "viento",
      gloss: "a phenomenon",
      translation: "Una ráfaga.",
      otherMeanings: [],
      expression: "the wind",
    },
  }));
  const quote = "I felt the wind and the wind made her wind the clock.";
  const offset = 37;
  const resolveAt = (start: number) =>
    resolveReadingTerm(
      provider,
      {
        id: "test",
        chapter: 0,
        paragraph: 0,
        start: start + offset,
        end: start + offset + 4,
        form: "wind",
        offset,
        quote,
        status: "consulted",
      },
      new AbortController().signal,
    );
  const noun = await resolveAt(quote.indexOf("wind made"));
  assert.equal(noun.lookup.expression, "the wind");
  assert.equal(noun.ipa, "/ˈwɪnd/");
  const verb = await resolveAt(quote.lastIndexOf("wind"));
  assert.equal(verb.lookup.expression, undefined);
  assert.equal(verb.ipa, "/ˈwaɪnd/");
});

test("H02: ambiguous ties without evidence are flagged ambiguous instead of using CMUdict order", () => {
  const result = resolveWordPhonetics({
    word: "record",
    lemma: "record",
    partOfSpeech: "other",
    gloss: "something unclear",
    evidenceText: "They had to record the record.",
    // No targetOffset provided -> both contextMatch rules fire and tie!
    accent: "en-US",
  });
  assert.equal(result.matchedByContext, false);
  assert.equal(result.ambiguous, true);
  assert.match(result.provenance?.note ?? "", /ambigua|insuficiente/i);

  const zeroEvidence = resolveWordPhonetics({
    word: "wind",
    lemma: "wind",
    partOfSpeech: "other",
    gloss: "generic word",
    evidenceText: "Mentioned briefly.",
    accent: "en-US",
  });
  assert.equal(zeroEvidence.matchedByContext, false);
  assert.equal(zeroEvidence.ambiguous, true);
});

test("H02: homographs preserve distinct senses while identical senses deduplicate pedagogically", async () => {
  // 1. Homograph: "I saw a bat near the baseball bat." -> 2 cards when senses differ.
  const batText = "I saw a bat near the baseball bat.";
  const batProvider = fakeProvider(({ outputSchema, data }) => {
    if ("candidates" in (outputSchema.properties as Record<string, unknown>)) {
      return {
        candidates: [
          {
            lemma: "bat",
            form: "bat",
            sentenceId: "s1",
            startOffset: 8,
            endOffset: 11,
          },
          {
            lemma: "bat",
            form: "bat",
            sentenceId: "s1",
            startOffset: 30,
            endOffset: 33,
          },
        ],
      };
    }
    const req = (data as { candidates: Array<{ candidate: number }> })
      .candidates;
    return {
      entries: req.map((c, idx) =>
        baseMeaning({
          candidate: c.candidate,
          partOfSpeech: "noun",
          gloss:
            idx === 0
              ? "nocturnal flying mammal"
              : "wooden club used in baseball",
          example:
            idx === 0
              ? "A bat flew out of the cave."
              : "He swung the bat and hit the ball.",
          spanishMeaning: idx === 0 ? "murciélago" : "bate",
          spanishOriginal: "Vi un murciélago cerca del bate de béisbol.",
          spanishExample:
            idx === 0
              ? "Un murciélago salió volando de la cueva."
              : "Agitó el bate y golpeó la pelota.",
        }),
      ),
    };
  });
  const batResult = await generateDeck(
    baseDeckInput(batText, 4),
    async () => {},
    new AbortController().signal,
    { languageModel: batProvider, skipAudio: true },
  );
  assert.equal(batResult.cards.length, 2);
  assert.deepEqual(batResult.cards.map((c) => c.translation).sort(), [
    "bate",
    "murciélago",
  ]);

  // 2. Repeated occurrences with the SAME sense -> preserved during mining, deduplicated into 1 card.
  const sameText = "She kept a record. Later, the old record vanished.";
  const sameProvider = fakeProvider(({ outputSchema, data }) => {
    if ("candidates" in (outputSchema.properties as Record<string, unknown>)) {
      return {
        candidates: [
          { lemma: "record", form: "record", sentenceId: "s1" },
          { lemma: "record", form: "record", sentenceId: "s2" },
        ],
      };
    }
    const req = (data as { candidates: Array<{ candidate: number }> })
      .candidates;
    return {
      entries: req.map((c) =>
        baseMeaning({
          candidate: c.candidate,
          partOfSpeech: "noun",
          gloss: "written account of events",
          example: "The clerk updated the daily record.",
          spanishMeaning: "registro",
          spanishOriginal: "Ella guardaba un registro.",
          spanishExample: "El empleado actualizó el registro diario.",
        }),
      ),
    };
  });
  const sameResult = await generateDeck(
    baseDeckInput(sameText, 4),
    async () => {},
    new AbortController().signal,
    { languageModel: sameProvider, skipAudio: true },
  );
  assert.equal(sameResult.cards.length, 1);
  assert.deepEqual(sameResult.progress.metrics?.failedCandidateKeys, []);
});

test("H02: invalid or ambiguous offsets are never silently resolved to the first occurrence", async () => {
  const passage = normalizePassage("They had to record the record.");
  const warnings: string[] = [];

  const mined = await mineVocabulary(
    fakeProvider(() => ({
      candidates: [
        // Ambiguous: repeated word without offsets or occurrenceIndex -> rejected!
        { lemma: "record", form: "record", sentenceId: "s1" },
        // Invalid explicit offset (wrong slice) -> rejected!
        {
          lemma: "record",
          form: "record",
          sentenceId: "s1",
          startOffset: 0,
          endOffset: 6,
        },
        // Invalid occurrenceIndex (out of range) -> rejected!
        {
          lemma: "record",
          form: "record",
          sentenceId: "s1",
          occurrenceIndex: 5,
        },
      ],
    })),
    passage.sentences,
    "B2",
    6,
    new AbortController().signal,
    false,
    (warning) => warnings.push(warning),
  );

  assert.equal(mined.length, 0);
  assert.ok(warnings.length >= 2);

  // Explicit invalid offset inside resolveCandidateOccurrence is clearly flagged.
  const badOffset = resolveCandidateOccurrence(passage.sentences[0], {
    form: "record",
    startOffset: 13,
    endOffset: 19,
  });
  assert.equal(badOffset.status, "invalid_offset");

  const validIndex = resolveCandidateOccurrence(passage.sentences[0], {
    form: "record",
    occurrenceIndex: 1,
  });
  assert.equal(validIndex.status, "resolved");
  if (validIndex.status === "resolved") {
    assert.equal(validIndex.startOffset, 23);
    assert.equal(validIndex.endOffset, 29);
  }
});

test("H02: emojis, combining Unicode, typographic apostrophes, and phrasal verbs preserve exact UTF-16 offsets", () => {
  // 1. Emojis (surrogate pairs = 2 UTF-16 code units each) before target word.
  const emojiText = "😀🚀 They had to record the record.";
  const emojiMatches = findTargetOffsets(emojiText, "record", true);
  assert.equal(emojiMatches.length, 2);
  for (const m of emojiMatches) {
    assert.equal(emojiText.slice(m.start, m.end), "record");
  }
  const emojiSplit = resolveCandidateOccurrence(
    { id: "s1", start: 0, text: emojiText },
    {
      form: "record",
      // Cuts right through the middle of "😀" (surrogate pair [0..2]).
      startOffset: 1,
      endOffset: 4,
    },
  );
  assert.equal(emojiSplit.status, "invalid_offset");

  // 2. Combining Unicode (NFD "cafe\u0301" length 5 vs NFC "café" length 4).
  const nfdText = "She ordered a cafe\u0301 and loved the caf\u00e9.";
  const nfdMatches = findTargetOffsets(nfdText, "caf\u00e9", true);
  assert.equal(nfdMatches.length, 2);
  assert.equal(
    nfdText.slice(nfdMatches[0].start, nfdMatches[0].end),
    "cafe\u0301",
  );
  assert.equal(
    nfdText.slice(nfdMatches[1].start, nfdMatches[1].end),
    "caf\u00e9",
  );

  // 3. Typographic apostrophes (U+2019 vs ASCII U+0027).
  const apoText = "She didn\u2019t hesitate; he didn't hesitate either.";
  const apoMatches = findTargetOffsets(apoText, "didn't", true);
  assert.equal(apoMatches.length, 2);
  assert.equal(
    apoText.slice(apoMatches[0].start, apoMatches[0].end),
    "didn\u2019t",
  );
  assert.equal(apoText.slice(apoMatches[1].start, apoMatches[1].end), "didn't");

  // 4. Phrasal verbs and multiword expressions.
  const phrasalText = "She gave up the map before he gave up the lantern.";
  const phrasalMatches = findTargetOffsets(phrasalText, "gave up", true);
  assert.equal(phrasalMatches.length, 2);
  const secondExcerpt = citeStudyExcerpt(
    { text: phrasalText, start: 0 },
    "gave up",
    { text: phrasalText, start: 0 },
    phrasalMatches[1].start,
  );
  assert.equal(secondExcerpt.targetOffset, phrasalMatches[1].start);
});

test("H02: manual reader selections, legacy plans, new plans, and cross-deck known senses all coexist", async () => {
  const passage = "They had to record the record.";
  const secondStart = passage.indexOf("record", 15);
  const citation = readingCitation(passage, secondStart, secondStart + 6);
  assert.ok(citation);
  assert.equal(citation.form, "record");

  const manualCandidate: DocumentCandidate = {
    lemma: "record",
    form: "record",
    sentenceId: "s1",
    selectionId: crypto.randomUUID(),
    startOffset: secondStart,
    endOffset: secondStart + 6,
  };
  assert.equal(candidateKey(manualCandidate), manualCandidate.selectionId);

  // Legacy key without offsets remains valid and matches exact historical card without inventing offsets.
  const legacyCandidate: DocumentCandidate = {
    lemma: "record",
    form: "record",
    sentenceId: "s1",
  };
  assert.equal(candidateKey(legacyCandidate), "s1:record");

  // New plan resume: existing card covers occurrence #1 (12-18); resume must generate ONLY occurrence #2 (23-29).
  const firstCandidate: DocumentCandidate = {
    lemma: "record",
    form: "record",
    sentenceId: "s1",
    startOffset: 12,
    endOffset: 18,
  };
  const secondCandidate: DocumentCandidate = {
    lemma: "record",
    form: "record",
    sentenceId: "s1",
    startOffset: 23,
    endOffset: 29,
  };
  const plan = {
    text: passage,
    sourceUrl: null,
    candidates: [firstCandidate, secondCandidate],
  };
  const initialProvider = fakeProvider(({ data }) => {
    const req = (data as { candidates: Array<{ candidate: number }> })
      .candidates;
    return {
      entries: req.map((c, idx) =>
        baseMeaning({
          candidate: c.candidate,
          partOfSpeech: idx === 0 ? "verb" : "noun",
          gloss: idx === 0 ? "capture audio" : "written account",
          example:
            idx === 0
              ? "Please record the talk."
              : "Keep a written record daily.",
          spanishMeaning: idx === 0 ? "grabar" : "registro",
          spanishOriginal: "Tuvieron que grabar el registro.",
          spanishExample:
            idx === 0
              ? "Por favor graba la charla."
              : "Mantén un registro escrito diario.",
        }),
      ),
    };
  });
  const both = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    { languageModel: initialProvider, plan, skipAudio: true },
  );
  assert.equal(both.cards.length, 2);
  const firstCard = both.cards.find((c) => c.evidence.targetOffset === 12)!;
  firstCard.translation = "grabar (editado)";

  const resumed = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    {
      plan,
      existingCards: [firstCard],
      skipAudio: true,
      languageModel: fakeProvider(({ data }) => {
        const req = (data as { candidates: Array<{ candidate: number }> })
          .candidates;
        assert.equal(req.length, 1);
        return {
          entries: [
            baseMeaning({
              candidate: 1,
              partOfSpeech: "noun",
              gloss: "written account",
              example: "Keep a written record daily.",
              spanishMeaning: "registro",
              spanishOriginal: "Tuvieron que grabar el registro.",
              spanishExample: "Mantén un registro escrito diario.",
            }),
          ],
        };
      }),
    },
  );
  assert.equal(resumed.cards.length, 2);
  assert.equal(resumed.cards[0].id, firstCard.id);
  assert.equal(resumed.cards[0].translation, "grabar (editado)");

  // Cross-deck / knownReadingSenses skips only the known sense ("grabar"/verb) and keeps the unknown sense ("registro"/noun).
  const filtered = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    {
      plan,
      skipAudio: true,
      knownReadingSenses: new Set([
        contextualSenseKey({
          lemma: "record",
          partOfSpeech: "verb",
          gloss: "capture audio",
        }),
      ]),
      languageModel: initialProvider,
    },
  );
  assert.equal(filtered.cards.length, 1);
  assert.equal(filtered.cards[0].translation, "registro");

  // Legacy card carrying offsetless generationCandidateKey ("s1:record") matches
  // occurrence #1 (offset 12) without mutating the card ID or duplicating #1,
  // while allowing occurrence #2 (offset 23) to be generated.
  const legacyCard = {
    ...firstCard,
    id: crypto.randomUUID(),
    generationCandidateKey: "s1:record",
    translation: "grabar (histórico)",
  };
  const legacyResumed = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    {
      plan,
      existingCards: [legacyCard],
      skipAudio: true,
      languageModel: fakeProvider(({ data }) => {
        const req = (data as { candidates: Array<{ candidate: number }> })
          .candidates;
        assert.equal(req.length, 1);
        return {
          entries: [
            baseMeaning({
              candidate: 1,
              partOfSpeech: "noun",
              gloss: "written account",
              example: "Keep a written record daily.",
              spanishMeaning: "registro",
              spanishOriginal: "Tuvieron que grabar el registro.",
              spanishExample: "Mantén un registro escrito diario.",
            }),
          ],
        };
      }),
    },
  );
  assert.equal(legacyResumed.cards.length, 2);
  assert.equal(legacyResumed.cards[0].id, legacyCard.id);
  assert.equal(legacyResumed.cards[0].generationCandidateKey, "s1:record");
  assert.equal(legacyResumed.cards[0].translation, "grabar (histórico)");
  assert.equal(legacyResumed.cards[1].evidence.targetOffset, 23);

  // Cross-deck destination dedup skips the already-present verb sense while adding the noun sense.
  const appended = await generateDeck(
    baseDeckInput(passage, 2),
    async () => {},
    new AbortController().signal,
    {
      plan,
      destinationCards: [firstCard],
      skipAudio: true,
      languageModel: initialProvider,
    },
  );
  assert.equal(appended.cards.length, 1);
  assert.equal(appended.cards[0].translation, "registro");
});
