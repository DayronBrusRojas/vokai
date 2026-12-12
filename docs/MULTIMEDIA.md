# Multimedia

The worker publishes validated linguistic cards before completing independent image and audio queues. Existing Kokoro caching, voices, contextual IPA and exact surface-form targeting are retained. A card's primary audio and IPA use the same surface form shown in study. Connected text accounts do not confer image rights; approved visuals remain cached by contextual sense and the independent generator retains its existing policy.

En la fase 7, el anverso reproduce la palabra cuando el audio automático está activo. Al revelar, se interrumpe el anverso y se encadenan palabra, oración y ejemplo según las preferencias. La pausa empieza con el evento `ended`. Cambiar de tarjeta, detener la reproducción o elegir un clip cancela la cola pendiente. Un clip ausente deja avanzar al siguiente. Si el navegador bloquea el inicio, **Activar audio** permite iniciarlo desde una acción del usuario. La pista contextual del anverso es opcional.

Las muestras de voz usan una frase fija y el mismo caché de WAV de Kokoro. La velocidad se aplica durante la reproducción. Una voz nueva se usa al crear mazos y las ampliaciones mantienen la voz del destino. Las preferencias se guardan en el navegador. Los WAV del usuario y las muestras renderizadas quedan en el volumen de medios.

Concrete retrieval can retry a different high-scoring, licensed candidate after a download failure. Commons and Openverse retain their checked licenses and source credits. Pexels and Pixabay require operator keys and attribution. Unsplash requires direct hotlinking and view attribution, so a separate adapter would need a different delivery path. Antigravity documents an image tool for its SDK. The isolated ACP text pilot disallows tool execution and has no independently authorized visual endpoint. Abstract illustrations remain pending or available for manual replacement. [Openverse](https://docs.openverse.org/api/reference/index.html) · [Pexels](https://www.pexels.com/api/documentation/) · [Pixabay](https://pixabay.com/api/docs/) · [Unsplash](https://unsplash.com/documentation#hotlinking) · [Antigravity SDK](https://antigravity.google/docs/sdk/tools/)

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

## Phase 2 · local benchmark and Phase 3 updates

Run the same benchmark on the target host using Node.js 24, the repository dependencies and a writable `APP_DATA_DIR`. The command is `node --env-file-if-exists=.env.local scripts/benchmark-kokoro.ts`. It synthesizes ten cards with distinct word, source and example clips and writes real WAVs and a JSON report. Warm each host's model cache first for a comparable run, and repeat with its intended worker and model load.

On Windows with an Intel Core 5 210H, 12 logical CPUs and about 15.6 GiB of physical RAM, Kokoro took 140.3 s for 30 clips, including 1.71 s to initialize with cached weights. Mean word synthesis was 3.36 s and mean sentence synthesis was 5.24 s. RSS was 95.5 MiB before load, 260 MiB after load and about 390 MiB at the process peak. It used 593 CPU-seconds, equivalent to roughly 4.23 logical cores over the elapsed time. Cache occupied 92.36 MB and WAVs occupied 6.13 MB.

### Founder audio approval and Phase 3 phonetics + contextual Kokoro

- **Founder decision**: Perceived Kokoro audio quality was approved by the founder for Phase 3. Kokoro remains the neural TTS engine across four selectable voices (`af_heart` US, `am_michael` US, `bf_emma` UK, `bm_george` UK) and configurable speeds (`0.8×`, `0.85×`, `1×`, `1.15×`, `1.2×`), with independent per-clip or whole-card regeneration inside the card editor.
- **CMUdict + Phonemizer boundary (`src/domain/phonetics.ts`)**: `cmu-pronouncing-dictionary@3.0.0` (135,155 entries, ISC license) resolves verified `en-US` IPA, stressed syllables, syllable separation and heteronym variants locally before any fallback. CMUdict pronunciations are **never** labeled as British (`en-GB`). `phonemizer` (`en-gb` / `en-us`) provides clearly labeled estimated IPA when a word or dialect is absent from CMUdict. Optional Spanish approximations are generated deterministically and clearly tagged as approximate.
- **Heteronym contextual synthesis (`src/providers/kokoro.ts`)**: Because baseline `eSpeak`/`phonemizer` mispronounced 6 of 8 heteronyms (`read`, `lead`, `wind`, `tear`, `record`, `present`, `close`, `live`), Vokai resolves the contextual pronunciation variant per sentence and splices the selected Kokoro phoneme string into sentence IDs via `tts.tokenizer(...)` and `tts.generate_from_ids(...)`.
- **Pending**: Oracle Cloud VPS resource benchmark and broader learner listening validation remain open.

### Phase 3 · Hybrid conceptual images (`src/domain/visuals.ts`)

Retrieval runs concurrently across Wikimedia Commons (`filetype:bitmap` with categories/descriptions), Wikipedia `pageimages` + `extmetadata`, and Openverse (`mature=false`, license allowlist, 3.5 s timeout + 60 s 504 circuit breaker), reusing user-approved assets in `vokai_approved_visual`. Candidates require title match, safety/off-topic blocklist filtering and optional `VisionProvider` assessment when configured (`gemini`), leaving a clean no-image card whenever relevance or licensing is uncertain. Live 8-word probe (`node --experimental-strip-types scripts/probe-visuals.ts`, 12 s total):

| Test case | Status | Source & License | Matched asset title / behavior |
| --- | --- | --- | --- |
| `telescope` | Attached | Wikimedia Commons · CC BY-SA 4.0 | `File:Antique Telescope at the Quito Astronomical Observatory 004.JPG` |
| `whisper` | Attached | Wikimedia Commons · CC BY 2.0 | `File:Whisper In My Ear (4936520119).jpg` |
| `hesitate` | Attached | Wikimedia Commons · CC BY 2.0 | `File:Henry Charles Fehr (1867–1940) - Hesitation (1901) (11342429996).png` |
| `overwhelmed` | Attached | Wikipedia PageImages · CC0 | `File:Headache-1557872 960 720.jpg` |
| `struggle` | Attached | Wikimedia Commons · Public domain | `File:Wrestling - Sikeston, MO 1938 - 1.jpg` |
| `sneak` | Clean absence (`no-image`) | — | Intentionally rejected unrelated `File:Dunnock (11294658643).jpg` |
| `draw` (`draw a sword`) | Attached | Wikimedia Commons · CC0 | `File:An Infantryman Drawing his Sword MET DP820356.jpg` |
| `give up` | Attached | Wikimedia Commons · Public domain | `File:Niehoff under white flag surrendering Breslau.jpg` |

Inside the card editor (**Imagen conceptual**), learners can search candidates manually by concept query, click among up to 6 scored thumbnails, auto-select, upload custom `JPEG`/`PNG`/`WebP` images (magic-byte verified up to 2 MB), remove images or inspect license/attribution links.

See the accompanying [raw benchmark](kokoro-benchmark.json).

## Phase 5 · Native Antigravity image probe

Google's CLI changelog describes inline base64 previews from `generate_image` in ACP. On the isolated Vokai runtime, `agy` reported **1.5.28** and the authenticated ACP session offered **Gemini 4 Hydrogen**. The runtime kept strict permissions, disabled Google One credit use and denied shell, browser, file and MCP actions. The ordinary Vokai text transport rejects tool calls.

The one-shot ACP probe used a fresh temporary directory and an approval handler scoped to the official `generate_image` tool. It requested an educational illustration of a person pausing before opening a door. The response ended with `end_turn` and emitted zero tool calls, permission requests or image payloads. There were no image bytes to validate or store. This establishes the outcome on the installed runtime and connected account. Google's changelog leaves mode and entitlement requirements unspecified. The SDK documents a separate authentication surface. [Antigravity CLI changelog](https://antigravity.google/docs/changelog/?tab=cli) · [ACP](https://antigravity.google/docs/ide/extensions/acp/) · [SDK authentication](https://antigravity.google/docs/sdk/authentication/)

Vokai uses licensed retrieval for concrete senses and leaves unmet illustration requests pending. Approved sense assets carry their source and license. The learner can review candidates or upload an image. Pexels and Pixabay adapters require operator-provided credentials. Unsplash requires view reporting and hotlinking. Codex web connection still requires an approved integration for Vokai. [Pexels](https://www.pexels.com/api/documentation/) · [Pixabay](https://pixabay.com/api/docs/) · [Unsplash](https://unsplash.com/documentation#hotlinking)

The worker reuses a single Kokoro initialization promise and serializes synthesis. Disk cache keys include the normalized speech plan, pronunciation variant, model version, voice and speed. The installed `kokoro-js` API consumes one utterance per `generate` or `generate_from_ids` call and returns one audio object. Concatenating unrelated clips would change prosody and clip boundaries. Generation retains the q8 model, contextual phoneme overrides and the three separate utterances.

## Phase 5.1 · Retrieval and synthesis

The historical 100-card deck had 81 `generate` results pending on capability, 12 `search` results without qualifying candidates, two search timeouts, and five omitted images. A rerun of the original concrete *warehouse* card queried `industrial warehouse shelves boxes`. Wikimedia Commons returned one candidate, Openverse ten and Wikipedia three. The same relevance and persistence path downloaded one Wikipedia CC0 image. This shows that licensed retrieval works for the concrete sense. It does not identify the exact reason that historical request returned no match. The five-card run recorded five provider calls, two provider errors, a timeout and no candidates. New job metrics distinguish returned candidates, filtered candidates, provider failures, timeouts and failed downloads. Search inputs and final reasons remain on the workspace-scoped card. The relevance and license rules remain in force.

The official desktop app and Python SDK describe generation and returned files. The SDK's cloud image model requires a Developer API key or Enterprise credentials, while its local mode requires a local model. The authorized ACP route uses the personal account and has no verified image-producing result for the installed runtime. A changelog entry describing inline ACP previews does not establish account or mode eligibility. Vokai keeps visual generation pending under that connection. [SDK image tools](https://antigravity.google/docs/sdk/tools/#web-tools-and-image-generation) · [SDK authentication](https://antigravity.google/docs/sdk/authentication/) · [ACP](https://antigravity.google/docs/ide/extensions/acp/) · [CLI changelog](https://antigravity.google/docs/changelog/?tab=cli)

Reader word audio uses the worker's prioritized Kokoro queue. Saving can prepare the default voice in the background. Matching voice and speed allow reuse in a deck. Other voice settings go through the same synthesis and cache path. [Measured timings](PERFORMANCE.md#phase-51--smart-reader)

### Phase 6 · Images on generated decks

The automatic chapter sample published three cards with three pending illustrations and zero image-provider calls. Those cards followed the action or abstract generation route, which still requires an authorized visual provider. The reader sample selected the concrete sense of *warehouse*. It searched ten provider queries, received 13 candidates, rejected three, recorded two provider errors and attached one CC BY-SA 4.0 image. The browser rendered the saved asset on the answer side. This verifies retrieval, persistence and display for a concrete noun in a real generated deck. Native ACP image generation remains unverified. [Consumer-flow measurements](PERFORMANCE.md#phase-6--consumer-flow)

## Phase 6.1 · Comprobación de rutas visuales

Los registros de la muestra automática confirman que *doubtful*, *recover* y el sentido abstracto de *perspective* se asignaron a ilustración. El lector asignó *warehouse* a búsqueda. Ambos recorridos usan el mismo clasificador y la misma resolución de imágenes. La diferencia observada corresponde al sentido de cada palabra y a la disponibilidad de un generador o verificador visual autorizado.

El clasificador daba prioridad a la etiqueta `generate` del modelo incluso para un sustantivo físico reconocido respaldado por su definición. Ahora ese caso conserva la búsqueda documental. La prueba automática de regresión hace que el modelo de prueba sugiera `generate` para *telescope* y comprueba la ruta de búsqueda. Los significados figurados y las acciones conservan su estrategia.

Una prueba pequeña con Wikimedia Commons y Wikipedia recuperó y guardó una foto de un farol Petromax para *lantern* con CC BY-SA 4.0, tras dos llamadas de búsqueda. *Hesitate* quedó pendiente, sin llamadas a búsqueda ni una imagen adjunta. La prueba no requirió solicitudes al agente. Las cinco portadas editoriales y los recursos de la demo se almacenan aparte del motor didáctico.
