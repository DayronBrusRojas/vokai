import test from "node:test";
import assert from "node:assert/strict";
import { pronunciationList } from "../src/domain/pronunciation.ts";
import { resolveWordPhonetics } from "../src/domain/phonetics.ts";

test("pronunciation uses the written form and is independent of translation", () => {
  const list = pronunciationList("Blew");
  assert.equal(list.length, 1);
  assert.equal(list[0].ipa, "/ˈbluː/");
  assert.deepEqual(list, pronunciationList("blew"));
  assert.notDeepEqual(list, pronunciationList("blow"));
  assert.equal(pronunciationList("constructor").length, 1);
  for (const missing of [
    "hasOwnProperty",
    "__proto__",
    "a b",
    "read(2)",
    "/",
    "zzzzzzzzzzzz",
  ])
    assert.deepEqual(pronunciationList(missing), []);
});

test("the citation selects one of the reusable audio variants", () => {
  const read = pronunciationList("read");
  assert.equal(read.length, 2);
  assert.notEqual(read[0].audioUrl, read[1].audioUrl);
  assert.equal(
    read[0].ipa,
    resolveWordPhonetics({ word: "read", evidenceText: "I had read it." }).ipa,
  );
  assert.equal(
    read[1].ipa,
    resolveWordPhonetics({ word: "read", evidenceText: "I will read it." }).ipa,
  );
  assert.ok(read.every((v) => v.senseHint && v.spanishApprox));
});
