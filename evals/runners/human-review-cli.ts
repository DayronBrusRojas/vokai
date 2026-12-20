import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { importHumanReview, summarizeHumanReview } from "./human-review.ts";

const [exportArg, keyArg, outputArg] = process.argv.slice(2);
if (!exportArg || !keyArg || !outputArg) {
  throw new Error(
    "Usage: node --experimental-strip-types evals/runners/human-review-cli.ts <private-export.json> <private-key.json> <new-private-output.json>",
  );
}

const exportPath = resolve(exportArg);
const keyPath = resolve(keyArg);
const outputPath = resolve(outputArg);
if (exportPath === outputPath || keyPath === outputPath)
  throw new Error("Output must be a separate new file");
const [rawExport, rawKey] = await Promise.all([
  readFile(exportPath, "utf8").then((value) => JSON.parse(value) as unknown),
  readFile(keyPath, "utf8").then((value) => JSON.parse(value) as unknown),
]);
const imported = importHumanReview(rawExport, rawKey);
const result = { imported, summary: summarizeHumanReview(imported) };
await writeFile(outputPath, JSON.stringify(result, null, 2) + "\n", {
  encoding: "utf8",
  flag: "wx",
});
console.log(
  JSON.stringify({
    saved: outputPath,
    expectedReviews: imported.expectedReviews,
    receivedReviews: imported.receivedReviews,
    unmatchedReviews: imported.unmatchedReviews,
    partialReviews: imported.partialReviews,
    untouchedReviews: imported.untouchedReviews,
    completeReviews: result.summary.coverage.complete,
    groups: result.summary.groups.length,
  }),
);
