import { execFileSync } from "node:child_process";
import { access, copyFile, mkdir, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  storyAudio,
  storyAudioVersion,
  storyVoice,
} from "../app/components/landing/story-audio-data.ts";
import {
  KOKORO_VOICES,
  renderSpeech,
  type KokoroVoice,
} from "../src/providers/kokoro.ts";
import { mediaFolder } from "../src/storage/media.ts";

const ffmpeg = process.env.VOKAI_FFMPEG || "ffmpeg";
const output = resolve("public/vokai/story/audio", storyAudioVersion);
const samples = resolve("data/local/landing-audio", storyAudioVersion);
const compare = process.argv.includes("--samples");
const voices: KokoroVoice[] = compare
  ? (Object.keys(KOKORO_VOICES) as KokoroVoice[])
  : [storyVoice];
const signal = new AbortController().signal;

for (const voice of voices) {
  const destination = compare ? join(samples, voice) : output;
  await mkdir(destination, { recursive: true });
  await mkdir(output, { recursive: true });
  for (const [name, copy] of Object.entries(storyAudio)) {
    const filename = `${name}.mp3`;
    const target = join(destination, filename);
    const exists = await access(target).then(
      () => true,
      () => false,
    );
    if (!exists) {
      const asset = await renderSpeech(copy, { voice, speed: 1 }, signal);
      if (!asset)
        throw new Error(`Kokoro no devolvió audio para ${voice}/${name}`);
      const temporary = join(destination, `.${name}-${process.pid}.mp3`);
      try {
        execFileSync(
          ffmpeg,
          [
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-n",
            "-i",
            join(mediaFolder(), asset),
            "-af",
            "areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-52dB:start_silence=0.14,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-52dB:start_silence=0.05,loudnorm=I=-18:TP=-2:LRA=7",
            "-ar",
            "24000",
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "64k",
            temporary,
          ],
          { stdio: "inherit" },
        );
        await rename(temporary, target);
      } finally {
        await rm(temporary, { force: true });
      }
    }
    if (compare && voice === storyVoice)
      await copyFile(target, join(output, filename));
    console.log(`${voice}/${filename}`);
  }
}
