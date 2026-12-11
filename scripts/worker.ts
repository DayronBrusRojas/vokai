import { setTimeout as sleep } from "node:timers/promises";
import {
  claimJob,
  database,
  finishJob,
  getDeck,
  getApprovedVisual,
  saveApprovedVisual,
  touchJob,
} from "../src/storage/decks.ts";
import {
  generateDeck,
  safeGenerationMessage,
} from "../src/workflow/generate.ts";
import {
  claimAnalysis,
  getAnalysis,
  writeAnalysis,
} from "../src/storage/analysis.ts";
import { analyzeUrl, emptyAnalysis } from "../src/workflow/analyze.ts";

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
console.log("Vokai worker listo");
try {
  while (!controller.signal.aborted) {
    const job = await claimJob();
    if (!job) {
      const analysis = await claimAnalysis();
      if (analysis) {
        const timeout = AbortSignal.timeout(5 * 60_000);
        try {
          const result = await analyzeUrl(
            analysis.url,
            analysis.level,
            (stage) => writeAnalysis(analysis, stage),
            AbortSignal.any([controller.signal, timeout]),
          );
          await writeAnalysis(analysis, "done", result);
          console.log(
            JSON.stringify({
              status: "analysis_done",
              state: result.state,
              timings: result.timings,
              candidates: result.candidates.length,
            }),
          );
        } catch {
          if (!controller.signal.aborted) {
            await writeAnalysis(
              analysis,
              "done",
              emptyAnalysis(
                timeout.aborted ? "TIMEOUT" : "UNCERTAIN_EXTRACTION",
                ["El análisis se interrumpió. Puedes volver a intentarlo."],
              ),
            );
          }
        }
        continue;
      }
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
          analysis: job.input.analysisId
            ? (await getAnalysis(job.ownerId, job.input.analysisId))?.result
            : undefined,
          destinationCards: job.targetDeckId
            ? (await getDeck(job.ownerId, job.targetDeckId))?.cards
            : undefined,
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
