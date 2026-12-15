import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDictionaryPreparedEntry,
  candidateLemmas,
  expandCompactSenses,
  resolveWordInContext,
  type DictionaryStore,
} from "../src/domain/english-dictionary.ts";
import { loadCompressedDictionary } from "../src/storage/dictionary-seed.ts";

async function fileStore(): Promise<DictionaryStore> {
  const raw = await loadCompressedDictionary();
  return {
    async getMany(headwords) {
      const map = new Map();
      for (const word of headwords) {
        const key = word.toLowerCase();
        if (raw[key]) map.set(key, expandCompactSenses(raw[key]));
      }
      return map;
    },
  };
}

test("candidateLemmas resolves irregular verbs, irregular plurals, and regular inflections", () => {
  const took = candidateLemmas("took").map((c) => c.lemma);
  assert.ok(took.includes("take"));

  const wolves = candidateLemmas("wolves").map((c) => c.lemma);
  assert.ok(wolves.includes("wolf"));

  const running = candidateLemmas("running").map((c) => c.lemma);
  assert.ok(running.includes("run"));

  const hurried = candidateLemmas("hurried").map((c) => c.lemma);
  assert.ok(hurried.includes("hurry"));

  const quietly = candidateLemmas("quietly").map((c) => c.lemma);
  assert.ok(quietly.includes("quiet"));
});

test("contextual dictionary disambiguates heteronyms and polysemy using sentence context", async () => {
  const store = await fileStore();

  // "tear" as noun (drop from eye)
  const eyeSentence = "A single tear rolled down from her eyes.";
  const eyeStart = eyeSentence.indexOf("tear");
  const eyeResult = await resolveWordInContext(
    {
      form: "tear",
      sentence: eyeSentence,
      targetStart: eyeStart,
      targetEnd: eyeStart + 4,
    },
    store,
  );
  assert.ok(eyeResult, "Expected dictionary resolution for tear (eye)");
  assert.equal(eyeResult.resolution.partOfSpeech, "noun");
  assert.match(eyeResult.resolution.meaning.toLowerCase(), /lágrima/);
  assert.ok(eyeResult.ipa, "Expected IPA from CMUdict");

  // "tear" as verb (rip)
  const ripSentence = "She tried to tear the paper in half.";
  const ripStart = ripSentence.indexOf("tear");
  const ripResult = await resolveWordInContext(
    {
      form: "tear",
      sentence: ripSentence,
      targetStart: ripStart,
      targetEnd: ripStart + 4,
    },
    store,
  );
  assert.ok(ripResult, "Expected dictionary resolution for tear (rip)");
  assert.equal(ripResult.resolution.partOfSpeech, "verb");
  assert.match(ripResult.resolution.meaning.toLowerCase(), /rasg|desgarr|romp/);
});

test("contextual dictionary suppresses niche domain jargon when context does not match", async () => {
  const store = await fileStore();
  const sentence = "He carried a very light bag up the stairs.";
  const start = sentence.indexOf("light");
  const result = await resolveWordInContext(
    {
      form: "light",
      sentence,
      targetStart: start,
      targetEnd: start + 5,
    },
    store,
  );
  assert.ok(result);
  assert.doesNotMatch(result.resolution.meaning.toLowerCase(), /con leche/);
});

test("contextual dictionary detects phrasal expressions and builds valid deck preparedEntry", async () => {
  const store = await fileStore();
  const sentence =
    "Even after failing twice, Elena never gave up on her dream.";
  const start = sentence.indexOf("gave");
  const result = await resolveWordInContext(
    {
      form: "gave",
      sentence,
      targetStart: start,
      targetEnd: start + 4,
    },
    store,
  );
  assert.ok(result);
  assert.equal(result.resolution.lemma, "give");
  assert.equal(result.resolution.expression, "gave up");

  // Clicking the full phrase resolves directly to the phrasal verb sense
  const phraseStart = sentence.indexOf("gave up");
  const phraseResult = await resolveWordInContext(
    {
      form: "gave up",
      sentence,
      targetStart: phraseStart,
      targetEnd: phraseStart + 7,
    },
    store,
  );
  assert.ok(phraseResult);
  assert.equal(phraseResult.resolution.lemma, "give up");
  assert.match(
    phraseResult.resolution.meaning.toLowerCase(),
    /rendir|abandon|desist/,
  );

  const prepared = buildDictionaryPreparedEntry({
    form: "gave up",
    quote: sentence,
    resolution: phraseResult.resolution,
  });
  assert.ok(prepared.example.includes("give up"));
  assert.notEqual(prepared.example.toLowerCase(), sentence.toLowerCase());
  assert.ok(prepared.spanishMeaning.length > 0);
});
