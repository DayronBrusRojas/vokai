import type { ImageAsset, VisualDirection } from "../contracts.ts";
import {
  CONCRETE_SEARCH_WORDS,
  FUNCTION_OMIT_WORDS,
  GENERATE_PRIORITY_WORDS,
  NOISE_AND_SAFETY_BLOCKLIST,
  extractTokens,
  sharesVisualSubject,
  stemToken,
  type VisualStrategy,
} from "./lexicon.ts";

export interface VisualScore {
  asset: ImageAsset;
  score: number;
  titleMatches: number;
  matchedTokens: string[];
  reason: string;
}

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
  const confirmedPhysicalNoun =
    posLower === "noun" &&
    CONCRETE_SEARCH_WORDS.has(lemmaLower) &&
    /\b(physical|portable lamp|instrument|tool|building|furniture|vehicle|animal|fruit|plant|food)\b/i.test(
      input.gloss,
    );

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

  if (
    GENERATE_PRIORITY_WORDS.has(lemmaLower) ||
    ["verb", "phrase", "adverb"].includes(posLower) ||
    (input.llmStrategy === "generate" && !confirmedPhysicalNoun)
  ) {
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
