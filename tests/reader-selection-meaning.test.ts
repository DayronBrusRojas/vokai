import assert from "node:assert/strict";
import test from "node:test";
import { mediaResponse, parseRange } from "../src/http/media-response.ts";
import {
  locateFragment,
  selectionContext,
} from "../src/modules/selection-meaning/policy.ts";

const paragraph =
  "The enemy charged at dawn. Their spears forced them far back toward the river. Nobody ran.";

test("selectionContext keeps the sentence around a partial selection", () => {
  const start = paragraph.indexOf("far back");
  const context = selectionContext(paragraph, start, start + "far back".length);
  assert.ok(context);
  assert.equal(
    context.sentence,
    "Their spears forced them far back toward the river.",
  );
  assert.equal(context.sentence.slice(context.start, context.end), "far back");
  assert.equal(context.whole, false);
});

test("selectionContext treats a full sentence as a whole translation", () => {
  const sentence = "Their spears forced them far back toward the river.";
  const start = paragraph.indexOf(sentence);
  const context = selectionContext(
    paragraph,
    start,
    start + sentence.length - 1,
  );
  assert.equal(context?.whole, true);
  assert.equal(selectionContext(paragraph, 5, 5), undefined);
});

test("locateFragment finds the Spanish words ignoring case and accents", () => {
  const translation =
    "Sus lanzas los obligaron a retroceder muy atrás, hacia el río.";
  const range = locateFragment(translation, "Muy atras");
  assert.ok(range);
  assert.equal(translation.slice(...range), "muy atrás");
  assert.equal(locateFragment(translation, "lejos"), undefined);
});

test("locateFragment falls back to the content words both renderings share", () => {
  const sentence =
    "Fue meticuloso cuando diseñó planes, y valiente en la batalla real.";
  const range = locateFragment(sentence, "elaboración de planes");
  assert.ok(range);
  assert.equal(sentence.slice(...range), "planes");
  assert.equal(locateFragment(sentence, "de la"), undefined);
});

test("parseRange answers the byte ranges WebKit requests for audio", () => {
  assert.deepEqual(parseRange("bytes=0-1", 100), [0, 1]);
  assert.deepEqual(parseRange("bytes=10-", 100), [10, 99]);
  assert.deepEqual(parseRange("bytes=-20", 100), [80, 99]);
  assert.deepEqual(parseRange("bytes=50-500", 100), [50, 99]);
  assert.equal(parseRange("bytes=200-", 100), "invalid");
  assert.equal(parseRange(null, 100), undefined);
  assert.equal(parseRange("bytes=0-1,4-5", 100), undefined);
});

test("mediaResponse returns 206 with length and range headers", async () => {
  const media = { data: new Uint8Array([1, 2, 3, 4, 5]), type: "audio/wav" };
  const partial = mediaResponse(
    new Request("https://vokai.test/a", { headers: { Range: "bytes=1-2" } }),
    media,
  );
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("content-range"), "bytes 1-2/5");
  assert.equal(partial.headers.get("content-length"), "2");
  assert.deepEqual([...new Uint8Array(await partial.arrayBuffer())], [2, 3]);

  const full = mediaResponse(new Request("https://vokai.test/a"), media);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("accept-ranges"), "bytes");
  assert.equal(full.headers.get("content-length"), "5");
});
