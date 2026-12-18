import { createHash } from "node:crypto";
import { access, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  AutoTokenizer,
  env,
  StyleTextToSpeech2Model,
} from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import { phonemize } from "phonemizer";
import {
  isHeteronymWord,
  normalizeKokoroPhonemes,
  resolveWordPhonetics,
  type Accent,
} from "../domain/phonetics.ts";
import { mediaFolder, writeMedia } from "../storage/media.ts";

const modelId = "onnx-community/Kokoro-82M-v1.0-ONNX";
const modelVersion = "kokoro-js-1.2.1:model-q8-v2";

export const KOKORO_VOICES = {
  af_heart: {
    id: "af_heart",
    label: "Heart · EE. UU. (femenina)",
    accent: "en-US" as Accent,
  },
  am_michael: {
    id: "am_michael",
    label: "Michael · EE. UU. (masculina)",
    accent: "en-US" as Accent,
  },
  bf_emma: {
    id: "bf_emma",
    label: "Emma · Reino Unido (femenina)",
    accent: "en-GB" as Accent,
  },
  bm_george: {
    id: "bm_george",
    label: "George · Reino Unido (masculina)",
    accent: "en-GB" as Accent,
  },
} as const;

export type KokoroVoice = keyof typeof KOKORO_VOICES;
export type SpeechOptions = {
  voice: KokoroVoice;
  speed: number;
  interactive?: boolean;
  onTiming?: (timing: SpeechTiming) => void;
};

export type SpeechTiming = {
  queueMs: number;
  planMs: number;
  cacheMs: number;
  loadMs: number;
  synthesisMs: number;
  writeMs: number;
  cacheHit: boolean;
};

let model: ReturnType<typeof KokoroTTS.from_pretrained> | undefined;
const interactiveSpeech: (() => Promise<void>)[] = [];
const backgroundSpeech: (() => Promise<void>)[] = [];
let speaking = false;

async function drainSpeechQueue() {
  if (speaking) return;
  speaking = true;
  try {
    let next;
    while ((next = interactiveSpeech.shift() ?? backgroundSpeech.shift()))
      await next();
  } finally {
    speaking = false;
  }
}

export async function loadKokoro() {
  model ??= (async () => {
    const cache = join(
      resolve(process.env.APP_DATA_DIR || "./data/local"),
      "kokoro",
    );
    await mkdir(cache, { recursive: true });
    env.cacheDir = cache;
    const requestedThreads = Number(process.env.VOKAI_KOKORO_THREADS ?? 2);
    const threads =
      Number.isInteger(requestedThreads) &&
      requestedThreads >= 0 &&
      requestedThreads <= 16
        ? requestedThreads
        : 2;
    if (!threads)
      return KokoroTTS.from_pretrained(modelId, { dtype: "q8", device: "cpu" });
    const [voiceModel, tokenizer] = await Promise.all([
      StyleTextToSpeech2Model.from_pretrained(modelId, {
        dtype: "q8",
        device: "cpu",
        session_options: {
          intraOpNumThreads: threads,
          interOpNumThreads: 1,
          extra: { session: { intra_op: { allow_spinning: "0" } } },
        },
      }),
      AutoTokenizer.from_pretrained(modelId),
    ]);
    return new KokoroTTS(voiceModel, tokenizer);
  })().catch((error) => {
    model = undefined;
    throw error;
  });
  return model;
}

export function speechLocale(voice: KokoroVoice): Accent {
  return KOKORO_VOICES[voice]?.accent ?? "en-US";
}

function cleanKokoroPhonemes(raw: string, accent: Accent): string {
  let out = raw
    .replace(/kəkˈoːɹoʊ/g, "kˈoʊkəɹoʊ")
    .replace(/kəkˈɔːɹəʊ/g, "kˈəʊkəɹəʊ")
    .replace(/ʲ/g, "j")
    .replace(/r/g, "ɹ")
    .replace(/x/g, "k")
    .replace(/ɬ/g, "l")
    .replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g, " ")
    .replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g, "z");
  if (accent === "en-US") {
    out = out.replace(/(?<=nˈaɪn)ti(?!ː)/g, "di");
  }
  return out.trim();
}

export async function estimateIpaWithPhonemizer(
  text: string,
  accent: Accent,
): Promise<string | undefined> {
  const cleaned = text.trim();
  if (!cleaned) return undefined;
  const lang = accent === "en-GB" ? "en" : "en-us";
  const parts = await phonemize(cleaned, lang);
  const raw = parts.join(" ").trim();
  if (!raw) return undefined;
  return "/" + cleanKokoroPhonemes(raw, accent) + "/";
}

const PUNCTUATION_CHUNKS = /([;:,.!?¡¿—…"«»“”(){}[\]]+)/g;

async function phonemizePlainSegment(
  segment: string,
  accent: Accent,
): Promise<string> {
  const trimmed = segment.trim();
  if (!trimmed) return "";
  const lang = accent === "en-GB" ? "en" : "en-us";
  const pieces = trimmed.split(PUNCTUATION_CHUNKS).filter(Boolean);
  const resolved = await Promise.all(
    pieces.map(async (piece) => {
      if (/^[;:,.!?¡¿—…"«»“”(){}[\]\s]+$/.test(piece)) return piece;
      const ph = await phonemize(piece, lang);
      return cleanKokoroPhonemes(ph.join(" "), accent);
    }),
  );
  return resolved.join("");
}

export interface SpeechContext {
  targetWord?: string;
  kokoroIpa?: string;
  partOfSpeech?: string;
  gloss?: string;
  sourceSentence?: string;
}

/**
 * Resolves either direct text or an exact contextual phoneme sequence for Kokoro.
 * Returns `{ mode: "phonemes", value }` when heteronyms or explicit IPA need phoneme-level synthesis,
 * `{ mode: "text", value }` for regular utterances, or `undefined` if an unresolved heteronym
 * would risk speaking the wrong pronunciation.
 */
export async function resolveSpeechPlan(
  text: string,
  accent: Accent,
  context?: string | SpeechContext,
): Promise<
  | { mode: "text"; value: string }
  | { mode: "phonemes"; value: string }
  | undefined
> {
  const ctx: SpeechContext =
    typeof context === "string" ? { sourceSentence: context } : (context ?? {});

  const trimmed = text.trim();
  if (!trimmed) return undefined;

  if (
    ctx.kokoroIpa &&
    ctx.targetWord &&
    trimmed.toLowerCase() === ctx.targetWord.trim().toLowerCase()
  ) {
    return { mode: "phonemes", value: normalizeKokoroPhonemes(ctx.kokoroIpa) };
  }

  const heteronymPattern =
    /\b(read|lead|wind|tear|record|present|close|live)\b/gi;
  const matches = [...trimmed.matchAll(heteronymPattern)];
  if (matches.length === 0) {
    return { mode: "text", value: trimmed };
  }

  const targetLower = ctx.targetWord?.trim().toLowerCase();
  const segments: Array<{ kind: "text" | "ipa"; content: string }> = [];
  let cursor = 0;

  for (const match of matches) {
    const word = match[0];
    const start = match.index ?? 0;
    const end = start + word.length;
    const lower = word.toLowerCase();

    let resolvedKokoro: string | undefined;
    if (ctx.kokoroIpa && targetLower && lower === targetLower) {
      resolvedKokoro = normalizeKokoroPhonemes(ctx.kokoroIpa);
    } else {
      const localWindow =
        ctx.sourceSentence ||
        trimmed.slice(
          Math.max(0, start - 32),
          Math.min(trimmed.length, end + 32),
        );
      const info = resolveWordPhonetics({
        word,
        partOfSpeech: lower === targetLower ? ctx.partOfSpeech : undefined,
        gloss: lower === targetLower ? ctx.gloss : undefined,
        evidenceText: localWindow,
        ...(localWindow === trimmed
          ? { targetOffset: start, targetEnd: end }
          : {}),
        accent,
      });
      if (info.origin === "unavailable" || !info.kokoroIpa) {
        return undefined;
      }
      if (!isHeteronymWord(word)) {
        resolvedKokoro = info.kokoroIpa;
      } else {
        const hasContextEvidence =
          (info.variants?.length ?? 0) <= 1 || Boolean(info.matchedByContext);
        if (!hasContextEvidence) return undefined;
        resolvedKokoro = info.kokoroIpa;
      }
    }

    if (start > cursor) {
      segments.push({ kind: "text", content: trimmed.slice(cursor, start) });
    }
    segments.push({ kind: "ipa", content: resolvedKokoro });
    cursor = end;
  }

  if (cursor < trimmed.length) {
    segments.push({ kind: "text", content: trimmed.slice(cursor) });
  }

  const parts = await Promise.all(
    segments.map((seg) =>
      seg.kind === "ipa"
        ? Promise.resolve(seg.content)
        : phonemizePlainSegment(seg.content, accent),
    ),
  );
  const combined = parts
    .filter(Boolean)
    .join(" ")
    .replace(/\s+([;:,.!?])/g, "$1")
    .trim();
  return combined ? { mode: "phonemes", value: combined } : undefined;
}

/** Legacy synchronous check retained for unit checks on unambiguous heteronym rules. */
export function pronunciationInput(
  text: string,
  sourceContext?: string,
): string | undefined {
  const sentence = sourceContext || text;
  const heteronyms = /\b(read|lead|wind|tear|record|present|close|live)\b/gi;
  let ambiguous = false;
  const output = text.replace(heteronyms, (word: string, offset: number) => {
    const exact = phraseFor[word.toLowerCase()];
    if (!exact) {
      ambiguous = true;
      return word;
    }
    const surroundings = sourceContext
      ? sentence
      : text.slice(Math.max(0, offset - 23), offset + 26);
    const meanings = exact.filter(([pattern]) => pattern.test(surroundings));
    if (meanings.length !== 1) {
      ambiguous = true;
      return word;
    }
    return meanings[0][1];
  });
  return ambiguous ? undefined : output;
}

const phraseFor: Record<string, [RegExp, string][]> = {
  read: [
    [/\bread\b.{0,17}\byesterday\b/i, "red"],
    [/\b(?:will|to) read\b/i, "read"],
  ],
  lead: [
    [/\bmetal is lead\b/i, "led"],
    [/\blead the way\b/i, "lead"],
  ],
  wind: [
    [/\bwind (?:blew|was blowing)\b/i, "wind"],
    [/\bwind the clock\b/i, "wined"],
  ],
  tear: [
    [/\btear fell\b/i, "teer"],
    [/\btear the letter\b/i, "tare"],
  ],
};

export function renderSpeech(
  text: string,
  { voice, speed, interactive, onTiming }: SpeechOptions,
  signal: AbortSignal,
  context?: string | SpeechContext,
) {
  const accent = speechLocale(voice);
  const queuedAt = performance.now();
  const operation = async () => {
    const started = performance.now();
    signal.throwIfAborted();
    const plan = await resolveSpeechPlan(text, accent, context);
    if (!plan) return undefined;
    const planned = performance.now();

    const assetKey =
      createHash("sha256")
        .update(JSON.stringify({ modelVersion, plan, voice, speed }))
        .digest("hex") + ".wav";

    const directory = mediaFolder();
    await mkdir(directory, { recursive: true });
    const target = join(directory, assetKey);
    try {
      await access(target);
      onTiming?.({
        queueMs: started - queuedAt,
        planMs: planned - started,
        cacheMs: performance.now() - planned,
        loadMs: 0,
        synthesisMs: 0,
        writeMs: 0,
        cacheHit: true,
      });
      return assetKey;
    } catch {
      /* Cache miss. */
    }
    const missed = performance.now();
    const tts = await loadKokoro();
    const loaded = performance.now();
    let audio;
    if (plan.mode === "phonemes") {
      const { input_ids } = tts.tokenizer(plan.value, { truncation: true });
      audio = await tts.generate_from_ids(input_ids, { voice, speed });
    } else {
      audio = await tts.generate(plan.value, { voice, speed });
    }
    const synthesized = performance.now();
    await writeMedia(target, new Uint8Array(audio.toWav()));
    onTiming?.({
      queueMs: started - queuedAt,
      planMs: planned - started,
      cacheMs: missed - planned,
      loadMs: loaded - missed,
      synthesisMs: synthesized - loaded,
      writeMs: performance.now() - synthesized,
      cacheHit: false,
    });
    return assetKey;
  };
  return new Promise<string | undefined>((resolve, reject) => {
    const queue = interactive ? interactiveSpeech : backgroundSpeech;
    queue.push(() => operation().then(resolve, reject));
    void drainSpeechQueue();
  });
}
