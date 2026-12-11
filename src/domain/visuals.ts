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

  for (const avoid of direction.avoidTerms ?? []) {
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
        reason: `Descartado por término de otro sentido (${term})`,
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
      ...(direction.sceneKeywords ?? []),
      ...direction.alternatives,
      context?.lemma ?? "",
    ].join(" "),
  );
  const conceptTokens = extractTokens(
    [direction.concept, context?.gloss ?? ""].join(" "),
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
): Promise<{ candidates: VisualScore[]; incomplete: boolean }> {
  const queries = [
    ...new Set(
      [
        ...(options.extraQueries ?? []),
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

  const scored = rawAssets
    .map((asset) => scoreVisualCandidate(asset, direction, options.context))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  return { candidates: scored, incomplete };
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
): Promise<
  | { status: "attached"; asset: ImageAsset; candidates: ImageAsset[] }
  | { status: "no-image"; incomplete: boolean; candidates: ImageAsset[] }
> {
  if (options.manual) {
    return {
      status: "attached",
      asset: options.manual,
      candidates: [options.manual],
    };
  }
  if (direction.suitability === "omit") {
    return { status: "no-image", incomplete: false, candidates: [] };
  }
  if (options.approvedForSense) {
    return {
      status: "attached",
      asset: options.approvedForSense,
      candidates: [options.approvedForSense],
    };
  }

  const providers = options.searches?.length
    ? options.searches
    : options.search
      ? [options.search]
      : [];

  let incomplete = false;
  let candidates: ImageAsset[] = [];

  if (providers.length) {
    const searchOut = await searchVisualCandidates(direction, {
      searches: providers,
      context: options.context,
      signal: options.signal,
    });
    incomplete = searchOut.incomplete;
    candidates = searchOut.candidates.map((item) => item.asset).slice(0, 6);

    const eligible = searchOut.candidates.filter((item) => item.score >= 3.5);
    for (const candidate of eligible.slice(0, 3)) {
      options.signal.throwIfAborted();
      if (options.approve) {
        if (await options.approve(candidate.asset, direction)) {
          return { status: "attached", asset: candidate.asset, candidates };
        }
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
            return { status: "attached", asset: candidate.asset, candidates };
          }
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
          return { status: "attached", asset: candidate.asset, candidates };
        }
      }
    }
  }

  const generator = options.generator;
  if (
    generator?.billingMode === "local" ||
    generator?.billingMode === "free-tier"
  ) {
    options.signal.throwIfAborted();
    try {
      const asset = await generator.generate(direction, options.signal);
      const ok = options.approve
        ? await options.approve(asset, direction)
        : true;
      if (ok) {
        return {
          status: "attached",
          asset,
          candidates: [asset, ...candidates].slice(0, 6),
        };
      }
    } catch {
      options.signal.throwIfAborted();
      incomplete = true;
    }
  }

  return { status: "no-image", incomplete, candidates };
}
