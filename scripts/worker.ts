import { setTimeout as sleep } from "node:timers/promises";
import { writeFile } from "node:fs/promises";
import {
  claimJob,
  checkpointCardMedia,
  database,
  finishJob,
  getDeck,
  getApprovedVisual,
  saveApprovedVisual,
  saveGenerationPlan,
  pauseLeasedJob,
  requeueLeasedJob,
  touchJob,
  isTransientDeckStorageError,
} from "../src/storage/decks.ts";
import {
  generateDeck,
  safeGenerationMessage,
} from "../src/workflow/generate.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import { hasPreparedReadingPlan } from "../src/domain/decks.ts";
import { pilotLanguageModel } from "../src/agents/pilot.ts";
import {
  claimAnalysis,
  getAnalysis,
  requeueAnalysis,
  writeAnalysis,
} from "../src/storage/analysis.ts";
import { analyzeUrl, emptyAnalysis } from "../src/workflow/analyze.ts";
import { isUsable } from "../src/domain/document.ts";
import { getKnownReadingSenses } from "../src/storage/readings.ts";
import {
  prepareReaderAudio,
  prepareSavedTerms,
} from "../src/workflow/reader-preparation.ts";

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
console.log("Vokai worker listo");
const heartbeatPath = process.env.VOKAI_WORKER_HEARTBEAT_PATH;
async function writeHealth() {
  if (heartbeatPath) await writeFile(heartbeatPath, "");
}
await writeHealth();
const healthTimer = heartbeatPath
  ? setInterval(() => {
      void writeHealth().catch(() => {});
    }, 5000)
  : undefined;
const readerAudio = (async () => {
  while (!controller.signal.aborted) {
    const active = await prepareReaderAudio(
      AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]),
    ).catch(() => false);
    if (!active) await sleep(350);
  }
})();
try {
  while (!controller.signal.aborted) {
    const job = await claimJob();
    if (!job) {
      const analysis = await claimAnalysis();
      if (analysis) {
        const timeout = AbortSignal.timeout(10 * 60_000);
        try {
          const result = await analyzeUrl(
            analysis.url,
            analysis.level,
            (stage) => writeAnalysis(analysis, stage),
            AbortSignal.any([controller.signal, timeout]),
            await pilotLanguageModel(analysis.owner_id, {
              analysisId: analysis.id,
              operation:
                analysis.purpose === "reader"
                  ? "reading_import"
                  : "automatic_analysis",
            }).catch((error) => {
              if (
                analysis.purpose === "reader" &&
                error instanceof AgentFailure
              )
                return undefined;
              throw error;
            }),
            analysis.purpose,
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
          if (controller.signal.aborted) {
            await requeueAnalysis(analysis);
          } else {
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
      await prepareSavedTerms(
        AbortSignal.any([controller.signal, AbortSignal.timeout(28_000)]),
      ).catch(() => {});
      await sleep(1000);
      continue;
    }
    const run = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      run.signal,
      AbortSignal.timeout(
        Math.min(120, Math.max(20, Math.ceil(job.input.maxCards / 10) * 15)) *
          60_000,
      ),
    ]);
    const heartbeat = setInterval(() => {
      void touchJob(job).catch((error) => run.abort(error));
    }, 5_000);
    const started = performance.now();
    try {
      const languageModel = await pilotLanguageModel(job.ownerId, {
        jobId: job.id,
        operation: job.plan?.reading ? "reader_deck" : "automatic_deck",
      }).catch((error) => {
        if (
          error instanceof AgentFailure &&
          error.kind === "session" &&
          hasPreparedReadingPlan(job.plan)
        )
          return undefined;
        throw error;
      });
      let analysis = job.input.analysisId
        ? (await getAnalysis(job.ownerId, job.input.analysisId))?.result
        : undefined;
      let sourceAnalysisMs: number | undefined;
      if (
        !job.plan &&
        job.input.automaticSource &&
        job.input.source.kind === "url" &&
        !job.input.analysisId
      ) {
        if (!languageModel) throw new AgentFailure("session");
        const analysisStarted = performance.now();
        analysis = await analyzeUrl(
          job.input.source.url,
          job.input.level,
          (stage) =>
            touchJob(job, stage === "mining" ? "mining" : "extracting"),
          signal,
          languageModel,
          "deck",
          job.input.maxCards,
        );
        sourceAnalysisMs = Math.round(performance.now() - analysisStarted);
        if (!isUsable(analysis.state) || !analysis.candidates.length)
          throw new Error(
            "No pudimos preparar tarjetas con el texto de esa página. Puedes volver a intentarlo con el fragmento pegado.",
          );
      }
      const result = await generateDeck(
        job.input,
        (stage, progress, cards, sourceUrl) =>
          touchJob(job, stage, progress, cards, sourceUrl),
        signal,
        {
          languageModel,
          analysis,
          sourceAnalysisMs,
          destinationCards: job.targetDeckId
            ? (await getDeck(job.ownerId, job.targetDeckId))?.cards
            : undefined,
          existingCards: job.existingCards,
          knownReadingSenses: job.plan?.reading
            ? undefined
            : await getKnownReadingSenses(job.ownerId),
          previousMetrics: job.previousMetrics,
          retryCandidates: job.retryCandidates,
          plan: job.plan,
          savePlan: (plan) => saveGenerationPlan(job, plan),
          saveMedia: (stage, progress, card) =>
            checkpointCardMedia(job, stage, progress, card),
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
          provider: result.progress?.metrics?.providerId,
          metrics: result.progress?.metrics,
          ms: Math.round(performance.now() - started),
        }),
      );
    } catch (error) {
      const canRetryStorage = isTransientDeckStorageError(error);
      const message = canRetryStorage
        ? "Se interrumpió la conexión con la biblioteca. Reanuda desde las tarjetas guardadas."
        : safeGenerationMessage(error);
      if (
        canRetryStorage ||
        (error instanceof AgentFailure &&
          (error.kind === "quota" || error.kind === "session"))
      ) {
        await pauseLeasedJob(job, message);
      } else if (controller.signal.aborted) {
        await requeueLeasedJob(job);
      } else {
        await finishJob(job, { error: message });
      }
      console.error(
        JSON.stringify({
          status: "error",
          kind: error instanceof Error ? error.name : "unknown",
          message,
          location:
            error instanceof Error
              ? error.stack?.match(
                  /(?:src[\\/]\w+[\\/][\w-]+\.ts|worker\.ts):\d+:\d+/,
                )?.[0]
              : undefined,
        }),
      );
    } finally {
      clearInterval(heartbeat);
    }
  }
} finally {
  controller.abort();
  await readerAudio;
  clearInterval(healthTimer);
  await database().end();
}
