import type { ImageAsset, VisualDirection } from "../contracts.ts";
import type {
  ImageGenerationProvider,
  ImageSearchProvider,
  VisionProvider,
} from "../providers.ts";
import {
  CONCRETE_SEARCH_WORDS,
  sharesVisualSubject,
  type VisualStrategy,
} from "./lexicon.ts";
import {
  isApprovedVisualCompatible,
  scoreVisualCandidate,
  type VisualScore,
} from "./scoring.ts";

export async function searchVisualCandidates(
  direction: VisualDirection,
  options: {
    searches: ImageSearchProvider[];
    context?: { lemma?: string; gloss?: string };
    signal: AbortSignal;
    extraQueries?: string[];
  },
): Promise<{
  candidates: VisualScore[];
  rejectedCount: number;
  incomplete: boolean;
}> {
  const queries = [
    ...new Set(
      [
        ...(options.extraQueries ?? []),
        ...(direction.searchQueries ?? []),
        direction.searchQuery,
        ...direction.alternatives,
        ...(direction.visualStrategy === "search" &&
        options.context?.lemma &&
        (CONCRETE_SEARCH_WORDS.has(options.context.lemma.toLowerCase()) ||
          sharesVisualSubject(
            options.context.lemma,
            direction.targetConcept ?? direction.concept,
          ))
          ? [options.context.lemma]
          : []),
      ]
        .map((q) => q.trim())
        .filter(Boolean),
    ),
  ].slice(0, 4);

  const seenUrls = new Set<string>();
  const rawAssets: ImageAsset[] = [];
  let incomplete = false;

  for (const query of queries) {
    options.signal.throwIfAborted();
    const settled = await Promise.allSettled(
      options.searches.map((provider) =>
        provider.search(
          query,
          AbortSignal.any([options.signal, AbortSignal.timeout(9000)]),
        ),
      ),
    );
    for (const outcome of settled) {
      if (outcome.status === "rejected") {
        incomplete = true;
        continue;
      }
      for (const asset of outcome.value) {
        const dedupeKey = asset.imageUrl || asset.sourceUrl || asset.title;
        if (seenUrls.has(dedupeKey)) continue;
        seenUrls.add(dedupeKey);
        rawAssets.push(asset);
      }
    }
    const preliminary = rawAssets
      .map((asset) => scoreVisualCandidate(asset, direction, options.context))
      .filter((entry) => entry.score >= 3.5);
    if (preliminary.length >= 3) break;
  }

  const allScored = rawAssets.map((asset) =>
    scoreVisualCandidate(asset, direction, options.context),
  );
  const acceptable = allScored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  return {
    candidates: acceptable,
    rejectedCount: allScored.length - acceptable.length,
    incomplete,
  };
}

export type ResolveVisualResult =
  | {
      status: "attached";
      asset: ImageAsset;
      candidates: ImageAsset[];
      strategy: VisualStrategy;
      outcome: "retrieved" | "generated" | "reused" | "fallback_retrieved";
      avoidedGeneration: boolean;
      rejectedCount: number;
      cacheMs: number;
      searchMs: number;
      generateMs: number;
      reason: string;
    }
  | {
      status: "pending";
      candidates: ImageAsset[];
      strategy: "generate";
      outcome: "pending";
      avoidedGeneration: false;
      rejectedCount: number;
      cacheMs: number;
      searchMs: number;
      generateMs: number;
      reason: string;
    }
  | {
      status: "no-image";
      incomplete: boolean;
      candidates: ImageAsset[];
      strategy: VisualStrategy;
      outcome: "omitted" | "rejected";
      avoidedGeneration: false;
      rejectedCount: number;
      cacheMs: number;
      searchMs: number;
      generateMs: number;
      reason: string;
    };

export interface ResolveVisualOptions {
  approvedForSense?: ImageAsset;
  manual?: ImageAsset;
  search?: ImageSearchProvider;
  searches?: ImageSearchProvider[];
  generator?: ImageGenerationProvider;
  vision?: VisionProvider;
  context?: { lemma?: string; gloss?: string };
  approve?: (asset: ImageAsset, direction: VisualDirection) => Promise<boolean>;
  persistRetrieved?: (asset: ImageAsset) => Promise<ImageAsset | undefined>;
  signal: AbortSignal;
}

async function resolveGeneratedStrategy(
  direction: VisualDirection,
  options: ResolveVisualOptions,
  providers: ImageSearchProvider[],
  cacheMs: number,
): Promise<ResolveVisualResult> {
  const generator = options.generator;
  let rejectedCount = 0;
  let searchMs = 0;
  let generateMs = 0;
  let candidates: ImageAsset[] = [];
  let generatorFailureReason = "";

  if (
    generator?.billingMode === "local" ||
    generator?.billingMode === "free-tier"
  ) {
    const genStart = performance.now();
    options.signal.throwIfAborted();
    try {
      const generated = await generator.generate(direction, options.signal);
      const strictGenerated = {
        ...generated,
        source: "generated" as const,
        originKind: "generated" as const,
      };
      const ok = options.approve
        ? await options.approve(strictGenerated, direction)
        : options.vision
          ? (
              await options.vision.assess(
                strictGenerated,
                direction,
                options.signal,
              )
            ).relevant
          : true;
      generateMs = Math.round(performance.now() - genStart);
      if (ok) {
        return {
          status: "attached",
          asset: strictGenerated,
          candidates: [strictGenerated],
          strategy: "generate",
          outcome: "generated",
          avoidedGeneration: false,
          rejectedCount: 0,
          cacheMs,
          searchMs: 0,
          generateMs,
          reason: "Ilustración didáctica generada por proveedor autorizado.",
        };
      }
      rejectedCount += 1;
      generatorFailureReason =
        "La ilustración generada no superó la comprobación de relevancia.";
    } catch (err) {
      options.signal.throwIfAborted();
      generateMs = Math.round(performance.now() - genStart);
      generatorFailureReason =
        err instanceof Error
          ? err.message
          : "Falló la generación visual autorizada.";
    }
  } else {
    generatorFailureReason =
      "Sin generador IA visual configurado o autorizado sin facturación.";
  }

  // Reusable images for abstract senses require an independent visual review.
  if (providers.length && (options.approve || options.vision)) {
    const fbStart = performance.now();
    const searchOut = await searchVisualCandidates(direction, {
      searches: providers,
      context: options.context,
      signal: options.signal,
    });
    searchMs = Math.round(performance.now() - fbStart);
    rejectedCount += searchOut.rejectedCount;
    candidates = searchOut.candidates.map((item) => item.asset).slice(0, 6);

    const eligible = searchOut.candidates.filter((item) => item.score >= 4.5);
    for (const candidate of eligible.slice(0, 3)) {
      options.signal.throwIfAborted();
      if (candidate.asset.source === "generated") continue;
      if (options.approve) {
        if (await options.approve(candidate.asset, direction)) {
          return {
            status: "attached",
            asset: {
              ...candidate.asset,
              originKind: "retrieved",
              isSemanticFallback: true,
            },
            candidates,
            strategy: "generate",
            outcome: "fallback_retrieved",
            avoidedGeneration: false,
            rejectedCount,
            cacheMs,
            searchMs,
            generateMs,
            reason:
              "Recurso semántico de internet verificado como respaldo (no generado por IA).",
          };
        }
        rejectedCount += 1;
        continue;
      }
      if (options.vision) {
        try {
          const verdict = await options.vision.assess(
            candidate.asset,
            direction,
            options.signal,
          );
          if (verdict.relevant) {
            return {
              status: "attached",
              asset: {
                ...candidate.asset,
                originKind: "retrieved",
                isSemanticFallback: true,
              },
              candidates,
              strategy: "generate",
              outcome: "fallback_retrieved",
              avoidedGeneration: false,
              rejectedCount,
              cacheMs,
              searchMs,
              generateMs,
              reason:
                "Recurso semántico de internet validado por visión como respaldo (no generado por IA).",
            };
          }
          rejectedCount += 1;
        } catch {
          // Non-fatal vision error falls through to pending strategy state.
        }
      } else {
        rejectedCount += 1;
      }
    }
  }

  return {
    status: "pending",
    candidates,
    strategy: "generate",
    outcome: "pending",
    avoidedGeneration: false,
    rejectedCount,
    cacheMs,
    searchMs,
    generateMs,
    reason: generatorFailureReason,
  };
}

async function resolveSearchStrategy(
  direction: VisualDirection,
  options: ResolveVisualOptions,
  providers: ImageSearchProvider[],
  cacheMs: number,
): Promise<ResolveVisualResult> {
  let rejectedCount = 0;
  let searchMs = 0;
  let incomplete = false;
  let candidates: ImageAsset[] = [];

  if (providers.length) {
    const searchStart = performance.now();
    const searchOut = await searchVisualCandidates(direction, {
      searches: providers,
      context: options.context,
      signal: options.signal,
    });
    searchMs = Math.round(performance.now() - searchStart);
    incomplete = searchOut.incomplete;
    rejectedCount += searchOut.rejectedCount;
    candidates = searchOut.candidates.map((item) => item.asset).slice(0, 6);

    const eligible = searchOut.candidates.filter((item) => item.score >= 3.5);
    async function attach(
      asset: ImageAsset,
      reason: string,
    ): Promise<ResolveVisualResult | undefined> {
      const persisted = options.persistRetrieved
        ? await options.persistRetrieved(asset).catch(() => undefined)
        : asset;
      if (!persisted) {
        incomplete = true;
        return;
      }
      return {
        status: "attached",
        asset: { ...persisted, originKind: "retrieved" },
        candidates,
        strategy: "search",
        outcome: "retrieved",
        avoidedGeneration: false,
        rejectedCount,
        cacheMs,
        searchMs,
        generateMs: 0,
        reason,
      };
    }

    for (const candidate of eligible.slice(0, 3)) {
      options.signal.throwIfAborted();
      if (options.approve) {
        if (await options.approve(candidate.asset, direction)) {
          const selected = await attach(
            candidate.asset,
            "Imagen recuperada desde fuente autorizada.",
          );
          if (selected) return selected;
        }
        rejectedCount += 1;
        continue;
      }
      if (options.vision) {
        try {
          const verdict = await options.vision.assess(
            candidate.asset,
            direction,
            options.signal,
          );
          if (verdict.relevant) {
            const selected = await attach(
              candidate.asset,
              "Imagen recuperada y validada por visión.",
            );
            if (selected) return selected;
          }
          rejectedCount += 1;
        } catch {
          // Non-fatal vision error falls through to pending strategy state.
        }
      } else {
        const minScore = direction.suitability === "optional" ? 5.0 : 4.2;
        const minTokens = direction.suitability === "optional" ? 2 : 1;
        if (
          candidate.titleMatches >= 1 &&
          candidate.score >= minScore &&
          candidate.matchedTokens.length >= minTokens
        ) {
          const selected = await attach(
            candidate.asset,
            "Imagen recuperada desde fuente autorizada.",
          );
          if (selected) return selected;
        }
        rejectedCount += 1;
      }
    }
  }

  return {
    status: "no-image",
    incomplete,
    candidates,
    strategy: "search",
    outcome: "rejected",
    avoidedGeneration: false,
    rejectedCount,
    cacheMs,
    searchMs,
    generateMs: 0,
    reason:
      rejectedCount > 0
        ? "Candidatas descartadas por no representar fielmente el concepto."
        : "No se encontraron coincidencias válidas en las fuentes de búsqueda.",
  };
}

export async function resolveVisual(
  direction: VisualDirection,
  options: ResolveVisualOptions,
): Promise<ResolveVisualResult> {
  const strategy: VisualStrategy =
    direction.suitability === "omit" || direction.visualStrategy === "none"
      ? "none"
      : (direction.visualStrategy ?? "search");

  if (options.manual) {
    return {
      status: "attached",
      asset: { ...options.manual, originKind: "manual" },
      candidates: [options.manual],
      strategy,
      outcome: "retrieved",
      avoidedGeneration: false,
      rejectedCount: 0,
      cacheMs: 0,
      searchMs: 0,
      generateMs: 0,
      reason: "Imagen subida o elegida manualmente por el usuario.",
    };
  }

  if (strategy === "none") {
    return {
      status: "no-image",
      incomplete: false,
      candidates: [],
      strategy: "none",
      outcome: "omitted",
      avoidedGeneration: false,
      rejectedCount: 0,
      cacheMs: 0,
      searchMs: 0,
      generateMs: 0,
      reason: direction.reasoning || "Estrategia none: sin imagen necesaria.",
    };
  }

  const cacheStart = performance.now();
  if (
    options.approvedForSense &&
    !(strategy === "generate" && options.approvedForSense.isSemanticFallback) &&
    isApprovedVisualCompatible(options.approvedForSense, direction)
  ) {
    return {
      status: "attached",
      asset: { ...options.approvedForSense, originKind: "reused" },
      candidates: [options.approvedForSense],
      strategy,
      outcome: "reused",
      avoidedGeneration: strategy === "generate",
      rejectedCount: 0,
      cacheMs: Math.round(performance.now() - cacheStart),
      searchMs: 0,
      generateMs: 0,
      reason:
        "Imagen reutilizada desde caché aprobada compatible con este sentido.",
    };
  }
  const cacheMs = Math.round(performance.now() - cacheStart);

  const providers = options.searches?.length
    ? options.searches
    : options.search
      ? [options.search]
      : [];

  if (strategy === "generate") {
    return resolveGeneratedStrategy(direction, options, providers, cacheMs);
  }
  return resolveSearchStrategy(direction, options, providers, cacheMs);
}
