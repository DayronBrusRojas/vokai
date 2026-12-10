import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, platform, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { loadKokoro } from "../src/providers/kokoro.ts";

const data = resolve(process.env.APP_DATA_DIR || "./data/local");
const path = join(data, "kokoro-benchmark");
await mkdir(path, { recursive: true });
const voice = "af_heart";
const samples = [
  [
    "fox",
    "A red fox crossed the path at dawn.",
    "The fox hid behind the quiet barn.",
  ],
  [
    "branch",
    "She stepped over a fallen branch.",
    "A small bird landed on the branch.",
  ],
  [
    "trail",
    "We followed the trail through the woods.",
    "The trail ends beside the lake.",
  ],
  [
    "lantern",
    "The lantern glowed outside the cabin.",
    "I carried a lantern into the room.",
  ],
  [
    "cabin",
    "We found a cabin near the stream.",
    "The small cabin has a wooden door.",
  ],
  [
    "glimpse",
    "He caught a glimpse of the mountains.",
    "She saw a glimpse of light in the distance.",
  ],
  [
    "gravel",
    "The bicycle rolled across the gravel.",
    "Gravel covered the path outside the school.",
  ],
  [
    "fence",
    "A cat jumped over the fence.",
    "They painted the old fence on Saturday.",
  ],
  [
    "threshold",
    "She paused at the threshold.",
    "The dog slept across the threshold.",
  ],
  [
    "shelter",
    "They built a shelter from the rain.",
    "We took shelter beneath a large tree.",
  ],
];
const rssBefore = process.memoryUsage().rss;
let rssPeak = rssBefore;
const timer = setInterval(() => {
  rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
}, 50);
const start = performance.now();
const cpuStart = process.cpuUsage();
try {
  const model = await loadKokoro();
  const initMs = Math.round(performance.now() - start);
  const rssLoaded = process.memoryUsage().rss;
  const synthesisStart = performance.now();
  const timings: number[][] = [];
  let wavBytes = 0;
  for (const [i, sample] of samples.entries()) {
    const duration: number[] = [];
    for (const [j, text] of sample.entries()) {
      const t = performance.now();
      const wav = new Uint8Array(
        (await model.generate(text, { voice, speed: 1 })).toWav(),
      );
      duration.push(Math.round(performance.now() - t));
      wavBytes += wav.byteLength;
      rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
      await writeFile(join(path, i + "-" + j + ".wav"), wav);
    }
    timings.push(duration);
    console.log("Tarjetas: " + (i + 1) + "/10");
  }
  const synthesisMs = Math.round(performance.now() - synthesisStart);
  const elapsed = Math.round(performance.now() - start);
  const cpu = process.cpuUsage(cpuStart);
  const cache = join(data, "kokoro");
  async function size(directory: string): Promise<number> {
    let bytes = 0;
    for (const child of await readdir(directory, { withFileTypes: true })) {
      const full = join(directory, child.name);
      bytes += child.isDirectory() ? await size(full) : (await stat(full)).size;
    }
    return bytes;
  }
  const mean = (times: number[]) =>
    Math.round(times.reduce((sum, time) => sum + time, 0) / times.length);
  const result = {
    platform: platform(),
    cpu: cpus()[0].model,
    availableCores: availableParallelism(),
    machineRamBytes: totalmem(),
    rssBefore,
    rssLoaded,
    rssPeak,
    processLifetimePeakRssBytes: process.resourceUsage().maxRSS * 1024,
    cpuMs: Math.round((cpu.user + cpu.system) / 1000),
    averageCpuPercentOfOneCore: Math.round(
      (cpu.user + cpu.system) / elapsed / 10,
    ),
    initMs,
    meanWordMs: mean(timings.map((card) => card[0])),
    meanSentenceMs: mean(timings.flatMap((card) => card.slice(1))),
    synthesisMs,
    elapsed,
    modelCacheBytes: await size(cache),
    wavBytes,
    timings,
  };
  await writeFile(join(path, "result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally {
  clearInterval(timer);
}
