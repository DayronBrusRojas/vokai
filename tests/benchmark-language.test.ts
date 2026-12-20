import assert from "node:assert/strict";
import test from "node:test";
import {
  languageInput,
  loadLanguageCases,
  replayLanguageBenchmark,
  validatePilotReferences,
} from "../evals/benchmark/language.ts";

test("versioned language benchmark loads only explicit pilot dev references", async () => {
  const cases = await loadLanguageCases();
  assert.equal(cases.length, 16);
  const reused = await validatePilotReferences(cases);
  assert.equal(reused.checked, 5);
  assert.equal(cases.filter((item) => item.source === "original").length, 11);
  assert.ok(cases.every((item) => item.expected.humanReview.length > 0));
});

test("fixture replay separates deterministic checks, heuristic flags, and human review", async () => {
  const cases = await loadLanguageCases();
  const report = replayLanguageBenchmark(
    cases,
    cases.map((item) => item.fixture),
  );
  assert.equal(report.cases, 16);
  assert.equal(report.responseCount, 16);
  assert.equal(report.humanReviewRequired, 16);
  assert.equal(report.deterministic.rate, 1);
  assert.equal(report.repeatedOccurrences.expected, 4);
  assert.equal(report.repeatedOccurrences.matched, 4);
  assert.equal(report.repeatedOccurrences.omitted, 0);
  assert.equal(report.repeatedOccurrences.wrongInputAssociation, 0);
  assert.equal(report.repeatedOccurrences.wrongMeaningAssociation, 0);
});

test("occurrence metric distinguishes omission, wrong input location, and sense association", async () => {
  const cases = (await loadLanguageCases()).filter(
    (item) => item.id === "lang-repeated-01",
  );
  const response = {
    ...cases[0]!.fixture,
    targetOccurrences: [
      { start: 4, end: 9, meaning: "lamp" },
      { start: 4, end: 9, meaning: "heavy" },
    ],
  };
  const report = replayLanguageBenchmark(cases, [response]);
  assert.equal(report.repeatedOccurrences.expected, 2);
  assert.equal(report.repeatedOccurrences.matched, 1);
  assert.equal(report.repeatedOccurrences.omitted, 0);
  assert.equal(report.repeatedOccurrences.wrongInputAssociation, 1);
  assert.equal(report.repeatedOccurrences.inputAssociationErrorRate, 0.5);
});

test("meaning association error requires a correctly located occurrence", async () => {
  const cases = (await loadLanguageCases()).filter(
    (item) => item.id === "lang-repeated-01",
  );
  const response = {
    ...cases[0]!.fixture,
    targetOccurrences: [
      { start: 4, end: 9, meaning: "lamp" },
      { start: 26, end: 31, meaning: "heavy" },
    ],
  };
  const report = replayLanguageBenchmark(cases, [response]);
  assert.equal(report.repeatedOccurrences.matched, 2);
  assert.equal(report.repeatedOccurrences.wrongMeaningAssociation, 1);
  assert.equal(report.repeatedOccurrences.meaningAssociationErrorRate, 0.5);
});

test("replay rejects missing and duplicate fixture responses", async () => {
  const cases = (await loadLanguageCases()).slice(0, 1);
  assert.throws(() => replayLanguageBenchmark(cases, []), /missing response/);
  assert.throws(
    () =>
      replayLanguageBenchmark(cases, [cases[0]!.fixture, cases[0]!.fixture]),
    /duplicate response/,
  );
});

test("inputs withhold answers and unordered repeated forms do not mask mismatches", async () => {
  const c = (await loadLanguageCases()).find(
    (c) => c.id === "lang-repeated-01",
  )!;
  const input = languageInput(c);
  assert.deepEqual(Object.keys(input.spans![0]).sort(), ["end", "start"]);
  assert.equal("fixture" in input || "expected" in input, false);
  const targets = c.fixture.targetOccurrences!;
  const run = (targetOccurrences: typeof targets) =>
    replayLanguageBenchmark([c], [{ caseId: c.id, targetOccurrences }]);
  assert.equal(run(targets.slice(0, 1)).repeatedOccurrences.omitted, 1);
  const inverted = run(
    [...targets].reverse().map((t) => ({ ...t, meaning: "?" })),
  );
  assert.equal(inverted.repeatedOccurrences.wrongMeaningAssociation, 2);
  assert.equal(inverted.heuristic.pass, 0);
  assert.throws(() => run([{ start: 0.5, end: 4 }]));
  assert.equal(
    replayLanguageBenchmark([c], [{ ...c.fixture, rejected: true }]).coverage
      .rejected,
    1,
  );
});
