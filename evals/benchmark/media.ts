import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { env } from "@huggingface/transformers";
import { imageSchema } from "../../src/domain/contracts.ts";
import {
  classifyMediaError,
  isCardMediaDue,
  mediaBackoffMs,
  mergeAudioClips,
} from "../../src/domain/decks.ts";
import {
  classifyVisualStrategy,
  resolveVisual,
  scoreVisualCandidate,
} from "../../src/domain/visuals.ts";
import type { ImageSearchProvider } from "../../src/domain/providers.ts";
import { resolveWordPhonetics } from "../../src/domain/phonetics.ts";
import {
  renderSpeech,
  resolveSpeechPlan,
  type KokoroVoice,
} from "../../src/providers/kokoro.ts";
import { visualCases, pronunciationCases } from "./media-fixtures.ts";

const checkedAt = () => new Date().toISOString();

export async function hasOfflineKokoroCache() {
  const cache = resolve(process.env.APP_DATA_DIR || "./data/local", "kokoro");
  const model = resolve(cache, "onnx-community/Kokoro-82M-v1.0-ONNX");
  const required = [
    resolve(model, "config.json"),
    resolve(model, "tokenizer.json"),
    resolve(model, "tokenizer_config.json"),
    resolve(model, "onnx/model_quantized.onnx"),
    resolve(process.cwd(), "node_modules/kokoro-js/voices/af_heart.bin"),
  ];
  try {
    await Promise.all(required.map((path) => access(path)));
    return { available: true, required };
  } catch {
    return { available: false, required };
  }
}

function evalVisualCase(fixture: (typeof visualCases)[number]) {
  const rightsChecks = fixture.candidates.map((candidate) => ({
    title: candidate.title,
    valid: imageSchema.safeParse(candidate).success,
  }));
  const eligible = fixture.candidates.filter(
    (candidate) => imageSchema.safeParse(candidate).success,
  );
  const provider: ImageSearchProvider = {
    id: "fixture-search",
    capabilities: ["imageSearch"],
    requiresApiKey: false,
    billingMode: "local",
    async search() {
      return eligible;
    },
  };
  const scored = eligible.map((candidate) =>
    scoreVisualCandidate(candidate, fixture.direction, {
      lemma: fixture.lemma,
      gloss: fixture.gloss,
    }),
  );
  const calls: string[] = [];
  const trackingProvider: ImageSearchProvider = {
    id: provider.id,
    capabilities: provider.capabilities,
    requiresApiKey: provider.requiresApiKey,
    billingMode: provider.billingMode,
    async search(query, signal) {
      calls.push(query);
      return provider.search(query, signal);
    },
  };
  return resolveVisual(fixture.direction, {
    searches: [trackingProvider],
    context: { lemma: fixture.lemma, gloss: fixture.gloss },
    signal: new AbortController().signal,
  }).then((result) => ({
    id: fixture.id,
    expected: fixture.expected,
    observed: result.status,
    pass:
      (result.status === "attached" ? "attach" : "no-image") ===
      fixture.expected,
    result: result.status === "attached" ? result.outcome : result.outcome,
    scores: scored.map(({ score, titleMatches, matchedTokens }) => ({
      score,
      titleMatches,
      matchedTokens,
    })),
    rightsChecks,
    queries: calls,
    queryCount: calls.length,
    note: fixture.note,
  }));
}

export async function runSyntheticMediaBenchmark() {
  const started = performance.now();
  const visual = await Promise.all(visualCases.map(evalVisualCase));
  const strategyCases = [
    {
      id: "physical-lantern",
      input: {
        lemma: "lantern",
        partOfSpeech: "noun",
        gloss: "portable lamp",
      },
      expected: "search",
    },
    {
      id: "abstract-hesitate",
      input: {
        lemma: "hesitate",
        partOfSpeech: "verb",
        gloss: "pause before acting",
      },
      expected: "generate",
    },
    {
      id: "grammar-word-omit",
      input: {
        lemma: "although",
        partOfSpeech: "conjunction",
        gloss: "introduces contrast",
      },
      expected: "none",
    },
  ] as const;
  const strategies = strategyCases.map(({ id, input, expected }) => {
    const result = classifyVisualStrategy(input);
    return {
      id,
      expected,
      observed: result.strategy,
      pass: result.strategy === expected,
    };
  });
  const pronunciation = pronunciationCases.map((fixture) => {
    const result = resolveWordPhonetics({
      word: fixture.word,
      evidenceText: fixture.sentence,
      partOfSpeech: fixture.partOfSpeech,
      gloss: fixture.gloss,
      accent: "en-US",
    });
    return {
      id: fixture.id,
      expectedIpa: fixture.expectedIpa,
      observedIpa: result.ipa,
      pass: result.ipa === fixture.expectedIpa,
      verified: result.verification === "verified",
      matchedByContext: result.matchedByContext ?? false,
      ambiguous: result.ambiguous ?? false,
      source: result.provenance?.source,
      version: result.provenance?.version,
    };
  });
  const ambiguous = resolveWordPhonetics({ word: "read", accent: "en-US" });
  const ambiguousPlan = await resolveSpeechPlan("read", "en-US");
  const resolvedPlan = await resolveSpeechPlan(
    "I read the letter yesterday.",
    "en-US",
    {
      targetWord: "read",
      kokoroIpa: pronunciation[0].observedIpa === "/ɹɛd/" ? "ɹˈɛd" : undefined,
      partOfSpeech: "verb",
      gloss: "looked at written words",
      sourceSentence: "I read the letter yesterday.",
    },
  );
  const existing = [
    {
      role: "word" as const,
      assetKey: "fixture-word",
      locale: "en-US" as const,
      voice: "af_heart",
      speed: 1,
      provider: "kokoro",
    },
  ];
  const merged = mergeAudioClips(existing, [
    ...existing,
    {
      role: "source" as const,
      assetKey: "fixture-source",
      locale: "en-US" as const,
      voice: "af_heart",
      speed: 1,
      provider: "kokoro",
    },
  ]);
  const recovery = {
    hasPartialClip: merged.length === 2,
    preservesExistingClip: merged[0]?.assetKey === "fixture-word",
    transientError: classifyMediaError(new Error("connection reset")),
    permanentError: classifyMediaError(new TypeError("invalid voice")),
    retryDelayAttempt1Ms: mediaBackoffMs(1),
    dueBeforeBackoff: isCardMediaDue(
      {
        mediaCheckpoint: {
          image: true,
          audio: false,
          audioRecovery: {
            state: "partial",
            attempts: 1,
            maxAttempts: 3,
            nextRetryAt: "2030-01-01T00:00:01.000Z",
          },
        },
        audioStatus: "partial",
        audio: merged,
      },
      "audio",
      Date.parse("2030-01-01T00:00:00.000Z"),
    ),
    dueAfterBackoff: isCardMediaDue(
      {
        mediaCheckpoint: {
          image: true,
          audio: false,
          audioRecovery: {
            state: "partial",
            attempts: 1,
            maxAttempts: 3,
            nextRetryAt: "2030-01-01T00:00:01.000Z",
          },
        },
        audioStatus: "partial",
        audio: merged,
      },
      "audio",
      Date.parse("2030-01-01T00:00:01.000Z"),
    ),
  };
  return {
    sourceKind: "synthetic_offline_fixture",
    measuredAt: checkedAt(),
    elapsedMs: Math.round(performance.now() - started),
    visual: {
      fixtures: visual,
      strategies,
      passed: [...visual, ...strategies].filter((entry) => entry.pass).length,
      total: visual.length + strategies.length,
    },
    pronunciation: {
      fixtures: pronunciation,
      ambiguousHeteronym: {
        word: "read",
        flagged: ambiguous.ambiguous === true,
        speechPlanRefused: ambiguousPlan === undefined,
        observedIpa: ambiguous.ipa,
      },
      contextualSpeechPlan: {
        mode: resolvedPlan?.mode ?? "refused",
        usesContextualPhonemes: resolvedPlan?.mode === "phonemes",
      },
      passed:
        pronunciation.filter((entry) => entry.pass).length +
        Number(ambiguous.ambiguous === true && ambiguousPlan === undefined) +
        Number(resolvedPlan?.mode === "phonemes"),
      total: pronunciation.length + 2,
    },
    recovery,
  };
}

export async function runRealOfflineSynthesis() {
  const cache = await hasOfflineKokoroCache();
  if (!cache.available) {
    return {
      sourceKind: "real_offline_synthesis",
      status: "skipped",
      reason:
        "Required Kokoro model or bundled voice asset is not cached locally.",
      measuredAt: checkedAt(),
    };
  }
  // Transformers must fail closed if a cache file is missing; no network fallback.
  const previous = env.allowRemoteModels;
  const started = performance.now();
  const samples: Array<{
    id: string;
    text: string;
    voice: KokoroVoice;
    durationMs?: number;
    generated: boolean;
    synthesized?: boolean;
    cacheHit?: boolean;
    error?: string;
  }> = [];
  try {
    env.allowRemoteModels = false;
    for (const [id, text, voice, context] of [
      [
        "heteronym-read-past",
        "I read the letter yesterday.",
        "af_heart",
        {
          targetWord: "read",
          kokoroIpa: "ɹˈɛd",
          partOfSpeech: "verb",
          gloss: "looked at written words",
          sourceSentence: "I read the letter yesterday.",
        },
      ],
      [
        "ordinary-word",
        "The brass lantern lit the alley.",
        "af_heart",
        undefined,
      ],
    ] as const) {
      const t0 = performance.now();
      let cacheHit: boolean | undefined;
      try {
        const key = await renderSpeech(
          text,
          {
            voice,
            speed: 1,
            onTiming(timing) {
              cacheHit = timing.cacheHit;
            },
          },
          new AbortController().signal,
          context,
        );
        samples.push({
          id,
          text,
          voice,
          durationMs: Math.round(performance.now() - t0),
          generated: Boolean(key),
          synthesized: Boolean(key) && cacheHit === false,
          cacheHit,
        });
      } catch {
        samples.push({
          id,
          text,
          voice,
          durationMs: Math.round(performance.now() - t0),
          generated: false,
          error: "synthesis_failed",
        });
      }
    }
  } finally {
    env.allowRemoteModels = previous;
  }
  return {
    sourceKind: "real_offline_synthesis",
    status: samples.every((sample) => sample.generated)
      ? "completed"
      : "partial",
    measuredAt: checkedAt(),
    voice: "af_heart",
    speed: 1,
    sampleCount: samples.length,
    elapsedMs: Math.round(performance.now() - started),
    samples,
  };
}

export async function runMediaBenchmark() {
  return {
    schemaVersion: 1,
    benchmark: "vokai-media-offline-2026",
    synthetic: await runSyntheticMediaBenchmark(),
    real: await runRealOfflineSynthesis(),
  };
}
