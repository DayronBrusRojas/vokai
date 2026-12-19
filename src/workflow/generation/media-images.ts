import {
  classifyMediaError,
  isCardMediaDue,
  mediaBackoffMs,
  sanitizeMediaError,
  type VisualMetrics,
} from "../../domain/decks.ts";
import { resolveVisual } from "../../domain/visuals.ts";
import { getImageSearchProviders } from "../../providers/registry.ts";
import { cacheImage, persistRetrievedImage } from "../../storage/media.ts";
import type { MediaBatch } from "./contracts.ts";

export async function completeImages({
  pending,
  hooks,
  signal,
  metrics,
  mediaWork,
  elapsed,
  markResource,
  visualMetrics,
  reportImages,
  now,
  mediaMaxAttempts,
}: MediaBatch & {
  visualMetrics: VisualMetrics;
  reportImages: () => Promise<void>;
}) {
  // Stage: Hybrid conceptual images for this batch (cache -> strategy search/generate -> fallback/pending)
  const queries = visualMetrics.queries!;
  const searchProviders = (hooks?.searches ?? getImageSearchProviders()).map(
    (provider) => ({
      ...provider,
      async search(query: string, signal: AbortSignal) {
        queries.requests++;
        try {
          const assets = await provider.search(query, signal);
          queries.candidates += assets.length;
          return assets;
        } catch (error) {
          if (signal.aborted) queries.timeouts++;
          else queries.providerErrors++;
          throw error;
        }
      },
    }),
  );
  for (const card of pending) {
    if (!isCardMediaDue(card, "image", now)) continue;
    signal.throwIfAborted();
    const prevRecovery = card.mediaCheckpoint?.imageRecovery;
    const prevAttempts = prevRecovery?.attempts ?? 0;
    const maxAttempts = prevRecovery?.maxAttempts ?? mediaMaxAttempts;

    if (
      !card.visual ||
      card.visual.visualStrategy === "none" ||
      card.visual.suitability === "omit"
    ) {
      card.imageStatus = "omitted";
      card.imageResolution = {
        strategy: "none",
        outcome: "omitted",
        cacheHit: false,
        avoidedGeneration: false,
        reason:
          card.visual?.reasoning ||
          "Concepto abstracto gramatical sin imagen necesaria.",
        durationMs: 0,
      };
      card.mediaCheckpoint = {
        audio: card.mediaCheckpoint?.audio ?? false,
        ...card.mediaCheckpoint,
        image: true,
        imageRecovery: { state: "omitted", attempts: prevAttempts },
      };
      await markResource(card, "image");
      continue;
    }
    const imgStart = performance.now();
    const reused = hooks?.getApprovedVisual
      ? await hooks.getApprovedVisual(card.senseId).catch(() => undefined)
      : undefined;
    const billing = hooks?.imageGenerator?.billingMode;
    const action =
      card.visual.visualStrategy === "search"
        ? "searching"
        : billing === "local" || billing === "free-tier"
          ? "generating"
          : undefined;
    if (action && !reused) {
      mediaWork.image = { cardId: card.id, action };
      await reportImages();
    }
    const visualSignal = AbortSignal.any([signal, AbortSignal.timeout(24_000)]);
    let resolutionError: unknown;
    let cacheFailed = false;
    const visual = await resolveVisual(card.visual, {
      approvedForSense: reused,
      searches: searchProviders,
      generator: hooks?.imageGenerator,
      vision: hooks?.vision,
      context: { lemma: card.lemma, gloss: card.gloss },
      async persistRetrieved(asset) {
        const persisted = await persistRetrievedImage(
          asset,
          visualSignal,
        ).catch((error) => {
          resolutionError = error;
          return undefined;
        });
        if (!persisted) queries.downloadErrors++;
        return persisted;
      },
      signal: visualSignal,
    }).catch((error) => {
      signal.throwIfAborted();
      resolutionError = error;
      return {
        status:
          card.visual?.visualStrategy === "generate"
            ? ("pending" as const)
            : ("no-image" as const),
        incomplete: true,
        candidates: [],
        strategy: card.visual?.visualStrategy ?? ("search" as const),
        outcome:
          card.visual?.visualStrategy === "generate"
            ? ("pending" as const)
            : ("rejected" as const),
        avoidedGeneration: false as const,
        rejectedCount: 0,
        cacheMs: 0,
        searchMs: 0,
        generateMs: 0,
        reason:
          "No se pudo completar la resolución visual dentro del límite de tiempo.",
      };
    });
    queries.rejected += visual.rejectedCount;

    visualMetrics.cacheMs += visual.cacheMs;
    visualMetrics.searchMs += visual.searchMs;
    visualMetrics.generateMs += visual.generateMs;
    visualMetrics.imagesRejected += visual.rejectedCount;

    card.visualCandidates = visual.candidates.slice(0, 6);
    const stepDurationMs = Math.round(performance.now() - imgStart);
    if (visual.status === "attached") {
      const assetKey =
        visual.asset.assetKey ||
        (await cacheImage(visual.asset, signal).catch(() => undefined));
      if (assetKey) {
        const attached = { ...visual.asset, assetKey };
        card.image = attached;
        card.imageStatus = "attached";
        card.imageResolution = {
          strategy: visual.strategy,
          outcome: visual.outcome,
          cacheHit: visual.outcome === "reused",
          avoidedGeneration: visual.avoidedGeneration,
          reason: visual.reason,
          durationMs: stepDurationMs,
        };
        metrics.imagesFound += 1;
        metrics.timeToFirstImageMs ??= elapsed();
        if (visual.outcome === "generated") {
          visualMetrics.imagesGenerated += 1;
        } else if (visual.outcome === "reused") {
          visualMetrics.imagesReused += 1;
          if (visual.avoidedGeneration) {
            visualMetrics.cacheAvoidedGenerations += 1;
          }
        } else {
          visualMetrics.imagesRetrieved += 1;
        }
        if (visual.outcome !== "reused" && hooks?.saveApprovedVisual) {
          await hooks
            .saveApprovedVisual(card.senseId, attached)
            .catch(() => {});
        }
      } else {
        card.imageStatus =
          visual.strategy === "generate" ? "pending" : "unavailable";
        card.imageResolution = {
          strategy: visual.strategy,
          outcome: visual.strategy === "generate" ? "pending" : "rejected",
          cacheHit: false,
          avoidedGeneration: false,
          reason:
            "La imagen candidata no pudo descargarse ni validarse en caché local.",
          durationMs: stepDurationMs,
        };
        if (card.imageStatus === "pending") {
          visualMetrics.imagesPending += 1;
        } else {
          visualMetrics.imagesRejected += 1;
        }
        cacheFailed = true;
      }
    } else if (visual.status === "pending") {
      card.imageStatus = "pending";
      card.imageResolution = {
        strategy: "generate",
        outcome: "pending",
        cacheHit: false,
        avoidedGeneration: false,
        reason: visual.reason,
        durationMs: stepDurationMs,
      };
      visualMetrics.imagesPending += 1;
    } else {
      card.imageStatus = "unavailable";
      card.imageResolution = {
        strategy: visual.strategy,
        outcome: "rejected",
        cacheHit: false,
        avoidedGeneration: false,
        reason: visual.reason,
        durationMs: stepDurationMs,
      };
    }
    const checkpointBase = {
      audio: card.mediaCheckpoint?.audio ?? false,
      ...card.mediaCheckpoint,
    };
    const isRecoverableFailure =
      cacheFailed ||
      visual.status === "pending" ||
      (visual.status === "no-image" && visual.incomplete);
    if (card.imageStatus === "attached") {
      card.mediaCheckpoint = {
        ...checkpointBase,
        image: true,
        imageRecovery: { state: "available", attempts: prevAttempts },
      };
    } else if (isRecoverableFailure) {
      const attempts = prevAttempts + 1;
      const errorKind = resolutionError
        ? classifyMediaError(resolutionError)
        : "temporary";
      const message = sanitizeMediaError(
        resolutionError,
        card.imageResolution?.reason ??
          "No se pudo resolver la imagen temporalmente.",
      );
      if (errorKind === "permanent") {
        card.mediaCheckpoint = {
          ...checkpointBase,
          image: true,
          imageRecovery: {
            state: "permanent_failure",
            attempts,
            maxAttempts,
            lastErrorKind: "permanent",
            lastError: message,
          },
        };
      } else if (attempts >= maxAttempts) {
        card.mediaCheckpoint = {
          ...checkpointBase,
          image: true,
          imageRecovery: {
            state: "exhausted",
            attempts,
            maxAttempts,
            lastErrorKind: "temporary",
            lastError: message,
          },
        };
      } else {
        card.mediaCheckpoint = {
          ...checkpointBase,
          image: false,
          imageRecovery: {
            state: "retryable_failure",
            attempts,
            maxAttempts,
            nextRetryAt: new Date(now + mediaBackoffMs(attempts)).toISOString(),
            lastErrorKind: "temporary",
            lastError: message,
          },
        };
      }
    } else {
      // Clean search completion with no valid match (e.g., optional visual): terminal, not a failure.
      card.mediaCheckpoint = {
        audio: checkpointBase.audio,
        ...(checkpointBase.audioRecovery
          ? { audioRecovery: checkpointBase.audioRecovery }
          : {}),
        image: true,
      };
    }
    metrics.imageMs = (metrics.imageMs ?? 0) + stepDurationMs;
    await markResource(card, "image");
  }
}
