# Multimedia

Sources reviewed 2026-12-10. Audio and conceptual images are core capabilities. The probes exercise generation and retrieval. Wiring them into the deck is next.

## Spike B · Kokoro on Windows

[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) publishes Apache-licensed weights. [kokoro-js](https://github.com/hexgrad/kokoro/blob/main/kokoro.js/README.md) supports Node CPU and browser WASM/WebGPU. The probe used Windows, Node 24, kokoro-js 1.2.1, CPU and q8. The cached ONNX weights occupied 92,361,116 bytes, excluding runtime and support assets. The first observed model load was 11.0 s and cached loads took 1.3–2.1 s. Process RSS after observed renders ranged from about 275 to 338 MiB.

| Sample | Voice | WAV duration | Render and phoneme check |
| --- | --- | --- | --- |
| sword | af_heart · US | 1.350 s | 6.27 s |
| Mara drew her sword as the gate swung open. | af_heart · US | 3.325 s | 13.14 s |
| The guard drew his sword when he heard footsteps. | bf_emma · UK | 3.200 s | 12.78 s |

FFprobe identified mono float PCM at 24 kHz. The baseline generated seven WAVs and tested four heteronyms. Diagnostic phonemes matched both meanings of `wind` and `tear`. The baseline gave the same vowel to both uses of `lead` and the present vowel to past `read`. Reviewed homophone speech inputs fixed the diagnostic phonemes and emitted replacement WAVs in 3.23 s and 3.36 s. Display text remains unchanged. This is phoneme and file verification. The recording device still needs a listening pass.

```bash
npm install --prefix data/local/audio-spike --no-audit --no-fund kokoro-js@1.2.1
node scripts/spike-audio.mjs
node scripts/spike-audio.mjs --corrections-only
```

Keep one persistent CPU worker and cache by voice, dialect, speed, model version, normalized speech input and pronunciation adjustment. Retain WAV for debugging and test Opus for smaller playback assets. WASM and WebGPU were not benchmarked. The agent panel cannot fetch remote model weights, and the tested weights exceed practical package limits. Users can import authorized local audio through a file picker. For [browser speech](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis), choose an available English voice, set accent and rate, and visibly indicate the fallback. Gate heteronyms on known pronunciation. [Gemini TTS pricing](https://ai.google.dev/gemini-api/docs/pricing) lists some free speech modes, subject to model and project eligibility. Video is a later extension.

## Spike C · Visual assets

The Visual Director produces a sense ID, concept, primary and alternative queries, generation prompt, relevance criteria and suitability. Order: manual replacement, reusable approved asset, authorized search, relevance review, authorized free or local generation, then a clean absence. Verify license and attribution at the original source even for [Openverse](https://docs.openverse.org/packages/js/api_client/index.html). See [Wikimedia reuse](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia). Cache asset fingerprints and rights. Keep raw provider markup out of UI. Benchmark a local image model only after evaluating memory, license and relevance. A connected generator needs an official no-additional-cost surface.

The live search/download chose Jacob Matthias Weyer's [An Infantryman Drawing his Sword](https://commons.wikimedia.org/wiki/File:An_Infantryman_Drawing_his_Sword_MET_DP803127.jpg), The Metropolitan Museum of Art, CC0. The pose and emerging blade were checked in the thumbnail. The scabbard is subtle at card size. The selector approved this specific image after review, without claiming automated visual QA. It downloaded 83,895 bytes in 2.70 s including search. Reproduce with `node scripts/spike-image.ts`.

## Phase 2 · local benchmark and production placement

Run the same benchmark on the target host using Node.js 24, the repository dependencies and a writable APP_DATA_DIR. The command is node --env-file-if-exists=.env.local scripts/benchmark-kokoro.ts. It synthesizes ten cards with distinct word, source and example clips and writes real WAVs and a JSON report. Warm each host's model cache first for a comparable run, and repeat with its intended worker and model load.

On Windows with an Intel Core 5 210H, 12 logical CPUs and about 15.6 GiB of physical RAM, Kokoro took 140.3 s for 30 clips, including 1.71 s to initialize with cached weights. Mean word synthesis was 3.36 s and mean sentence synthesis was 5.24 s. RSS was 95.5 MiB before load, 260 MiB after load and about 390 MiB at the process peak. It used 593 CPU-seconds, equivalent to roughly 4.23 logical cores over the elapsed time. Cache occupied 92.36 MB and WAVs occupied 6.13 MB. Other local services were running during part of the measurement. These are local observations rather than a VPS sizing guarantee.

Inputs with verified contextual rules can use a reviewed pronunciation override. For ambiguous read, lead, wind and tear without a matching rule, and for record and present pending verified coverage, the worker leaves the affected clip unavailable rather than guessing. The optional device voice does not persist a file. Broad pronunciation listening review, browser throughput comparison and the Oracle VPS benchmark remain pending.

See the accompanying [raw benchmark](kokoro-benchmark.json). Image retrieval uses contextual queries and matching title metadata as a conservative heuristic. It stores matched, license-allowlisted Wikimedia thumbnails and attribution. Manual visual approval and image regeneration are future workflow capabilities.
