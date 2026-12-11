# Generation workflow

```mermaid
flowchart LR
  URL[Public URL] --> EX[Extract and classify document]
  EX --> VM[Mine base lemmas and evidence]
  VM -->|Automatic deck| EN[Enrich and translate in batches]
  VM --> PREVIEW[Preview, choose candidates and confirm]
  PREVIEW --> EN
  PASTE[Paste or supported document] --> DIRECT[Mine vocabulary]
  SAVED[Saved reading senses] --> EN
  DIRECT --> EN
  EN --> PH[CMUdict IPA & heteronym match]
  PH --> PUBLISH[Publish validated cards]
  PUBLISH --> IMG[Search & score images + reuse]
  PUBLISH --> TTS[Kokoro contextual WAVs]
  PUBLISH --> REV[4-rating review & study toggles]
```

- **Input** Pasted text, public HTTPS reading URL or a supported TXT, DOCX, EPUB or text PDF document. The worker normalizes text into stable sentence IDs and UTF-16 offsets. A request can ask for 1–100 cards, bounded by the grounded candidates in the reading.
- **Sentence segmentation** Uses stable English sentence IDs and UTF-16 offsets, with bounded windows for long sentences. Cards cite an exact, usually 8–25-word excerpt centered on the studied form. Translation and Kokoro use that excerpt. The full sentence remains available as evidence, with ellipses added only by the display.
- **Web analysis** Remove marked navigation, advertising, hidden HTML and duplicates. Keep author and translation credits as provenance. Trust explicit paragraph markup only for a recognized reader with complete order declarations, and use agent classification for unmarked pages. Preview counts distinguish recovered and cleaned words, reviewed paragraphs, and unique candidate lemmas.
- **Bounds and timings** `VOKAI_WEB_ANALYSIS_CHARS` defaults to 60,000. A cap or ambiguous extraction is reported. The worker mines successive windows across the chapter and interleaves their best candidates. It stores coverage and estimated CEFR labels. Reading time uses 180 words per minute and the new-lemma filter uses the current library.
- **LLM stage one** (`prompts/vocabulary/v2.md`) Select base dictionary lemmas paired with exact substring occurrences (`form` + `sentenceId`). Passages are always treated as untrusted data.
- **LLM stage two & translation** (`prompts/{context,examples,visual,validation}/v2.md` -> `prompts/translation/v2.md`) Disambiguate contextual sense, pick heteronym pronunciation variant when multi-entry CMUdict matches exist, generate English example & concrete 3–4 word visual cues, then run a separate Spanish translation pass. Reject non-translations, missing target roots, or duplicate sentences.
- **Phonetics & audio** (`src/domain/phonetics.ts` + `src/providers/kokoro.ts`) Resolve verified `en-US` IPA, stress, syllable split, and deterministic `HETERONYM_RULES` priority (`read`, `lead`, `wind`, `tear`, `record`, `present`, `close`, `live`) before LLM variant fallback, keeping `en-GB` estimation distinct from CMUdict US entries. Render Kokoro WAVs (`af_heart`, `am_michael`, `bf_emma`, `bm_george`) with contextual phoneme splicing for heteronyms.
- **Media & publication** (`src/domain/visuals.ts` + `src/workflow/generate.ts`) Query Wikimedia Commons (`filetype:bitmap`), Wikipedia PageImages and Openverse (3.5 s timeout + 60 s breaker), reuse `vokai_approved_visual`, filter noise/safety/off-topic diagrams, and store verified cache keys (`media/` max 2 MB). Publish progressively in batches starting at 2 cards to reduce time to first card (TTFC), retaining validated cards on retry.

## Phase 4 checkpoints

- A generation stores the selected text and grounded candidates before enrichment. Pasted text accepts up to 60,000 characters. A URL deck reuses the confirmed preview and sends the agent the context for each batch. The same valid preview can support multiple independent deck requests.
- The Antigravity fast path uses an opening batch of four and later batches of up to eight. It combines meanings, examples, translations and visual cues and repairs invalid fields individually. The runtime reuses its isolated ACP subprocess, with a new session for each request. Linguistic work continues while one image operation and one Kokoro operation independently process previously published cards. Individual media checkpoints preserve card evidence and the other lane's state.
- The first linguistic batch is committed before media. Image and Kokoro audio queues can run in parallel and checkpoint per card. Failed audio or image leaves the validated card usable. Failed translations are retried individually. A new deck can be studied while the worker runs.
- Pausing revokes the worker lease and keeps cards and plan. Resuming uses the saved plan and keeps existing card IDs and study state. Cancellation ends the job and retains validated cards. A completed standalone deck can retry the recorded failed candidates individually as a batch. A worker lease prevents stale writes after interruption, while clean shutdown requeues the job. A destination deck receives its appended cards when the generation finishes.

## Verified Phase 2 and Phase 3 runs

- **Phase 3.3 web smoke on local Qwen 4B**: Wikipedia's article “Gravel” produced a partial preview with 901 words, 372 distinct words and 60 sentences. Access took 0.49 s, extraction 0.13 s, cleanup 0.003 s, classification 68.54 s and vocabulary 143.14 s. Confirming one card took 128.83 s and preserved the stored quote, with 0 ms spent re-mining. The run produced three Kokoro WAVs and one image. The browser opened the study session and saved a rating. These timings describe one run and do not predict longer chapters.
- **Founder URL diagnostic only**: the extractor received the chapter HTML, detected translator credits and interleaved insertions, and marked coverage as partial. The flow did not start a replacement generation for that chapter. Automatic tests use original fixture prose.

- **Phase 2 live smoke**: Verified single-card generation (`telescope -> telescopio`), Kokoro WAV decode, Wikipedia gravel extraction, and idempotent `"Bien"` review storage.
- **Phase 3 10-card chapter benchmark** (`node --experimental-strip-types scripts/probe-chapter.ts http://127.0.0.1:3172` with local `llama.cpp` `qwen3-4b-q4` on CPU and Kokoro CPU):
  - **Cards & media verified**: **10 tarjetas** (`peer`, `whisper`, `draw`, `hinge`, `rust`, `silence`, `threshold`, `vault`, `gate`, `record`), **27 WAV** audios validados (HTTP 200 RIFF), **10 imágenes** con licencia validada (`Wikimedia Commons`, `Wikipedia`, `Openverse`), más 1 advertencia de ejemplo omitido (`shelves`) y replay idempotente de repaso verificado.
  - **Heterónimos y lemas**: 10/10 lemas base normalizados y sustantivo `record` resuelto con IPA `/ˈrɛ.kərd/` (`RE-kerd`). Con el modelo local de 4B persistieron dos matices traducibles editables en UI (`scabbard -> escudo` y `hinges -> articulación`).
  - **Tiempos por etapa medidos** (CPU local): extracción **15 ms**, mining **69.405 s**, enriquecimiento LLM **369.319 s**, traducción **164.123 s**, fonética **0.406 s**, búsqueda/caché de imágenes **28.479 s**, síntesis/caché de audio **38.129 s**; primera tarjeta visible (**TTFC**) en **206.687 s** (cliente la observó a los **208.568 s**); total pipeline **670.204 s** (cliente **672.321 s** / ~11 min 12 s).
  - Run [smoke-live.ts](../scripts/smoke-live.ts), [probe-visuals.ts](../scripts/probe-visuals.ts), or [probe-chapter.ts](../scripts/probe-chapter.ts) against running PostgreSQL (`UTF8`), the authorized agent runtime, the worker and web processes.

## Phase 5 reader workflow

`Lecturas` imports independently of deck creation. URL imports use the existing public-source extraction with a reader-specific job intent. Recognized markup cleans deterministically. Ambiguous blocks may use the authorized agent and preserve conservative coverage when the result is uncertain. File adapters map their ordered content into the same chapter and paragraph representation.

Each lookup uses an occurrence in the saved source and sends a bounded citation to the pilot. The resolution is stored by workspace and occurrence and includes lemma, part of speech, Spanish sense and source translation. Selections store their own editable Spanish gloss. A reader deck constructs its candidate plan in the same transaction as the generation job and retains the reading coordinates and source attribution. It enters enrichment directly with the saved senses and translations. The worker checkpoints the linguistic result, attachments and audio separately.

See the [reader guide](READER.md), [measurements](PERFORMANCE.md) and [native image probe](MULTIMEDIA.md#phase-5--native-antigravity-image-probe).

## Phase 6 automatic URL jobs

The create form sends explicit automatic intent with the source and preferences. The worker runs the same public URL analysis and validated vocabulary selection used by the preview. Successful extraction and selected citations become a generation plan with source credits. Retries with a plan reuse it, including the credited source. Automatic analysis time is included in the first-card and total generation metrics. Unsupported or blocked sources offer pasted text. The manual preview still requires confirmation for the selected URL and level.
