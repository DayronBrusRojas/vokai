# Architecture

Vokai is a modular monolith built with Next.js 16 (App Router), TypeScript, and UTF-8 PostgreSQL, paired with an independent background worker and isolated provider pilot services. The domain model (`src/domain/`) stays independent of Next.js, PostgreSQL, and vendor SDKs.

```mermaid
flowchart LR
  UI[Next.js Spanish UI\napp/] --> API[Session-Scoped API\napp/api/]
  API --> MOD[Domain Modules\nsrc/modules/]
  API --> WF[Workflow Coordinators\nsrc/workflow/]
  MOD --> DB[(PostgreSQL UTF-8\n28 migrations)]
  WF --> DB
  DB -->|FOR UPDATE SKIP LOCKED\nlease + fencing token| W[Background Worker\nscripts/worker.ts]
  W --> GEN[Modular Generation Pipeline\nsrc/workflow/generation/]
  GEN --> RT[Agent Connections & Pilot Client\nsrc/agents/ + src/modules/agent-connections/]
  RT --> PILOT[Isolated Provider Services\ndeploy/antigravity, codex, claude]
  GEN --> PH[CMUdict + Heteronym Phonetics\nsrc/domain/phonetics/]
  GEN --> KO[Kokoro Local CPU TTS\nsrc/providers/kokoro*.ts]
  GEN --> IMG[Hybrid Visual Engine\nsrc/domain/visuals/]
  GEN --> FS[(Durable Media Volume\nsrc/storage/media.ts)]
  API --> FS
  Panel[deska/spike\npaused prototype] -. Preserved outside critical path .-> WF
```

## Core Engineering Pillars (Post-D69)

### 1. Separation of Responsibilities
- **Pure domain (`src/domain/`)**: Contracts, Zod schemas, UTF-16 occurrence identity (`study-evidence.ts`), typed error policies (`agent-runtime.ts`), visual lexicon/scoring (`visuals/lexicon.ts`, `visuals/scoring.ts`), and phonetic tables/ARPAbet rendering (`phonetics/tables.ts`, `phonetics/arpabet.ts`) with zero framework or database imports.
- **Vertical domain modules (`src/modules/`)**: Cohesive boundaries for `agent-connections/` and `preferences/`, exposing explicit `policy.ts` (client/server pure rules), `server.ts` (server-only orchestration), and `schemas/` entry points.
- **Workflow orchestration (`src/workflow/`)**: Coordinates multi-stage ingestion, web navigation (`web-navigation.ts`), reading lookups (`reading-vocabulary.ts`), and deck generation (`generate.ts`) while keeping HTTP routes (`app/api/`) thin validation and session boundaries.
- **Persistence (`src/storage/`)**: Isolated PostgreSQL repositories behind stable facades (`decks.ts`, `readings.ts`, `media.ts`), with zero raw SQL inside Next.js Route Handlers.

### 2. Modular Generation Pipeline (D69)
`src/workflow/generate.ts` acts as a thin coordinator over focused stage modules under `src/workflow/generation/`:
- `metrics.ts`: stage clocks, visual coverage, progress snapshots, and `[10, 30, 50, 70, 100]` publication milestones.
- `candidate-preparation.ts`: passage extraction, UTF-16 occurrence resolution, resume deduplication, and progressive batch partitioning (`4`/`8` combined vs `2`/`3` split).
- `vocabulary-mining.ts` & `model-requests.ts`: versioned prompt dispatch and structured output parsing.
- `entry-association.ts`: atomic candidate ID pairing (H01), duplicate/unknown ID rejection, and cache-vs-fresh disjointness.
- `linguistic-batch.ts`: CMUdict variant hints, combined/split enrichment, example-root checks, bounded 4-item group repair with singleton fallback, and Spanish localization validation.
- `card-assembly.ts`: sense deduplication, visual strategy routing, phonetic resolution, prepared-audio reuse, `studyCardSchema` validation, and `validateDeckResult` provenance checks.
- `media-audio.ts` & `media-images.ts`: independent, checkpointed multimedia queues.

### 3. Persistence & Storage Boundaries
- **Deck storage (`src/storage/decks.ts` + `src/storage/decks/`)**: 40-line facade over 8 subdomain modules (`types.ts`, `queries.ts`, `lifecycle.ts`, `jobs.ts`, `media-state.ts`, `card-edits.ts`, `card-operations.ts`, `reviews.ts`).
- **Reading & dictionary storage**: `src/storage/readings.ts` (with subdomain split), PostgreSQL-backed 62,409-headword FreeDict+WikDict contextual dictionary (`CC BY-SA 4.0`), chapter annotations (highlights, notes, strokes anchored by paragraph index and UTF-16 offset), and cached Spanish audiobook translations.
- **Migrations (`db/001`–`db/028`)**: Additive UTF-8 PostgreSQL schema verified for both clean installs and populated upgrades via `npm run test:postgres`.

### 4. AI Providers & Isolation
- **Authoritative prompt registry (`prompts/registry.mjs`)**: Versions all tasks and templates, computing SHA-256 `templateHash` and `assembledHash` per attempt (H04).
- **Shared pilot boundary (`deploy/shared/pilot-handler.mjs`)**: Antigravity ACP (`deploy/antigravity/`), Codex CLI (`deploy/codex/`), and opt-in Claude Code (`deploy/claude/`) run in isolated containers on existing operator-authenticated profiles (zero API-key collection, zero tool execution during learning turns, no silent paid fallback).
- **First-class connections (`src/modules/agent-connections/`)**: UUID-backed profiles, single primary per owner, per-task routes (`decks`, `reader`, `translation`), and job-pinned routing so interrupted jobs pause on session/quota loss instead of silently switching accounts (D63). [Agent runtime](AGENT_RUNTIME.md) · [Authentication](AGENT_AUTHENTICATION.md) · [Security](AGENT_SECURITY.md)

### 5. Owner-Scoped Preferences (D62)
`src/modules/preferences/` resolves voice, narration, contextual lookup engine, and study settings with explicit precedence: **explicit reading/deck override → owner PostgreSQL sparse patch → typed defaults**. Concurrent updates use atomic field comparison and per-scope revisions while keeping existing queued jobs immutable. [Shared preferences](engineering/shared-preferences.md)

### 6. Deterministic Validation & Network Safety
- **Untrusted data boundaries**: Imported HTML/files and LLM responses are validated with Zod (`studyCardSchema`, `combinedOutputSchema`), exact UTF-16 slice alignment (`resolveCandidateOccurrence`, H02), and atomic ID checks (`indexCombinedBatch`, H01).
- **SSRF-safe public fetch (`src/http/public-fetch.ts` + `src/workflow/source.ts`)**: Enforces public HTTPS (port 443), validates DNS/IP per redirect hop (blocking loopback, RFC1918, and cloud metadata `169.254.169.254`), caps bytes/time, and supports optional strict host allowlists (`VOKAI_STRICT_ARTICLE_HOSTS`).
- **Media safety (`src/storage/media.ts`)**: Enforces public HTTPS and magic-byte validation (`JPEG`/`PNG`/`WebP`, max 2 MB) for retrieved images and uploads.

### 7. Asynchronous Processing, Leases & Fencing
- **Worker coordination (`scripts/worker.ts` + `src/storage/decks/jobs.ts`)**: Claims queued deck jobs and document analyses with `FOR UPDATE SKIP LOCKED`, issues a 5-second renewable lease and monotonic `lease_token`.
- **Fencing & edit preservation**: Every checkpoint, media update, and job completion checks `lease_token`, rejecting stale workers after crash or pause. User edits use optimistic card revisions (`card-edits.ts`) and survive background media updates and job retries.
- **Typed failure policies (`src/domain/agent-runtime.ts`, H06)**: Classifies 11 failure kinds (`quota`, `session`, `busy`, `timeout`, `unavailable`, `network`, `bad_gateway`, `invalid`, `insufficient_content`, `storage_failure`, `cancelled`) governing retry, pause, and HTTP status mapping (`db/025_error_kind.sql`).

### 8. Multimedia Resolution & Recovery (H05)
- **Pronunciation & TTS**: Deterministic CMUdict + heteronym rules (`src/domain/phonetics/`) with local CPU Kokoro synthesis (`en-US`, `en-GB`, plus Spanish audiobook voices `ef_dora`/`em_alex`/`em_santa` paired with local `Xenova/opus-mt-en-es`). Worker defaults to 2 ONNX intra-op threads with idle spinning disabled to curb CPU contention.
- **Hybrid visual engine (`src/domain/visuals/`)**: Pure classifier/scorer (`lexicon.ts`, `scoring.ts`) routes concrete physical senses to licensed Wikimedia Commons, Wikipedia PageImages, and Openverse search (`resolver.ts`), reuses `vokai_approved_visual`, and keeps unverified/abstract items honestly `pending` or `omitted`.
- **7-state partial media recovery**: `mediaCheckpoint` tracks `pending`, `available`, `partial`, `retryable_failure`, `permanent_failure`, `omitted`, and `exhausted` with bounded exponential backoff so clip-only audio resume never overwrites valid clips or user edits. [Partial media recovery](engineering/partial-media-recovery.md)

### 9. Testing, Evals & Reproducibility
- **Automated suite (`npm test`)**: 230+ Node 24 tests covering domain invariants, PGlite storage/transactions, provider contracts, D69 characterization tests, and benchmark/chart consistency.
- **Native PostgreSQL 17.9 (`npm run test:postgres`)**: Spins up an isolated temporary UTF-8 cluster verifying all 28 migrations, populated upgrades, competing `SKIP LOCKED` claims, expired lease takeover, fencing-token rejection, and edit preservation.
- **Vokai Evals & Language Benchmark**: 40-case `pilot-v1` (20 dev / 20 holdout) + 16-case `language-2026.1` offline suite, drift-checked tables and SVG charts (`npm run benchmark:check`), and the zero-credential offline Lantern demo (`npm run demo`).

## Deployment Target

The founder's Oracle Cloud VPS with Dokploy runs separate `web`, `worker`, `migrate`, UTF-8 `postgres`, and isolated provider pilot containers sharing a durable media volume. [Deployment guide](DOKPLOY_DEPLOYMENT.md) · [Maintainability audit (D69)](engineering/maintainability-refactoring.md)
