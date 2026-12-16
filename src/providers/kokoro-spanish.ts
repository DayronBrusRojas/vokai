import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { Tensor } from "@huggingface/transformers";
import { mediaFolder, writeMedia } from "../storage/media.ts";
import { loadKokoro } from "./kokoro.ts";

const execFileAsync = promisify(execFile);

const VOICE_BASE_URL =
  "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices";
const SPANISH_AUDIO_VERSION = "kokoro-es-v1-q8";
const SAMPLE_RATE = 24_000;

export const KOKORO_SPANISH_VOICES = {
  ef_dora: {
    id: "ef_dora",
    label: "Dora · Español (femenina)",
  },
  em_alex: {
    id: "em_alex",
    label: "Alex · Español (masculina)",
  },
  em_santa: {
    id: "em_santa",
    label: "Santa · Español (narrador)",
  },
} as const;

export type KokoroSpanishVoice = keyof typeof KOKORO_SPANISH_VOICES;

const voiceCache = new Map<KokoroSpanishVoice, Promise<Float32Array>>();
let espeakAvailable: Promise<boolean> | undefined;
let spanishSpeechTail: Promise<unknown> = Promise.resolve();

// Allowed symbols in Kokoro-82M-v1.0 tokenizer.json vocabulary
const KOKORO_VALID_CHARS = new Set([
  ";",
  ":",
  ",",
  ".",
  "!",
  "?",
  "—",
  "…",
  '"',
  "(",
  ")",
  "“",
  "”",
  " ",
  "̃",
  "ʣ",
  "ʥ",
  "ʦ",
  "ʨ",
  "ᵝ",
  "ꭧ",
  "A",
  "I",
  "O",
  "Q",
  "S",
  "T",
  "W",
  "Y",
  "ᵊ",
  "a",
  "b",
  "c",
  "d",
  "e",
  "f",
  "h",
  "i",
  "j",
  "k",
  "l",
  "m",
  "n",
  "o",
  "p",
  "q",
  "r",
  "s",
  "t",
  "u",
  "v",
  "w",
  "x",
  "y",
  "z",
  "ɑ",
  "ɐ",
  "ɒ",
  "æ",
  "β",
  "ɔ",
  "ɕ",
  "ç",
  "ɖ",
  "ð",
  "ʤ",
  "ə",
  "ɚ",
  "ɛ",
  "ɜ",
  "ɟ",
  "ɡ",
  "ɥ",
  "ɨ",
  "ɪ",
  "ʝ",
  "ɯ",
  "ɰ",
  "ŋ",
  "ɳ",
  "ɲ",
  "ɴ",
  "ø",
  "ɸ",
  "θ",
  "œ",
  "ɹ",
  "ɾ",
  "ɻ",
  "ʁ",
  "ɽ",
  "ʂ",
  "ʃ",
  "ʈ",
  "ʧ",
  "ʊ",
  "ʋ",
  "ʌ",
  "ɣ",
  "ɤ",
  "χ",
  "ʎ",
  "ʒ",
  "ʔ",
  "ˈ",
  "ˌ",
  "ː",
  "ʰ",
  "ʲ",
  "↓",
  "→",
  "↗",
  "↘",
  "ᵻ",
]);

export function normalizeSpanishKokoroIpa(raw: string) {
  const normalized = raw
    .replaceAll("\u0361", "") // strip tie bars (t͡ʃ -> tʃ)
    .replaceAll("\u035C", "")
    .replaceAll("tʃ", "ʧ")
    .replaceAll("dʒ", "ʤ")
    .replaceAll("g", "ɡ")
    .replaceAll("ʎ", "ʝ")
    .replaceAll("¡", "")
    .replaceAll("¿", "")
    .replaceAll("«", '"')
    .replaceAll("»", '"')
    .replace(/\s+/gu, " ")
    .trim();

  let filtered = "";
  for (const char of normalized) {
    if (KOKORO_VALID_CHARS.has(char)) filtered += char;
  }
  return filtered.replace(/\s+([;:,.!?])/g, "$1").trim();
}

function hasEspeakNg(): Promise<boolean> {
  espeakAvailable ??= execFileAsync("espeak-ng", ["--version"], {
    timeout: 3000,
  })
    .then(() => true)
    .catch(() => false);
  return espeakAvailable;
}

const ACCENT_MAP: Record<string, string> = {
  á: "a",
  é: "e",
  í: "i",
  ó: "o",
  ú: "u",
  ü: "u",
};

const SPANISH_STRONG_VOWELS = new Set(["a", "e", "o"]);
const SPANISH_VOWELS = new Set([
  "a",
  "e",
  "i",
  "o",
  "u",
  "á",
  "é",
  "í",
  "ó",
  "ú",
  "ü",
]);
const UNSTRESSED_WORDS = new Set([
  "el",
  "la",
  "los",
  "las",
  "un",
  "una",
  "unos",
  "unas",
  "de",
  "del",
  "al",
  "a",
  "en",
  "con",
  "por",
  "para",
  "sin",
  "su",
  "sus",
  "mi",
  "mis",
  "tu",
  "tus",
  "me",
  "te",
  "se",
  "lo",
  "le",
  "les",
  "nos",
  "y",
  "o",
  "que",
  "ni",
  "pero",
  "si",
]);

function spanishWordToIpa(rawWord: string): string {
  const word = rawWord.toLowerCase();
  if (!word) return "";

  const phones: { value: string; vowel: boolean; accented: boolean }[] = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const next = word[i + 1] ?? "";
    const prev = word[i - 1] ?? "";

    if (ch === "h") continue;
    if (ch === "c" && next === "h") {
      phones.push({ value: "ʧ", vowel: false, accented: false });
      i++;
      continue;
    }
    if (ch === "l" && next === "l") {
      phones.push({ value: "ʝ", vowel: false, accented: false });
      i++;
      continue;
    }
    if (ch === "r" && next === "r") {
      phones.push({ value: "r", vowel: false, accented: false });
      i++;
      continue;
    }
    if (ch === "q" && next === "u") {
      phones.push({ value: "k", vowel: false, accented: false });
      i++;
      continue;
    }
    if (ch === "g" && next === "u" && /[eéií]/.test(word[i + 2] ?? "")) {
      phones.push({
        value: i === 0 || prev === "n" ? "ɡ" : "ɣ",
        vowel: false,
        accented: false,
      });
      i++;
      continue;
    }
    if (ch === "c" && /[eéií]/.test(next)) {
      phones.push({ value: "s", vowel: false, accented: false });
      continue;
    }
    if (ch === "c") {
      phones.push({ value: "k", vowel: false, accented: false });
      continue;
    }
    if (ch === "g" && /[eéií]/.test(next)) {
      phones.push({ value: "x", vowel: false, accented: false });
      continue;
    }
    if (ch === "g") {
      phones.push({
        value: i === 0 || prev === "n" ? "ɡ" : "ɣ",
        vowel: false,
        accented: false,
      });
      continue;
    }
    if (ch === "j") {
      phones.push({ value: "x", vowel: false, accented: false });
      continue;
    }
    if (ch === "ñ") {
      phones.push({ value: "ɲ", vowel: false, accented: false });
      continue;
    }
    if (ch === "z") {
      phones.push({ value: "s", vowel: false, accented: false });
      continue;
    }
    if (ch === "v" || ch === "b") {
      phones.push({
        value: i === 0 || prev === "m" || prev === "n" ? "b" : "β",
        vowel: false,
        accented: false,
      });
      continue;
    }
    if (ch === "d") {
      phones.push({
        value: i === 0 || prev === "n" || prev === "l" ? "d" : "ð",
        vowel: false,
        accented: false,
      });
      continue;
    }
    if (ch === "r") {
      const trill = i === 0 || prev === "n" || prev === "l" || prev === "s";
      phones.push({ value: trill ? "r" : "ɾ", vowel: false, accented: false });
      continue;
    }
    if (ch === "x") {
      phones.push({ value: "k", vowel: false, accented: false });
      phones.push({ value: "s", vowel: false, accented: false });
      continue;
    }
    if (ch === "y") {
      if (i === word.length - 1 && !SPANISH_VOWELS.has(prev)) {
        phones.push({ value: "i", vowel: true, accented: false });
      } else if (i === word.length - 1) {
        phones.push({ value: "j", vowel: false, accented: false });
      } else {
        phones.push({ value: "ʝ", vowel: false, accented: false });
      }
      continue;
    }
    if (SPANISH_VOWELS.has(ch)) {
      const base = ACCENT_MAP[ch] ?? ch;
      const accented =
        ch === "á" || ch === "é" || ch === "í" || ch === "ó" || ch === "ú";
      // Semi-vowel glides in diphthongs (e.g. "bien", "fuego")
      const nextBase = ACCENT_MAP[next] ?? next;
      if (
        !accented &&
        (base === "i" || base === "u") &&
        SPANISH_STRONG_VOWELS.has(nextBase)
      ) {
        phones.push({
          value: base === "i" ? "j" : "w",
          vowel: false,
          accented: false,
        });
      } else {
        phones.push({ value: base, vowel: true, accented });
      }
      continue;
    }
    if (/[fklmnpst]/.test(ch)) {
      phones.push({ value: ch, vowel: false, accented: false });
    }
  }

  const vowelIndices = phones
    .map((p, idx) => (p.vowel ? idx : -1))
    .filter((idx) => idx >= 0);

  if (vowelIndices.length > 0 && !UNSTRESSED_WORDS.has(word)) {
    let stressedVowelPos = phones.findIndex((p) => p.accented);
    if (stressedVowelPos < 0) {
      const endsWithVowelNS = /[aeiounsáéíóú]$/.test(word);
      stressedVowelPos =
        endsWithVowelNS && vowelIndices.length >= 2
          ? vowelIndices[vowelIndices.length - 2]
          : vowelIndices[vowelIndices.length - 1];
    }
    if (stressedVowelPos >= 0) {
      // Place stress mark before the consonant onset of the stressed syllable when possible
      const onset =
        stressedVowelPos > 0 && !phones[stressedVowelPos - 1].vowel
          ? stressedVowelPos - 1
          : stressedVowelPos;
      phones[onset] = {
        ...phones[onset],
        value: `ˈ${phones[onset].value}`,
      };
    }
  }

  return phones.map((p) => p.value).join("");
}

/** Deterministic Spanish G2P fallback (used if espeak-ng binary is unavailable). */
export function spanishTextToFallbackIpa(text: string): string {
  const tokens = text.match(/[\p{L}]+|[;:,.!?—…"()]+/gu) ?? [];
  const parts: string[] = [];
  for (const token of tokens) {
    if (/^[\p{L}]+$/u.test(token)) {
      const ipa = spanishWordToIpa(token);
      if (ipa) parts.push(ipa);
    } else {
      const punct = token.replace(/[¡¿]/g, "");
      if (punct && parts.length > 0) {
        parts[parts.length - 1] += punct;
      }
    }
  }
  return normalizeSpanishKokoroIpa(parts.join(" "));
}

export async function spanishTextToKokoroIpa(text: string): Promise<string> {
  const clean = text.replace(/\s+/gu, " ").trim();
  if (!clean) return "";

  if (await hasEspeakNg()) {
    try {
      const { stdout } = await execFileAsync(
        "espeak-ng",
        ["-v", "es-419", "--ipa", "-q", clean],
        { timeout: 10_000, maxBuffer: 2 * 1024 * 1024 },
      );
      const ipa = normalizeSpanishKokoroIpa(stdout.replace(/\r?\n+/g, " "));
      if (ipa) return ipa;
    } catch {
      // Fall back cleanly to deterministic Spanish G2P
    }
  }

  return spanishTextToFallbackIpa(clean);
}

async function loadSpanishVoice(
  voice: KokoroSpanishVoice,
): Promise<Float32Array> {
  let cached = voiceCache.get(voice);
  if (!cached) {
    cached = (async () => {
      const dir = join(
        resolve(process.env.APP_DATA_DIR || "./data/local"),
        "kokoro",
        "voices",
      );
      await mkdir(dir, { recursive: true });
      const filePath = join(dir, `${voice}.bin`);
      try {
        const bytes = await readFile(filePath);
        return new Float32Array(
          bytes.buffer,
          bytes.byteOffset,
          Math.floor(bytes.byteLength / 4),
        );
      } catch {
        // Download once from official HuggingFace Kokoro-82M-v1.0-ONNX repo
      }
      const response = await fetch(`${VOICE_BASE_URL}/${voice}.bin`);
      if (!response.ok) {
        throw new Error(
          `No se pudo descargar la voz en español (${voice}): HTTP ${response.status}`,
        );
      }
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      await writeFile(filePath, buffer);
      return new Float32Array(
        buffer.buffer,
        buffer.byteOffset,
        Math.floor(buffer.byteLength / 4),
      );
    })().catch((error) => {
      voiceCache.delete(voice);
      throw error;
    });
    voiceCache.set(voice, cached);
  }
  return cached;
}

export function splitSpanishForAudio(text: string, maxChars = 210): string[] {
  const clean = text.replace(/\s+/gu, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const segmenter = new Intl.Segmenter("es", { granularity: "sentence" });
  const sentences = [...segmenter.segment(clean)]
    .map((s) => s.segment.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      const clauses = sentence.split(/(?<=[,;—–:])\s+/u);
      let part = "";
      for (const clause of clauses) {
        if (part && part.length + clause.length + 1 > maxChars) {
          chunks.push(part);
          part = clause;
        } else {
          part = part ? `${part} ${clause}` : clause;
        }
      }
      if (part) chunks.push(part);
      continue;
    }
    if (current && current.length + sentence.length + 1 > maxChars) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function encodeWavPcm16(samples: Float32Array, sampleRate = SAMPLE_RATE) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true,
    );
    offset += 2;
  }
  return new Uint8Array(buffer);
}

export function renderSpanishSpeech(
  spanishText: string,
  options: { voice: KokoroSpanishVoice; speed: number },
  signal?: AbortSignal,
): Promise<string | undefined> {
  const clean = spanishText.replace(/\s+/gu, " ").trim();
  if (!clean) return Promise.resolve(undefined);

  const voice: KokoroSpanishVoice =
    options.voice in KOKORO_SPANISH_VOICES ? options.voice : "ef_dora";
  const speed = Math.max(0.7, Math.min(1.6, Number(options.speed) || 1));

  const assetKey =
    createHash("sha256")
      .update(
        JSON.stringify({
          v: SPANISH_AUDIO_VERSION,
          voice,
          speed: Number(speed.toFixed(2)),
          text: clean,
        }),
      )
      .digest("hex") + ".wav";

  const run = spanishSpeechTail.then(async () => {
    signal?.throwIfAborted();
    const directory = mediaFolder();
    await mkdir(directory, { recursive: true });
    const target = join(directory, assetKey);
    try {
      await access(target);
      return assetKey;
    } catch {
      // Cache miss -> synthesize with Kokoro Spanish voice
    }

    const [tts, voiceData] = await Promise.all([
      loadKokoro(),
      loadSpanishVoice(voice),
    ]);
    const chunks = splitSpanishForAudio(clean);
    const waveforms: Float32Array[] = [];
    const silenceSamples = Math.round(SAMPLE_RATE * 0.16);

    for (const chunk of chunks) {
      signal?.throwIfAborted();
      const ipa = await spanishTextToKokoroIpa(chunk);
      if (!ipa) continue;
      const { input_ids } = tts.tokenizer(ipa, { truncation: true });
      const tokenLen = Number(input_ids.dims.at(-1) ?? 2);
      const offset = 256 * Math.min(Math.max(tokenLen - 2, 0), 509);
      const style = new Tensor(
        "float32",
        voiceData.slice(offset, offset + 256),
        [1, 256],
      );
      const speedTensor = new Tensor("float32", [speed], [1]);
      const output = await tts.model({
        input_ids,
        style,
        speed: speedTensor,
      });
      const pcm = output.waveform.data as Float32Array;
      if (pcm.length > 0) waveforms.push(pcm);
    }

    if (!waveforms.length) return undefined;

    const totalLen =
      waveforms.reduce((sum, w) => sum + w.length, 0) +
      Math.max(0, waveforms.length - 1) * silenceSamples;
    const merged = new Float32Array(totalLen);
    let cursor = 0;
    for (let i = 0; i < waveforms.length; i++) {
      merged.set(waveforms[i], cursor);
      cursor += waveforms[i].length;
      if (i + 1 < waveforms.length) cursor += silenceSamples;
    }

    await writeMedia(target, encodeWavPcm16(merged, SAMPLE_RATE));
    return assetKey;
  });

  spanishSpeechTail = run.catch(() => undefined);
  return run;
}
