# Proposed architecture

Use one TypeScript app with a browser UI, a server API, and one background job runner under the same deployable service. A local or hosted single-instance deployment needs a durable volume. Revisit this design if the selected host cannot keep the process and volume alive. There is no implementation or provider selection in Phase 0.

```mermaid
flowchart LR
  UI[Browser UI] --> API[Application API]
  API --> DB[(SQLite on durable volume)]
  Runner[Job runner] --> DB
  Runner --> Extract[Web and document extraction]
  Runner --> Agents[Structured language reasoning]
  Runner --> Media[Optional media providers]
  Runner --> Store[(Private media directory)]
  API --> Store
  UI --> Speech[Browser speech playback]
```

## Technology trade-offs

| Concern | Start here | Alternative and trigger |
| --- | --- | --- |
| Frontend and backend | React with Vite plus a small Node HTTP server, served together for the demo. Use typed request and response validation. | A full-stack framework such as Next.js is reasonable if deployment and team familiarity save time. Serverless request handlers still need durable background execution. |
| Persistence | SQLite with migrations, scoped ownership, and local files for optional media. A signed or opaque browser session is enough for a private single-instance demo. | Managed Postgres and object storage when sharing, multiple replicas, or a host without a persistent volume justify operational overhead. |
| Jobs | A SQLite job table with atomic claim, lease expiration, heartbeat, bounded retries and per-stage checkpoints. Poll progress through the API. | A managed queue if concurrent jobs outgrow a single worker or the web host cannot run a persistent worker. |
| Extraction | Plain text first. Parse bounded public HTML with a DOM parser and Mozilla Readability. Use PDF.js for a later text-based PDF spike and EPUB spine order for a later EPUB spike. | Use paste for inaccessible or poorly extracted pages. Defer OCR and rendered-page crawling. |
| Reasoning | One structured-output adapter. Compare OpenAI and Gemini with the same bilingual examples and validate responses against an app schema. Use an explicit state machine with a selection pass and a sense/enrichment pass. | Add another model only when benchmark results or an approved provider limit justify it. |
| Speech | Start with browser speech and test English voices on the recording device. Pronunciation gets the resolved sense and part of speech where the available engine supports it. | Provider TTS such as Azure Speech for reproducible audio, cacheable files, control over pronunciation, and portable export. |
| Images | Keep optional. Compare licensed search, such as Wikimedia Commons, with generation for a few concrete senses. | Omit when unavailable, abstract, misleading, or commercially unclear. Keep attribution alongside every selected asset. |
| Anki | Prototype a packaged deck in Phase 7 using a maintained writer selected by an actual Desktop import. | UTF-8 TSV is a simpler text-only fallback with clear media limitations. |

## Runtime and failure boundaries

The API accepts a source, level and idempotency key, returns a job ID, and exposes job and deck status to the owner. Stages validate payloads and write checkpoints with versioned contracts. Workers process within budgets for input length, output cards, provider calls and elapsed time. A worker that loses its lease discards pending writes. Publish the deck and final job state in one transaction. An explicit regeneration creates a separate job or an editable draft.

Resolve public HTTP(S) destinations before fetching, recheck redirects, and block private and reserved networks. Cap content size, redirects, parse time, and file expansion. Disable document scripts. Treat extracted text as untrusted input to providers, with no model access to credentials, arbitrary network calls, or operations on other decks. Scope all writes and media reads to the owner and escape rendered text.

Retry timeouts and rate limits with backoff within a job deadline. Report invalid sources as actionable errors. For a usable deck, publish one consistent text result and show degraded components separately. Collect stage durations, attempt counts, stable error codes and usage totals by job ID. Avoid logging URLs with query strings, user passages or prompts. Measure p50 and p95 latency and per-deck provider usage before choosing provider budgets. Use no paid service without authorization.
