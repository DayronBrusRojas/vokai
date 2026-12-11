# Generation workflow

```mermaid
flowchart LR
  URL[Public URL] --> EX[Extract and classify document]
  EX --> VM[Mine base lemmas and evidence]
  VM --> PREVIEW[Preview, choose candidates and confirm]
  PREVIEW --> EN[Enrich and translate in batches]
  PASTE[Pasted text] --> DIRECT[Mine vocabulary]
  DIRECT --> EN
  EN --> PH[CMUdict IPA & heteronym match]
  PH --> IMG[Search & score images + reuse]
  IMG --> TTS[Kokoro contextual WAV + progressive publish]
  TTS --> REV[4-rating review & study toggles]
```

- **Input** Pasted text or public HTTPS reading URL. The worker normalizes text into stable sentence IDs and UTF-16 offsets. A request can ask for 1–100 cards, bounded by the grounded candidates in the reading.
- **Sentence segmentation** (`src/domain/stages.ts`) Uses English sentence boundaries with same-line corrections for common titles and leading initials. Every sentence is an exact UTF-16 slice of the normalized passage. Mining accepts sentences up to 600 characters. On retry, a published quote still matches if a corrected sentence boundary now includes it at the same source offset.
- **Web analysis** Remove obvious navigation, advertising, hidden HTML and duplicates. Keep author and translation credits as provenance. Classify uncertain or interleaved blocks before mining and preserve HTML order. The preview separates recovered prose word count, excerpt counts, and unique candidate lemmas. A successful fetch establishes access, while the content and quality checks determine if generation is available.
- **Bounds and timings** Use full paragraphs or complete sentences up to the `VOKAI_WEB_ANALYSIS_CHARS` limit (default and hard maximum 7,000), and show which excerpt was used. Vocabulary batches can return up to 12 items apiece. Persist real analysis stages, paragraph evidence, vocabulary labels and timings. CEFR and lexical category labels from the model are estimates. The reading time uses 180 words per minute. The new-lemma filter compares against the current library.
- **LLM stage one** (`prompts/vocabulary/v2.md`) Select base dictionary lemmas paired with exact substring occurrences (`form` + `sentenceId`). Passages are always treated as untrusted data.
- **LLM stage two & translation** (`prompts/{context,examples,visual,validation}/v2.md` -> `prompts/translation/v2.md`) Disambiguate contextual sense, pick heteronym pronunciation variant when multi-entry CMUdict matches exist, generate English example & concrete 3–4 word visual cues, then run a separate Spanish translation pass. Reject non-translations, missing target roots, or duplicate sentences.
- **Phonetics & audio** (`src/domain/phonetics.ts` + `src/providers/kokoro.ts`) Resolve verified `en-US` IPA, stress, syllable split, and deterministic `HETERONYM_RULES` priority (`read`, `lead`, `wind`, `tear`, `record`, `present`, `close`, `live`) before LLM variant fallback, keeping `en-GB` estimation distinct from CMUdict US entries. Render Kokoro WAVs (`af_heart`, `am_michael`, `bf_emma`, `bm_george`) with contextual phoneme splicing for heteronyms.
- **Media & publication** (`src/domain/visuals.ts` + `src/workflow/generate.ts`) Query Wikimedia Commons (`filetype:bitmap`), Wikipedia PageImages and Openverse (3.5 s timeout + 60 s breaker), reuse `vokai_approved_visual`, filter noise/safety/off-topic diagrams, and store verified cache keys (`media/` max 2 MB). Publish progressively in batches starting at 2 cards to reduce time to first card (TTFC), retaining validated cards on retry.

## Phase 4 checkpoints

- A generation stores the selected text and grounded candidates before enrichment. Pasted text accepts up to 60,000 characters. A URL deck reuses the confirmed preview and sends the agent the context for each batch. The same valid preview can support multiple independent deck requests.
- The Antigravity fast path combines meanings, examples, translations and visual cues for up to five candidates per request. Invalid individual fields go through the existing targeted repair. Linguistic work can begin the next batch while media finishes, with at most two pending media batches and serialized checkpoint writes.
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
