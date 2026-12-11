import { setTimeout as sleep } from "node:timers/promises";
import {
  claimJob,
  database,
  finishJob,
  getApprovedVisual,
  saveApprovedVisual,
  touchJob,
} from "../src/storage/decks.ts";
import {
  generateDeck,
  safeGenerationMessage,
} from "../src/workflow/generate.ts";

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
console.log("Vokai worker listo");
try {
  while (!controller.signal.aborted) {
    const job = await claimJob();
    if (!job) {
      await sleep(1000);
      continue;
    }
    const run = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      run.signal,
      AbortSignal.timeout(20 * 60_000),
    ]);
    const heartbeat = setInterval(() => {
      void touchJob(job).catch((error) => run.abort(error));
    }, 25_000);
    const started = performance.now();
    try {
      const result = await generateDeck(
        job.input,
        (stage, progress, cards, sourceUrl) =>
          touchJob(job, stage, progress, cards, sourceUrl),
        signal,
        {
          existingCards: job.existingCards,
          getApprovedVisual: (senseId) =>
            getApprovedVisual(job.ownerId, senseId),
          saveApprovedVisual: (senseId, asset) =>
            saveApprovedVisual(job.ownerId, senseId, asset),
        },
      );
      await finishJob(job, result);
      console.log(
        JSON.stringify({
          status: "completed",
          cards: result.cards.length,
          metrics: result.progress?.metrics,
          ms: Math.round(performance.now() - started),
        }),
      );
    } catch (error) {
      await finishJob(job, { error: safeGenerationMessage(error) });
      console.error(
        JSON.stringify({
          status: "error",
          kind: error instanceof Error ? error.name : "unknown",
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      clearInterval(heartbeat);
    }
  }
} finally {
  await database().end();
}
