import { readFile } from "node:fs/promises";
import {
  loadLanguageCases,
  replayLanguageBenchmark,
  validatePilotReferences,
  responseSchema,
} from "./language.ts";

const args = process.argv.slice(2);
const validateOnly = args.includes("--validate");
const responsePath = args.find((arg) => !arg.startsWith("--"));
const cases = await loadLanguageCases();
const references = await validatePilotReferences(cases);
const responses = responsePath
  ? (await readFile(responsePath, "utf8"))
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => responseSchema.parse(JSON.parse(line)))
  : cases.map((item) => item.fixture);
const report = validateOnly ? null : replayLanguageBenchmark(cases, responses);
const summary = {
  mode: validateOnly
    ? "offline-validation"
    : responsePath
      ? "offline-response-replay"
      : "offline-fixture-replay",
  version: "language-2026.1",
  provenance: {
    original: cases.filter((item) => item.source === "original").length,
    reusedPilotDev: references.checked,
    pilotSplitRead: references.source,
  },
  cases: cases.length,
  ...(report
    ? {
        responseCount: report.responseCount,
        coverage: report.coverage,
        deterministic: report.deterministic,
        heuristic: report.heuristic,
        repeatedOccurrences: report.repeatedOccurrences,
        humanReviewRequired: report.humanReviewRequired,
      }
    : {}),
};
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
