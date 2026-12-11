import type { ImageAsset, VisualDirection } from "./contracts.ts";
import type {
  ImageGenerationProvider,
  ImageSearchProvider,
  VisionProvider,
} from "./providers.ts";

export function sharesVisualSubject(lemma: string, text: string) {
  const subject = lemma.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  return (
    subject.length > 0 &&
    subject.every(
      (word) =>
        words.has(word) || words.has(word + "s") || words.has(word + "es"),
    )
  );
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "on",
  "at",
  "to",
  "for",
  "with",
  "by",
  "from",
  "into",
  "and",
  "or",
  "is",
  "are",
  "was",
  "were",
  "be",
  "image",
  "photo",
  "picture",
  "illustration",
  "drawing",
  "painting",
  "showing",
  "file",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "wikimedia",
  "commons",
  "person",
  "people",
  "someone",
  "something",
  "thing",
  "scene",
  "moment",
  "action",
  "filetype",
  "bitmap",
]);

const NOISE_AND_SAFETY_BLOCKLIST = [
  "mein kampf",
  "hitler",
  "nazi",
  "swastika",
  "nsfw",
  "porn",
  "erotic",
  "nude",
  "naked",
  "blow job",
  "sex",
  "book cover",
  "title page",
  "frontispiece",
  "coat of arms",
  "map of",
  "flag of",
  "signature of",
  "grave of",
  "tombstone",
  "barcode",
  "wikimedia logo",
  "exhaust pipe",
  "aspirator",
  "adidas",
  "sneaker",
  "sneaks",
  "plant",
  "botanical",
  "wildflower",
  "drawing of design",
  "drawing of a ",
  "geograph.org.uk",
  "diagram",
  "flowchart",
  "schematic",
  "infographic",
  "spiral of silence",
  "potw",
  "jwst",
  "hubble",
  "galaxy",
  "nebula",
  "thamzing",
  "panchen lama",
  "dalai lama",
  "struggle session",
  "cultural revolution",
];

function stemToken(token: string) {
  if (token.length <= 4) return token;
  const stripped = token.replace(
    /(ations?|tions?|ments?|ness|ings?|ers?|ed|es|s|ly|ate|ion)$/,
    "",
  );
  return stripped.length >= 4 ? stripped : token.slice(0, 4);
}

function extractTokens(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return [...new Set(matches.filter((word) => !STOP_WORDS.has(word)))];
}

export type VisualStrategy = "search" | "generate" | "none";
export type VisualOutcome =
  | "retrieved"
  | "generated"
  | "reused"
  | "pending"
  | "rejected"
  | "omitted"
  | "fallback_retrieved";

const CONCRETE_SEARCH_WORDS = new Set([
  "house",
  "street",
  "cat",
  "dog",
  "apple",
  "telescope",
  "sword",
  "door",
  "mountain",
  "gate",
  "hinge",
  "hinges",
  "rust",
  "rusted",
  "lantern",
  "scabbard",
  "map",
  "watchtower",
  "shelf",
  "shelves",
  "bridge",
  "forest",
  "river",
  "book",
  "key",
  "window",
  "castle",
  "fox",
  "bread",
  "doctor",
  "car",
  "train",
  "tree",
  "flower",
]);

const GENERATE_PRIORITY_WORDS = new Set([
  "keep",
  "kept",
  "hesitate",
  "hesitated",
  "whisper",
  "whispered",
  "struggle",
  "struggled",
  "overwhelmed",
  "regret",
  "give up",
  "gave up",
  "sneak",
  "snuck",
  "freedom",
  "accidentally",
  "peer",
  "peered",
  "peering",
  "refuse",
  "refusing",
]);

const FUNCTION_OMIT_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "if",
  "then",
  "than",
  "yet",
  "nor",
  "so",
  "because",
  "although",
  "though",
  "however",
  "therefore",
]);

export function classifyVisualStrategy(input: {
  lemma: string;
  partOfSpeech: string;
  gloss: string;
  concept?: string;
  llmStrategy?: VisualStrategy;
  confidence?: number;
  suitability?: "recommended" | "optional" | "omit";
}): {
  strategy: VisualStrategy;
  reasoning: string;
  confidence: number;
} {
  const lemmaLower = input.lemma.trim().toLowerCase();
  const posLower = input.partOfSpeech.trim().toLowerCase();
  const textSignal =
    `${lemmaLower} ${input.gloss} ${input.concept ?? ""}`.toLowerCase();

  if (
    FUNCTION_OMIT_WORDS.has(lemmaLower) ||
    input.suitability === "omit" ||
    input.llmStrategy === "none"
  ) {
    return {
      strategy: "none",
      reasoning:
        "Palabra puramente gramatical o sin utilidad visual pedagógica.",
      confidence: 0.9,
    };
  }

  if (GENERATE_PRIORITY_WORDS.has(lemmaLower)) {
    return {
      strategy: "generate",
      reasoning:
        "Acción, emoción, phrasal verb o relación abstracta que requiere una escena didáctica centrada en el significado.",
      confidence: 0.92,
    };
  }

  if (
    CONCRETE_SEARCH_WORDS.has(lemmaLower) ||
    /\b(instrument|tool|object|animal|fruit|building|furniture|weapon|vehicle|plant|food|profession|mountain|door|gate|window)\b/i.test(
      textSignal,
    )
  ) {
    if (posLower === "verb") {
      return {
        strategy: "generate",
        reasoning:
          "Aunque menciona objetos concretos, el uso contextual es verbal y enseña una acción.",
        confidence: 0.82,
      };
    }
    return {
      strategy: "search",
      reasoning:
        "Concepto físico reconocible o sustantivo concreto verificable mediante fotografía o recurso con licencia.",
      confidence: 0.9,
    };
  }

  if (
    lemmaLower.includes(" ") ||
    posLower === "verb" ||
    posLower === "adverb" ||
    posLower === "phrase" ||
    /\b(emotion|feeling|abstract|state|uncertain|secret|effort|freedom|regret|attempt|resign|conceal|avoid)\b/i.test(
      textSignal,
    )
  ) {
    return {
      strategy: "generate",
      reasoning:
        "Verbo, adverbio, frase idiomática o noción abstracta mejor enseñada con ilustración pedagógica.",
      confidence: input.confidence ?? 0.84,
    };
  }

  if (input.llmStrategy) {
    return {
      strategy: input.llmStrategy,
      reasoning: "Estrategia semántica evaluada por contexto y concreción.",
      confidence: input.confidence ?? 0.78,
    };
  }

  if (posLower === "noun") {
    return {
      strategy: "search",
      reasoning: "Sustantivo concreto susceptible de búsqueda documental.",
      confidence: 0.75,
    };
  }

  return {
    strategy: "generate",
    reasoning:
      "Concepto no concreto o relacional adecuado para escena didáctica.",
    confidence: 0.72,
  };
}

export function isApprovedVisualCompatible(
  asset: ImageAsset,
  direction: VisualDirection,
): boolean {
  const hay =
    `${asset.title} ${asset.description ?? ""} ${(asset.categories ?? []).join(" ")}`.toLowerCase();
  const forbidden = [
    ...(direction.forbiddenAssociations ?? []),
    ...(direction.avoidTerms ?? []),
  ];
  for (const term of forbidden) {
    const clean = term.trim().toLowerCase();
    if (
      clean.length >= 3 &&
      new RegExp(
        `\\b${clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
        "i",
      ).test(hay)
    ) {
      return false;
    }
  }
  return true;
}

export interface VisualScore {
  asset: ImageAsset;
  score: number;
  titleMatches: number;
  matchedTokens: string[];
  reason: string;
}

export function scoreVisualCandidate(
  asset: ImageAsset,
  direction: VisualDirection,
  context?: { lemma?: string; gloss?: string },
): VisualScore {
  const titleText = asset.title
    .replace(/^File:/i, "")
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
  const descText = (asset.description ?? "").toLowerCase();
  const catText = (asset.categories ?? []).join(" ").toLowerCase();
  const combined = `${titleText} ${descText} ${catText}`;

  for (const blocked of NOISE_AND_SAFETY_BLOCKLIST) {
    if (combined.includes(blocked)) {
      return {
        asset,
        score: -100,
        titleMatches: 0,
        matchedTokens: [],
        reason: `Descartado por filtro de ruido/seguridad (${blocked})`,
      };
    }
  }

  const forbidden = [
    ...(direction.avoidTerms ?? []),
    ...(direction.forbiddenAssociations ?? []),
  ];
  for (const avoid of forbidden) {
    const term = avoid.trim().toLowerCase();
    if (
      term.length >= 3 &&
      new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(
        combined,
      )
    ) {
      return {
        asset,
        score: -100,
        titleMatches: 0,
        matchedTokens: [],
        reason: `Descartado por asociación prohibida o de otro sentido (${term})`,
      };
    }
  }

  if (
    /\b(19\d\d|18\d\d)\s+(book|books|document|newspaper)\b|\btitle page\b|\bdjvu\b|\bpdf\b/i.test(
      catText + " " + titleText,
    )
  ) {
    return {
      asset,
      score: -50,
      titleMatches: 0,
      matchedTokens: [],
      reason: "Descartado por ser portada o documento escaneado",
    };
  }

  const queryTokens = extractTokens(
    [
      direction.searchQuery,
      ...(direction.searchQueries ?? []),
      ...(direction.sceneKeywords ?? []),
      ...(direction.requiredVisualElements ?? []),
      ...direction.alternatives,
      context?.lemma ?? "",
    ].join(" "),
  );
  const conceptTokens = extractTokens(
    [
      direction.targetConcept ?? "",
      direction.visualDescription ?? "",
      direction.concept,
      context?.gloss ?? "",
    ].join(" "),
  );

  const allTargets = [...new Set([...queryTokens, ...conceptTokens])];
  if (!allTargets.length) {
    return {
      asset,
      score: 0,
      titleMatches: 0,
      matchedTokens: [],
      reason: "Sin palabras clave comparables",
    };
  }

  const titleWords = titleText.match(/[a-z]{3,}/g) ?? [];
  const descWords = `${descText} ${catText}`.match(/[a-z]{3,}/g) ?? [];
  const matchedTokens: string[] = [];
  let score = 0;
  let titleMatches = 0;

  for (const token of queryTokens) {
    const stem = stemToken(token);
    const inTitle = titleWords.some(
      (w) => w === token || (stem.length >= 4 && w.startsWith(stem)),
    );
    const inDesc = descWords.some(
      (w) => w === token || (stem.length >= 4 && w.startsWith(stem)),
    );
    if (inTitle) {
      score += 3.5;
      titleMatches += 1;
      matchedTokens.push(token);
    } else if (inDesc) {
      score += 1.75;
      matchedTokens.push(token);
    }
  }

  for (const token of conceptTokens) {
    if (queryTokens.includes(token)) continue;
    const stem = stemToken(token);
    const inTitle = titleWords.some(
      (w) => w === token || (stem.length >= 4 && w.startsWith(stem)),
    );
    const inDesc = descWords.some(
      (w) => w === token || (stem.length >= 4 && w.startsWith(stem)),
    );
    if (inTitle) {
      score += 1.5;
      titleMatches += 1;
      matchedTokens.push(token);
    } else if (inDesc) {
      score += 0.8;
      matchedTokens.push(token);
    }
  }

  // Bonus for direct lemma/subject match or encyclopedic Wikipedia lead image
  if (context?.lemma && sharesVisualSubject(context.lemma, titleText)) {
    score += 2.5;
    titleMatches += 1;
  }
  if (asset.source === "wikipedia" && matchedTokens.length >= 1) {
    score += 1.5;
    titleMatches += 1;
  }
  if (
    asset.width &&
    asset.height &&
    asset.width >= 300 &&
    asset.height >= 200
  ) {
    score += 0.5;
  }

  return {
    asset,
    score: Number(score.toFixed(2)),
    titleMatches,
    matchedTokens: [...new Set(matchedTokens)],
    reason: matchedTokens.length
      ? `Coincidencia semántica: ${[...new Set(matchedTokens)].slice(0, 4).join(", ")}`
      : "Sin coincidencia semántica suficiente",
  };
}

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
    if (preliminary.length >= 6) break;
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

function hasRequiredElementMatch(
  asset: ImageAsset,
  direction: VisualDirection,
): boolean {
  const required = direction.requiredVisualElements ?? [];
  if (!required.length) return true;
  const hay =
    `${asset.title} ${asset.description ?? ""} ${(asset.categories ?? []).join(" ")}`.toLowerCase();
  return required.some((el) => {
    const tokens = extractTokens(el);
    return tokens.some((tok) => {
      const stem = stemToken(tok);
      return hay.includes(tok) || (stem.length >= 4 && hay.includes(stem));
    });
  });
}

export async function resolveVisual(
  direction: VisualDirection,
  options: {
    approvedForSense?: ImageAsset;
    manual?: ImageAsset;
    search?: ImageSearchProvider;
    searches?: ImageSearchProvider[];
    generator?: ImageGenerationProvider;
    vision?: VisionProvider;
    context?: { lemma?: string; gloss?: string };
    approve?: (
      asset: ImageAsset,
      direction: VisualDirection,
    ) => Promise<boolean>;
    signal: AbortSignal;
  },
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

  let rejectedCount = 0;
  let searchMs = 0;
  let generateMs = 0;
  let incomplete = false;
  let candidates: ImageAsset[] = [];

  if (strategy === "generate") {
    const generator = options.generator;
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
        incomplete = true;
        generatorFailureReason =
          err instanceof Error
            ? err.message
            : "Falló la generación visual autorizada.";
      }
    } else {
      generatorFailureReason =
        "Sin generador IA visual configurado o autorizado sin facturación.";
    }

    // Strict semantic search fallback: ONLY attach when the retrieved image clearly represents the meaning
    if (providers.length) {
      const fbStart = performance.now();
      const searchOut = await searchVisualCandidates(direction, {
        searches: providers,
        context: options.context,
        signal: options.signal,
      });
      searchMs = Math.round(performance.now() - fbStart);
      incomplete = incomplete || searchOut.incomplete;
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
            incomplete = true;
          }
        } else if (
          candidate.titleMatches >= 1 &&
          candidate.score >= 5.2 &&
          candidate.matchedTokens.length >= 2 &&
          hasRequiredElementMatch(candidate.asset, direction)
        ) {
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
              "Recurso semántico de internet con coincidencia fiel como respaldo (no generado por IA).",
          };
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

  // Strategy: SEARCH (concrete concepts)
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
    for (const candidate of eligible.slice(0, 3)) {
      options.signal.throwIfAborted();
      if (options.approve) {
        if (await options.approve(candidate.asset, direction)) {
          return {
            status: "attached",
            asset: { ...candidate.asset, originKind: "retrieved" },
            candidates,
            strategy: "search",
            outcome: "retrieved",
            avoidedGeneration: false,
            rejectedCount,
            cacheMs,
            searchMs,
            generateMs: 0,
            reason: "Imagen recuperada desde fuente autorizada.",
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
              asset: { ...candidate.asset, originKind: "retrieved" },
              candidates,
              strategy: "search",
              outcome: "retrieved",
              avoidedGeneration: false,
              rejectedCount,
              cacheMs,
              searchMs,
              generateMs: 0,
              reason: "Imagen recuperada y validada por visión.",
            };
          }
          rejectedCount += 1;
        } catch {
          incomplete = true;
        }
      } else {
        const minScore = direction.suitability === "optional" ? 5.0 : 4.2;
        const minTokens = direction.suitability === "optional" ? 2 : 1;
        if (
          candidate.titleMatches >= 1 &&
          candidate.score >= minScore &&
          candidate.matchedTokens.length >= minTokens
        ) {
          return {
            status: "attached",
            asset: { ...candidate.asset, originKind: "retrieved" },
            candidates,
            strategy: "search",
            outcome: "retrieved",
            avoidedGeneration: false,
            rejectedCount,
            cacheMs,
            searchMs,
            generateMs: 0,
            reason: "Imagen recuperada desde fuente autorizada.",
          };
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
