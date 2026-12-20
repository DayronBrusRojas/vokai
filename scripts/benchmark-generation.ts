import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { generateDeck } from "../src/workflow/generate.ts";
import { normalizePassage } from "../src/domain/stages.ts";
import type { LanguageModelProvider } from "../src/domain/providers.ts";

export async function replayGeneration(
  mode: "valid" | "missing" | "conflict",
  delayMs = 0,
  size = 4,
) {
  const words = [
    "lantern",
    "beacon",
    "anchor",
    "compass",
    "pencil",
    "mirror",
    "wallet",
    "helmet",
    "bucket",
    "bottle",
    "basket",
    "ticket",
  ].slice(0, size);
  const text = words
    .map((word) => "I found the old " + word + " near the gate.")
    .join(" ");
  const plan = {
    text,
    sourceUrl: null,
    candidates: normalizePassage(text).sentences.map((sentence, i) => ({
      lemma: words[i],
      form: words[i],
      sentenceId: sentence.id,
    })),
  };
  const calls: string[][] = [];
  const provider: LanguageModelProvider = {
    id: "scripted-repair",
    combinedLearning: true,
    requiresApiKey: false,
    billingMode: "local",
    capabilities: ["structuredOutput", "textGeneration"],
    async generate({ data, prompt }) {
      type Item = {
        candidate: number;
        lemma?: string;
        dictionaryWord?: string;
      };
      const items: Item[] = Array.isArray(data)
        ? data
        : (data as { candidates: Item[] }).candidates;
      const task = prompt?.taskId;
      calls.push([
        task ?? "unknown",
        ...items.map((i) => i.lemma ?? i.dictionaryWord ?? ""),
      ]);
      if (delayMs) await delay(delayMs);
      if (task === "combined" && mode !== "valid") return { entries: [] };
      const entries = items.map(({ candidate, lemma, dictionaryWord }) => {
        const word = lemma ?? dictionaryWord;
        return {
          candidate,
          partOfSpeech: "noun",
          gloss: "A " + word,
          example: "This " + word + " is on the table.",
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
          suitability: "omit",
          spanishMeaning: "objeto " + word,
          spanishOriginal: "Encontré el objeto cerca de la puerta.",
          spanishExample: "El objeto está sobre la mesa.",
        };
      });
      if (mode === "conflict" && entries.length > 1)
        entries[1] = { ...entries[0] };
      return { entries: entries.reverse() };
    },
  };
  const start = performance.now();
  const result = await generateDeck(
    {
      requestId: crypto.randomUUID(),
      title: "Synthetic repair replay",
      level: "B2",
      maxCards: words.length,
      source: { kind: "text", text },
      voice: "af_heart",
      speed: 1,
    },
    async () => {},
    new AbortController().signal,
    { languageModel: provider, plan, skipAudio: true, searches: [] },
  );
  return {
    calls,
    cards: result.cards.map((card) => [card.lemma, card.translation] as const),
    metrics: result.progress.metrics,
    totalMs: Math.round(performance.now() - start),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const delayMs = 25;
  await replayGeneration("valid");
  for (const mode of ["valid", "missing"] as const) {
    const runs: Array<{ calls: number; ttfc: number; total: number }> = [];
    for (let i = 0; i < 7; i++) {
      const r = await replayGeneration(mode, delayMs);
      if (r.cards.length !== 4 || !r.metrics?.timeToFirstCardMs)
        throw Error("incomplete run");
      runs.push({
        calls: r.calls.length,
        ttfc: r.metrics.timeToFirstCardMs,
        total: r.totalMs,
      });
    }
    const median = (field: keyof (typeof runs)[number]) =>
      runs.map((run) => run[field]).sort((a, b) => a - b)[3];
    console.log(
      JSON.stringify({
        mode,
        delayMs,
        calls: median("calls"),
        ttfc: median("ttfc"),
        total: median("total"),
        runs,
      }),
    );
  }
}
