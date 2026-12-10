import { createRequire } from "node:module";
import { mkdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const directory = resolve("data/local/audio-spike");
const require = createRequire(resolve(directory, "package.json"));
const { KokoroTTS } = await import(
  pathToFileURL(require.resolve("kokoro-js")).href
);
const { phonemize } = await import(
  pathToFileURL(require.resolve("phonemizer")).href
);
const model = "onnx-community/Kokoro-82M-v1.0-ONNX";
const start = performance.now();
const tts = await KokoroTTS.from_pretrained(model, {
  dtype: "q8",
  device: "cpu",
  cache_dir: resolve(directory, "model-cache"),
});
console.log(JSON.stringify({ loadMs: Math.round(performance.now() - start) }));

const samples = [
  ["word", "sword", "af_heart"],
  ["source", "Mara drew her sword as the gate swung open.", "af_heart"],
  ["example", "The guard drew his sword when he heard footsteps.", "bf_emma"],
  ["lead", "They lead the way. The metal is lead.", "af_heart"],
  ["read", "I read it yesterday. I will read it again.", "af_heart"],
  ["wind", "The wind blew as I tried to wind the clock.", "af_heart"],
  ["tear", "A tear fell as he tried to tear the letter.", "af_heart"],
  ["lead-corrected", "They lead the way. The metal is led.", "af_heart"],
  ["read-corrected", "I red it yesterday. I will read it again.", "af_heart"],
];
await mkdir(directory, { recursive: true });
for (const [name, text, voice] of samples) {
  if (
    process.argv.includes("--corrections-only") &&
    !name.endsWith("-corrected")
  )
    continue;
  const start = performance.now();
  const file = resolve(directory, name + ".wav");
  const audio = await tts.generate(text, { voice, speed: 1 });
  await audio.save(file);
  const phones = await phonemize(
    text,
    voice.startsWith("b") ? "en-gb" : "en-us",
  );
  console.log(
    JSON.stringify({
      name,
      voice,
      phones,
      elapsedMs: Math.round(performance.now() - start),
      bytes: (await stat(file)).size,
      rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20),
    }),
  );
}
