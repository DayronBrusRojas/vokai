import { createHash } from "node:crypto";
import { access, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { KokoroTTS } from "kokoro-js";
import { env } from "@huggingface/transformers";
import { mediaFolder, writeMedia } from "../storage/media.ts";

const modelId = "onnx-community/Kokoro-82M-v1.0-ONNX";
const modelVersion = "kokoro-js-1.2.1:model-q8-v1";
type Accent = "en-US" | "en-GB";
export type SpeechOptions = { voice: "af_heart" | "bf_emma"; speed: number };
let model: ReturnType<typeof KokoroTTS.from_pretrained> | undefined;
let queue: Promise<unknown> = Promise.resolve();

export async function loadKokoro() {
  const cache = join(
    resolve(process.env.APP_DATA_DIR || "./data/local"),
    "kokoro",
  );
  await mkdir(cache, { recursive: true });
  env.cacheDir = cache;
  model ??= KokoroTTS.from_pretrained(modelId, {
    dtype: "q8",
    device: "cpu",
  }).catch((error) => {
    model = undefined;
    throw error;
  });
  return model;
}

/** Reviewed homophone substitutions from the earlier eSpeak/Kokoro contrastive probe. */
export function pronunciationInput(
  text: string,
  sourceContext?: string,
): string | undefined {
  const sentence = sourceContext || text;
  const heteronyms = /\b(read|lead|wind|tear|record|present)\b/gi;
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

export function speechLocale(voice: SpeechOptions["voice"]): Accent {
  return voice === "bf_emma" ? "en-GB" : "en-US";
}

export function renderSpeech(
  text: string,
  { voice, speed }: SpeechOptions,
  signal: AbortSignal,
  context?: string,
) {
  const prepared = pronunciationInput(text, context);
  if (!prepared) return Promise.resolve(undefined);
  const assetKey =
    createHash("sha256")
      .update(JSON.stringify({ modelVersion, prepared, voice, speed }))
      .digest("hex") + ".wav";
  const operation = queue.then(async () => {
    signal.throwIfAborted();
    const directory = mediaFolder();
    await mkdir(directory, { recursive: true });
    const target = join(directory, assetKey);
    try {
      await access(target);
      return assetKey;
    } catch {
      /* Cache miss. */
    }
    const tts = await loadKokoro();
    const audio = await tts.generate(prepared, { voice, speed });
    await writeMedia(target, new Uint8Array(audio.toWav()));
    return assetKey;
  });
  queue = operation.catch(() => {});
  return operation;
}
