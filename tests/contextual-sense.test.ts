import assert from "node:assert/strict";
import test from "node:test";
import {
  senseMatchingTranslation,
  sentenceWithoutTarget,
  spanishStem,
  translationDifference,
} from "../src/domain/contextual-sense.ts";
import {
  expandCompactSenses,
  type DictionaryStore,
} from "../src/domain/english-dictionary.ts";
import { loadCompressedDictionary } from "../src/storage/dictionary-seed.ts";
import { resolveTermFromTranslation } from "../src/workflow/contextual-lookup.ts";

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

test("Spanish stems survive conjugation and plurals", () => {
  assert.equal(spanishStem("soplar"), "sopl");
  assert.ok("soplaban".startsWith(spanishStem("soplar")));
  assert.ok("vientos".startsWith(spanishStem("viento")));
  assert.equal(spanishStem("Cubrír"), "cubr");
});

test("the sentence translation picks the sense the sentence uses", () => {
  const senses = [
    { meanings: ["arruinar", "cagar"] },
    { meanings: ["golpe"] },
    { meanings: ["soplar"] },
  ];
  assert.equal(
    senseMatchingTranslation(
      senses,
      "En verano soplaban vientos frescos y, en invierno, la nieve cubría el mundo.",
    ),
    2,
  );
  assert.equal(senseMatchingTranslation(senses, "Nadie dijo nada."), -1);
});

test("removing the target isolates its words in the translation", () => {
  const sentence =
    "Cool winds blew in summer, and in winter, snow covered the world.";
  const start = sentence.indexOf("blew");
  assert.equal(
    sentenceWithoutTarget(sentence, start, start + 4),
    "Cool winds in summer, and in winter, snow covered the world.",
  );
  assert.equal(
    translationDifference(
      "En verano soplaban vientos frescos y, en invierno, la nieve cubría el mundo.",
      "Vientos frescos en verano, y en invierno, la nieve cubría el mundo.",
    ),
    "soplaban",
  );
  assert.equal(
    translationDifference("Hola mundo", "Hola mundo"),
    undefined,
    "no difference means no reliable meaning",
  );
});

test("a double-tapped word gets its contextual sense and keeps the dictionary list", async () => {
  const quote =
    "Cool winds blew in summer, and in winter, snow covered the world.";
  const start = quote.indexOf("blew");
  const translations: Record<string, string> = {
    [quote]:
      "En verano soplaban vientos frescos y, en invierno, la nieve cubría el mundo.",
  };
  const result = await resolveTermFromTranslation(
    { form: "blew", quote, offset: 0, start, end: start + 4 },
    async (text) => translations[text] ?? "",
    await fileStore(),
  );
  assert.ok(result);
  assert.equal(result.resolution.source, "context");
  assert.match(result.resolution.meaning, /soplar/);
  assert.equal(result.resolution.lemma, "blow");
  assert.equal(
    result.resolution.translation,
    translations[quote],
    "the card keeps the real sentence translation",
  );
  assert.ok(
    result.resolution.dictionarySenses?.some((sense) =>
      /arruinar|cagar/.test(sense.meaning),
    ),
    "the previous dictionary sense moves to the dictionary list",
  );
});

test("without a matching sense, the translated words become the meaning", async () => {
  const quote = "The zorbleflux glimmered under the moon.";
  const start = quote.indexOf("glimmered");
  const translations: Record<string, string> = {
    [quote]: "El zorbleflux relucía bajo la luna.",
    "The zorbleflux under the moon.": "El zorbleflux bajo la luna.",
  };
  const result = await resolveTermFromTranslation(
    { form: "glimmered", quote, offset: 0, start, end: start + 9 },
    async (text) => translations[text] ?? "",
    { getMany: async () => new Map() },
  );
  assert.ok(result);
  assert.equal(result.resolution.meaning, "relucía");
  assert.equal(result.resolution.source, "context");
  assert.match(result.resolution.gloss, /as used in this sentence/);
});
