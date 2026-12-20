import { pathToFileURL } from "node:url";
import { AgentFailure } from "../../src/domain/agent-runtime.ts";
import { normalizePassage } from "../../src/domain/stages.ts";
import type { LanguageModelProvider } from "../../src/domain/providers.ts";
import { generateDeck } from "../../src/workflow/generate.ts";

export const deckSizes = [10, 25, 50, 100] as const;
export const benchmarkModes = [
  "valid",
  "missing",
  "failed",
  "exhausted",
] as const;
export type BenchmarkMode = (typeof benchmarkModes)[number];

function token(index: number) {
  let value = index;
  let suffix = "";
  do {
    suffix = String.fromCharCode(97 + (value % 26)) + suffix;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return "lexeme" + suffix;
}

export function makePassage(size: number) {
  const words = Array.from({ length: size }, (_, index) => token(index));
  const text = words
    .map(
      (word, index) =>
        `In controlled passage ${index + 1}, I noticed the ${word} beside a quiet gate.`,
    )
    .join(" ");
  const passage = normalizePassage(text);
  return {
    text,
    candidates: passage.sentences.map((sentence, index) => ({
      lemma: words[index],
      form: words[index],
      sentenceId: sentence.id,
    })),
  };
}

type ModelCandidate = {
  candidate: number;
  lemma?: string;
  form?: string;
  dictionaryWord?: string;
};

function entry(item: ModelCandidate, task: string) {
  const word = item.lemma ?? item.dictionaryWord ?? "item";
  const meaning = {
    candidate: item.candidate,
    partOfSpeech: "noun",
    gloss: `A controlled ${word}`,
    example: `The ${word} appears here.`,
    difficulty: "medium",
    cefr: "B2",
    register: "neutral",
    pronunciationVariant: 1,
    visualStrategy: "none",
    concept: "",
    visualDescription: "",
    visualQuery: "",
    altVisualQuery: "",
    generationPrompt: "",
    requiredVisualElements: [],
    sceneKeywords: [],
    avoidTerms: [],
    reasoning: "",
    confidence: 0.9,
    suitability: "recommended",
  };
  if (task === "combined") {
    return {
      ...meaning,
      spanishMeaning: `objeto ${word}`,
      spanishOriginal: `Vi el ${word} junto a una puerta tranquila.`,
      spanishExample: `El ${word} aparece aquí.`,
    };
  }
  if (task === "translations") {
    return {
      candidate: item.candidate,
      spanishMeaning: `objeto ${word}`,
      spanishOriginal: `Vi el ${word} junto a una puerta tranquila.`,
      spanishExample: `El ${word} aparece aquí.`,
    };
  }
  return meaning;
}

export async function runDeckBenchmarkCase(options: {
  size: number;
  mode: BenchmarkMode;
  delayMs?: number;
}) {
  const { size, mode, delayMs = 1 } = options;
  const plan = makePassage(size);
  const calls: Array<{ task: string; count: number }> = [];
  let failed = false;
  const provider: LanguageModelProvider = {
    id: "offline-scripted-deck-benchmark",
    combinedLearning: true,
    requiresApiKey: false,
    billingMode: "local",
    capabilities: ["structuredOutput", "textGeneration"],
    async generate({ data, prompt }) {
      const task = prompt?.taskId ?? "unknown";
      const candidates = (
        Array.isArray(data)
          ? data
          : ((data as { candidates?: ModelCandidate[] }).candidates ?? [])
      ) as ModelCandidate[];
      calls.push({ task, count: candidates.length });
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (mode === "failed" && task === "combined" && !failed) {
        failed = true;
        throw new AgentFailure("invalid");
      }
      if (mode === "exhausted" && task === "translations")
        return { entries: [] };
      const returned =
        (mode === "missing" || mode === "exhausted") && task === "combined"
          ? candidates.slice(1)
          : candidates;
      return { entries: returned.map((item) => entry(item, task)) };
    },
  };
  const stages: string[] = [];
  const started = performance.now();
  let result: Awaited<ReturnType<typeof generateDeck>> | undefined;
  let error: string | undefined;
  try {
    result = await generateDeck(
      {
        requestId: crypto.randomUUID(),
        title: `Offline benchmark ${size}`,
        level: "B2",
        maxCards: size,
        source: { kind: "text", text: plan.text },
        voice: "af_heart",
        speed: 1,
      },
      async (stage) => {
        stages.push(stage);
      },
      new AbortController().signal,
      {
        languageModel: provider,
        plan: { text: plan.text, sourceUrl: null, candidates: plan.candidates },
        skipAudio: true,
        searches: [],
      },
    );
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }
  const elapsedMs = Math.round(performance.now() - started);
  const cards = result?.cards ?? [];
  const evidenceExact = cards.filter((card) => {
    return (
      plan.text.slice(
        card.evidence.start,
        card.evidence.start + card.evidence.text.length,
      ) === card.evidence.text &&
      card.evidence.targetOffset !== undefined &&
      card.evidence.text.slice(
        card.evidence.targetOffset,
        card.evidence.targetOffset + card.originalForm.length,
      ) === card.originalForm &&
      (!card.evidence.originalQuote ||
        card.evidence.text.includes(card.evidence.originalQuote))
    );
  }).length;
  const lemmas = cards.map((card) => card.lemma.toLowerCase());
  const duplicateCards = lemmas.length - new Set(lemmas).size;
  return {
    size,
    mode,
    requestedCards: size,
    returnedCards: cards.length,
    coverage: size ? cards.length / size : 0,
    evidenceExact,
    duplicateCards,
    failures: error ? size : Math.max(0, size - cards.length),
    error: error ? "generation-threw" : undefined,
    repairs: result?.progress.metrics?.repairCalls ?? 0,
    repairMs: result?.progress.metrics?.repairMs ?? 0,
    latencyMs: elapsedMs,
    firstCardMs: result?.progress.metrics?.timeToFirstCardMs ?? null,
    linguisticCompletedMs:
      result?.progress.metrics?.linguisticCompletedMs ?? null,
    multimediaCompletedMs: null,
    semanticDuplicates: null,
    humanAcceptable: null,
    tokensPerUsefulCard: null,
    injectedErrors: failed ? 1 : 0,
    repairsPerCandidate: (result?.progress.metrics?.repairCalls ?? 0) / size,
    stageLatencyMs: result?.progress.metrics
      ? {
          extraction: result.progress.metrics.extractMs,
          segmentation: result.progress.metrics.segmentationMs,
          mining: result.progress.metrics.miningMs,
          enrichment: result.progress.metrics.llmEnrichMs,
          translation: result.progress.metrics.translationMs,
          phonetics: result.progress.metrics.phoneticsMs,
          publication: result.progress.metrics.publicationMs,
        }
      : {},
    finalStage: stages.at(-1),
    usefulCards: cards.filter(
      (card) =>
        card.gloss &&
        card.translation &&
        card.examples.length > 0 &&
        card.examples[0].text &&
        card.examples[0].translation &&
        card.evidence.text,
    ).length,
    modelCalls: calls.length,
    requestedItems: calls.reduce((sum, call) => sum + call.count, 0),
    stages: [...new Set(stages)],
  };
}

export async function runDeckBenchmark(
  options: {
    sizes?: readonly number[];
    modes?: readonly BenchmarkMode[];
    repetitions?: number;
    delayMs?: number;
  } = {},
) {
  const sizes = options.sizes ?? deckSizes;
  const modes = options.modes ?? benchmarkModes;
  const repetitions = options.repetitions ?? 3;
  const cases = [];
  for (const size of sizes) {
    for (const mode of modes) {
      const runs = [];
      for (let repetition = 0; repetition < repetitions; repetition++) {
        runs.push(
          await runDeckBenchmarkCase({ size, mode, delayMs: options.delayMs }),
        );
      }
      cases.push({ size, mode, repetitions, runs });
    }
  }
  return {
    schemaVersion: 1,
    benchmark: "offline-generate-deck",
    capturedAt: new Date().toISOString(),
    conditions: {
      model: "scripted deterministic provider",
      fixture: "generated controlled original English passage",
      audio: "skipped",
      imageSearch: "disabled",
      delayMs: options.delayMs ?? 1,
      repetitions,
      modes,
    },
    cases,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log(JSON.stringify(await runDeckBenchmark(), null, 2));
}
