<div align="center">
  <img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-cover.png" width="1200" alt="Vokai — Source-checked contextual vocabulary cards, local audio, and spaced review">
</div>

# Vokai

**Contextual English-to-Spanish language learning powered by source-verified AI pipelines — paired with a reproducible Applied AI Engineering evaluation platform.**

Vokai turns authentic English reading (web novels, articles, EPUB, PDF, DOCX, TXT, or pasted passages) into editable, multimedia vocabulary flashcards for Spanish-speaking learners (A2–B2+). Every card anchors its Spanish gloss, contextual example, CMUdict/IPA pronunciation, local Kokoro audio, and licensed visual to an exact UTF-16 occurrence in the original sentence.

[Application Previews](#application-previews) · [Core Features](#core-features) · [Architecture](#architecture) · [Generation Pipeline](#generation-pipeline) · [2026 Benchmark](#vokai-language-benchmark--2026-edition) · [Model Comparison](#model-comparison) · [Optimizations](#performance--optimizations) · [Reliability](#reliability--recovery) · [Maintainability](#maintainability) · [Demo & Setup](#installation--offline-demo)

---

## Application Previews

Vokai began from a real learner workflow: reading English web novels and manually building dozens of context-accurate flashcards per chapter without losing which sense of a repeated word appeared on the page.

<p align="center">
  <img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-source-evidence.png" width="1100" alt="Two source quotations using drew for drawing a picture and drawing a weapon; each Vokai card highlights its exact source span.">
</p>

*Above: Source-checked contextual disambiguation — two distinct senses of **drew** remain bound to their exact source sentences and highlighted UTF-16 spans. Private deployment screens showing personal books or operator-authenticated provider accounts are intentionally kept out of Git.*

---

## Core Features

| Area | Capabilities |
| --- | --- |
| **Reading Library & Ingestion** | Import pasted text, TXT, DOCX, EPUB, text PDF, or SSRF-safe public HTTPS pages and multi-chapter web series with on-demand next-chapter loading, chapter index resume, credit skipping, and private annotations (highlights, notes, strokes anchored by paragraph and UTF-16 offset). |
| **Contextual Lookup & Offline Dictionary** | Built-in PostgreSQL English–Spanish dictionary (62,409 headwords from FreeDict + WikDict, `CC BY-SA 4.0`) with lemmatization, phrasal-verb detection, and Lesk/POS disambiguation — works without an external LLM, or routes double-tap lookups and passage translations to a local neural translator (`Xenova/opus-mt-en-es`) or connected AI agent. |
| **Contextual Flashcards & Decks** | Create empty decks, add manual cards, compile saved reading senses, append to existing decks, or generate up to 100 cards from a passage. User edits are preserved across retries and background media updates. |
| **Pronunciation & Local Audio** | Deterministic CMUdict + heteronym IPA resolver (`en-US` verified, `en-GB` estimated), local CPU Kokoro TTS (`af_heart`, `am_michael`, `bf_emma`, `bm_george`) with contextual phoneme splicing, plus a self-hosted Spanish translated audiobook player (`ef_dora`, `em_alex`, `em_santa`). |
| **Hybrid Licensed Visuals** | Pure semantic classifier routes concrete physical nouns to licensed Wikimedia Commons, Wikipedia PageImages, and Openverse search with sense-scoped approved cache reuse (`vokai_approved_visual`); abstract or unmatched items remain honestly `pending` or `omitted`. |
| **Active Recall & Preferences** | Four-rating spaced review scheduler, independent practice mode, review-event activity history, revocable private database sessions, and owner-scoped PostgreSQL preferences with explicit reading/deck overrides (D62). |
| **Multi-Agent Routing** | First-class connections (`Ajustes → Tus agentes`) supporting operator-provisioned Antigravity ACP, Codex CLI, and opt-in Claude Code profiles with single-primary routing, per-task routes (`decks`, `reader`, `translation`), and job-pinned execution (D63–D64). |

---

## Architecture

Vokai is a **modular monolith** built with Next.js 16 (App Router), strict TypeScript, UTF-8 PostgreSQL (28 additive migrations), a leased background worker, and isolated provider pilot containers. Domain logic stays decoupled from Next.js, PostgreSQL, and vendor SDKs.

```mermaid
flowchart LR
  UI[Next.js Spanish UI\napp/] --> API[Session-Scoped API\napp/api/]
  API --> MOD[Domain Modules\nsrc/modules/]
  API --> WF[Workflows\nsrc/workflow/]
  MOD --> DB[(PostgreSQL UTF-8)]
  WF --> DB
  DB -->|FOR UPDATE SKIP LOCKED\nlease + fencing token| W[Background Worker\nscripts/worker.ts]
  W --> GEN[Modular Pipeline\nsrc/workflow/generation/]
  GEN --> RT[Agent Routing & Pilot Client\nsrc/agents/]
  RT --> PILOT[Isolated Provider Services\ndeploy/antigravity, codex, claude]
  GEN --> PH[CMUdict + Phonetics\nsrc/domain/phonetics/]
  GEN --> KO[Kokoro Local CPU TTS\nsrc/providers/kokoro*.ts]
  GEN --> IMG[Hybrid Visual Engine\nsrc/domain/visuals/]
  GEN --> FS[(Durable Media Volume)]
  API --> FS
```

| Responsibility | Current Module Boundary | Key Invariants |
| --- | --- | --- |
| **Pure domain & validation** | [`src/domain/`](src/domain/), [`study-evidence.ts`](src/domain/study-evidence.ts), [`agent-runtime.ts`](src/domain/agent-runtime.ts) | Zero framework/DB imports; UTF-16 occurrence identity (H02); 11-category typed error matrix (H06). |
| **Generation pipeline (D69)** | [`src/workflow/generate.ts`](src/workflow/generate.ts) + [`src/workflow/generation/`](src/workflow/generation/) | Thin coordinator over `metrics`, `candidate-preparation`, `vocabulary-mining`, `model-requests`, `entry-association`, `linguistic-batch`, `card-assembly`, `media-audio`, `media-images`. |
| **Deck persistence (D69)** | [`src/storage/decks.ts`](src/storage/decks.ts) + [`src/storage/decks/`](src/storage/decks/) | 40-line facade over 8 subdomains (`types`, `queries`, `lifecycle`, `jobs`, `media-state`, `card-edits`, `card-operations`, `reviews`). |
| **Visuals & phonetics (D69)** | [`src/domain/visuals/`](src/domain/visuals/), [`src/domain/phonetics/`](src/domain/phonetics/) | Pure lexicon/scoring and static ARPAbet/heteronym tables separated from async provider resolution. |
| **Preferences & agent routing** | [`src/modules/preferences/`](src/modules/preferences/), [`src/modules/agent-connections/`](src/modules/agent-connections/) | Explicit `policy.ts` / `server.ts` boundaries; atomic preference patches; pinned job routing with zero silent account switching. |
| **Provider adapters & prompts** | [`prompts/registry.mjs`](prompts/registry.mjs), [`deploy/shared/pilot-handler.mjs`](deploy/shared/pilot-handler.mjs) | Versioned templates with SHA-256 `templateHash` & `assembledHash` (H04); no tool execution during learning turns. |

Full details: [Architecture](docs/ARCHITECTURE.md) · [Data Model](docs/DATA_MODEL.md) · [Provider Contracts](docs/engineering/provider-contracts.md)

---

## Generation Pipeline

```mermaid
flowchart LR
  IN[URL / Document / Paste / Saved Senses] --> EX[SSRF-Safe Fetch & Normalize\nUTF-16 offsets]
  EX --> MINE[Grounded Candidates\n& Saved Plan]
  MINE --> ENRICH[Combined / Split LLM\n+ Target Occurrence Offset]
  ENRICH --> VAL[Zod + Atomic ID Pairing\n+ Bounded 4-Item Repair]
  VAL --> PUB[Progressive Card Publication\nvisible before media]
  PUB --> AUD[Kokoro CPU Audio Queue\n+ 7-State Checkpoint]
  PUB --> VIS[Hybrid Licensed Image Queue\n+ Approved Sense Cache]
```

1. **Untrusted input isolation**: Public URLs pass DNS/IP validation on every redirect hop (`src/http/public-fetch.ts`); text is segmented into immutable sentence IDs and UTF-16 offsets before any model call.
2. **Occurrence-aware prompting (H02 / D66)**: For repeated forms inside a sentence, Vokai sends the verified UTF-16 `targetOffset` and 1-based `targetOccurrence` so models disambiguate the intended heteronym or polysemous span.
3. **Atomic association & bounded repair (H01 / D67)**: `indexCombinedBatch` rejects duplicate/unknown IDs and isolates cached entries from fresh responses. Missing or invalid items enter bounded 4-item repair batches with singleton fallback instead of discarding whole batches.
4. **Progressive publication**: Validated linguistic cards (with CMUdict/IPA phonetics and exact source quotes) publish immediately and become studiable while image and audio queues run independently and checkpoint per card.

Full details: [Workflow](docs/WORKFLOW.md) · [Prompt Traceability (H04)](docs/engineering/prompt-traceability.md) · [Multimedia](docs/MULTIMEDIA.md)

---

<!-- benchmark:start -->
## Vokai Language Benchmark — 2026 Edition

20 December 2026 UTC · Explicit selection · Four low-effort calls per row, 16 target slots across 12 distinct development cases. Each request contains four targets. The two calls on repeated words are replicates. Sonnet is the reported resolution of the sonnet alias. GPT is the CLI argument only. The two Gemini IDs were confirmed by ACP. Exact cards count published cards with matching evidence in offline replay. Cue hits screen Spanish glosses. Human usefulness is unknown.

| Requested configuration | Harness | Calls | Cue hits | Exact cards | Median ms | Tokens / exact card |
| --- | --- | --- | --- | --- | --- | --- |
| gemini-4-hydrogen | antigravity-acp 1.6.0 | 4 | 16/16 | 16/16 | 7566 | — |
| gemini-helium | antigravity-acp 1.6.0 | 4 | 16/16 | 16/16 | 7728.5 | — |
| claude-sonnet-5-5 | claude-code 2.1.318 | 4 | 16/16 | 16/16 | 10724.5 | 1151 |
| gpt-6.3-astra | codex-cli 0.177.3 | 4 | 14/16 | 16/16 | 19591 | 2403 |

<p align="center"><img src="docs/benchmark/2026/charts/latency-by-model.svg" alt="Median latency by model across matched low-effort card batches, reader batches, and the 100-sentence literary probe" width="820"></p>

Two matched rounds of translation repair took a median **4795 ms** for two serial calls and **2463.5 ms** for one batch of two (−48.6%). Across 45 scored repeated-word slots in the matched study, post-hoc screening found **0/45 alternate-sense visual conflicts** and **45/45 compatible verb/noun IPA variants** once equivalent CMUdict stress variants of *record* are accounted for.

See the [2026 Edition Leaderboard & Charts](docs/benchmark/2026/README.md), [Engineering Report & Protocol](docs/benchmark/README.md), [Provider Capabilities](docs/benchmark/providers.md), and [Request Accounting](docs/benchmark/2026/README.md#experimental-budget). Reproduce all tables and charts offline with `npm run benchmark:check`.
<!-- benchmark:end -->

---

## Model Comparison

All live comparisons ran on **20 December 2026 UTC** against frozen `pilot-v1` development cases and `language-2026.1.jsonl` (zero holdout exposure, shared 148-request ledger: **115/148 accounted for** including failed attempts, repairs, and six prior reservations; **USD 0** additional API billing).

- **Model attribution boundary**: Antigravity ACP 1.6.0 confirmed `gemini-4-hydrogen` and `gemini-helium` plus `low`/`medium` effort. Claude Code 2.1.318 confirmed `sonnet → claude-sonnet-5-5`, `haiku → claude-haiku-5-5`, and `opus → claude-opus-5-5` via `modelUsage` (`fable` returned `unavailable`). Codex CLI 0.177.3 accepted `--model gpt-6.3-astra` and `--effort` flags, but `codex exec --json` does not return an effective model ID or internal reasoning effort.
- **No universal winner**: Observed leaders depend on dimension and remain bounded by small dev samples and missing human acceptance labels:
  - **Lowest median latency**: `gemini-4-hydrogen` on low-effort cards (**7,566 ms**) and 100-sentence literary translation (**2,953 ms**); `gemini-helium` on complete reader batches (**3,743 ms**, 2/2 valid).
  - **Highest heuristic cue agreement**: `gemini-4-hydrogen`, `gemini-helium`, and `claude-sonnet-5-5` all reached **16/16** low-effort card cues (`gpt-6.3-astra`: **14/16**); on the 16-case reader screen, `gemini-4-hydrogen` hit **13/16** literal cues (synonym-sensitive).
  - **Lowest reported tokens per exact replayed card**: `claude-sonnet-5-5` (**1,151 tok/card**, 18,408 total across 16 cards) vs `gpt-6.3-astra` (**2,403 tok/card**, 38,450 total with 78.6% cached input). Antigravity ACP reports context occupancy only — **token totals are unavailable, never imputed as zero**.
  - **Reliability & preserved failures**: `gemini-4-hydrogen`, `gemini-helium`, and `gpt-6.3-astra` completed all matched low/medium and reader calls (`0` failures). `claude-sonnet-5-5` failed **1/2** medium card calls (schema rejection on slot 25: null verb forms for a noun) and **1/2** reader calls (adapter failure); `opus` returned `invalid` on the 100-sentence literary probe.

<p align="center">
  <img src="docs/benchmark/2026/charts/reasoning-effort-effect.svg" alt="Effect of requested reasoning effort across matched explicit runs and historical defaults" width="820">
</p>

<p align="center">
  <img src="docs/benchmark/2026/charts/tokens-per-exact-card.svg" alt="Reported tokens per exact replayed card showing uncached input, cached input, output, and unavailable ACP telemetry" width="820">
</p>

<p align="center">
  <img src="docs/benchmark/2026/charts/repeated-occurrence-ablation.svg" alt="Repeated-word disambiguation before and after adding the UTF-16 occurrence selector (H03 / D66)" width="820">
</p>

Full comparison tables, quality-vs-speed scatter plot, reader/literary results, and post-hoc checks: [2026 Leaderboard](docs/benchmark/2026/README.md) · [Authenticated Protocol](docs/benchmark/authenticated.md) · [H03 Ablation](docs/engineering/occurrence-ablation.md) · [Blind Review Audit](docs/engineering/review-findings.md)

---

## Performance & Optimizations

Optimization evidence is kept strictly separated by measurement regime (**live inference subtask**, **controlled offline replay**, and **local CPU benchmark**):

- **Grouped translation repair (live crossover, `2a9fa8e`)**: Batching two repair items into one `translations@v2` call cut median serial service time from **4,795 ms → 2,463.5 ms (−48.6%)** across two counterbalanced rounds on Antigravity ACP 1.6.0 (`Gemini Helium · low`, 6 live calls, 0 retries, 4/4 IDs preserved). [Repair study](docs/benchmark/repair.md)
- **Bounded group repair (controlled offline replay, `4b9d6d1`)**: Grouping up to 4 missing items per repair pass with singleton fallback reduced four-item failure recovery from **9 → 3 calls** and first-card median from **277 → 91 ms** under a scripted 25 ms/call delay. [Generation performance](docs/engineering/generation-performance.md)
- **Kokoro ONNX threading (local CPU probe, Phase 5.1)**: Setting 2 intra-op threads with idle spinning disabled reduced local model load (**4.01 → 2.06 s**), warm word synthesis (**7.63 → 3.95 s**), warm sentence synthesis (**16.50 → 11.68 s**), and CPU time per sentence (**43.38 → 14.80 s**). [Performance history](docs/PERFORMANCE.md#phase-51--smart-reader)

<p align="center">
  <img src="docs/benchmark/2026/charts/optimizations-before-after.svg" alt="Before vs after engineering optimizations across live grouped repair, controlled bounded repair, and local Kokoro ONNX threading" width="820">
</p>

<p align="center">
  <img src="docs/benchmark/2026/charts/deck-scaling-controlled.svg" alt="Controlled offline deck scaling across sizes 10, 25, 50, and 100 under four fault modes" width="820">
</p>

*Controlled offline replay (48 runs, scripted 1 ms delay, no media) verifies exact evidence and zero duplicate lemmas through 100 cards, while showing that batch omissions triple model calls (`13 → 39` at 100 cards). Live scaling remains incomplete: the PR #4 seeded Codex worker finished 10 cards in 92.7 s (6 repairs), while the 25-card probe stopped at its 16-call sub-study cap. [Deck scaling report](docs/benchmark/decks.md)*

---

## Reliability & Recovery

| Mechanism | Engineering Guarantee | Verification |
| --- | --- | --- |
| **PostgreSQL Leases & Fencing** | Workers claim jobs with `FOR UPDATE SKIP LOCKED`, renew 5 s leases, and guard every checkpoint/completion with a monotonic `lease_token`. Stale workers cannot overwrite resumed jobs or user edits. | Native PostgreSQL 17.9 (`npm run test:postgres`), [`src/storage/decks/jobs.ts`](src/storage/decks/jobs.ts) |
| **Atomic Candidate Association (H01)** | Cached entries stay disjoint from fresh model output; duplicate or unknown candidate IDs are rejected atomically before bounded repair. | [`tests/combined-association.test.ts`](tests/combined-association.test.ts), [`entry-association.ts`](src/workflow/generation/entry-association.ts) |
| **UTF-16 Occurrence Identity (H02/H03)** | Handles Unicode surrogate pairs, NFC/NFD normalization, and typographic apostrophes; rejects ambiguous un-offset repeats and passes explicit occurrence selectors on enrichment. | [`tests/occurrence-identity.test.ts`](tests/occurrence-identity.test.ts), [`study-evidence.ts`](src/domain/study-evidence.ts) |
| **Prompt Traceability (H04)** | Every provider call records prompt `taskId`, `version`, `templateHash`, and `assembledHash` from a single registry (`prompts/registry.mjs`). | [`docs/engineering/prompt-traceability.md`](docs/engineering/prompt-traceability.md) |
| **7-State Partial Media Recovery (H05)** | `mediaCheckpoint` tracks `pending`, `available`, `partial`, `retryable_failure`, `permanent_failure`, `omitted`, and `exhausted` with clip-only audio resume and bounded backoff. | [`docs/engineering/partial-media-recovery.md`](docs/engineering/partial-media-recovery.md) |
| **Typed Error Matrix (H06)** | 11 failure categories (`quota`, `session`, `busy`, `timeout`, `unavailable`, `network`, `bad_gateway`, `invalid`, `insufficient_content`, `storage_failure`, `cancelled`) persisted in `vokai_deck.error_kind`. | [`docs/engineering/error-propagation-and-retries.md`](docs/engineering/error-propagation-and-retries.md) |

<p align="center">
  <img src="docs/benchmark/2026/charts/repair-burden.svg" alt="Repair burden across controlled deck sizes and the separate live PR #4 seeded 10-card worker probe" width="820">
</p>

---

## Testing & Reproducibility

Every core invariant, offline evaluation, benchmark table, and SVG chart can be reproduced locally on Node.js 24 with **zero API keys, zero provider sessions, and zero private user texts**:

| Check | Command | What It Verifies |
| --- | --- | --- |
| **TypeScript, Lint & Format** | `npm run typecheck && npm run lint && npm run format:check` | Strict TS types, ESLint rules, Prettier formatting. |
| **Automated Test Suite** | `npm test` | 230+ Node 24 tests across domain logic, PGlite storage/transactions, provider adapters, D69 characterization, and benchmark chart consistency. |
| **Vokai Evals (Offline)** | `npm run eval:validate && npm run eval:offline` | 40-case `pilot-v1` corpus integrity (20 dev / 20 holdout, SHA-256 hash) and synthetic validator baseline. |
| **Benchmark & Chart Drift** | `npm run benchmark:check` | Verifies zero drift between `docs/benchmark/2026/*.json`, `README.md`, `docs/benchmark/2026/README.md`, and all 11 generated SVG charts. |
| **Offline Product Replay** | `npm run demo` | Runs the end-to-end *Lantern* passage → card → source check → dictionary → spaced review flow on embedded PostgreSQL (PGlite). |
| **Native PostgreSQL 17.9** | `npm run test:postgres` | Disposable UTF-8 cluster verifying all 28 migrations (clean + populated upgrade), `SKIP LOCKED` races, lease expiry, fencing tokens, and edit preservation. |
| **Production Build & CI** | `npm run build` | Next.js production build; mirrored in GitHub Actions (`.github/workflows/prompt-packaging.yml` and `release-image.yml`). |

---

## Maintainability

Following an independent technical audit, **PR #6 (Decision D69, `21528f4`)** modularized Vokai's largest multi-responsibility backend hubs along cohesive domain boundaries while preserving every public facade and behavioral invariant:

<p align="center">
  <img src="docs/benchmark/2026/charts/maintainability-evolution.svg" alt="Maintainability evolution after PR #6 (D69) showing file size, function size, fan-in, and circular dependency reductions" width="820">
</p>

- **Backend circular dependencies**: reduced from **3 → 0** (`src/workflow/web-navigation.ts`, `src/modules/preferences/schemas/preferences.schema.ts`).
- **Internal `src/` fan-in to `generate.ts`**: reduced from **7 → 0** by routing sibling workflows directly to `generation/model-requests.ts` and `generation/vocabulary-mining.ts`.
- **Thin HTTP boundaries**: `app/api/readings/[id]/vocabulary/route.ts` dropped from **455 → 189 lines** (`POST` handler `338 → 91 lines`) with zero raw SQL in route handlers.
- **Tracked remaining debt**: Five client-side circular import chains remain inside `app/components/reader/lookup/` and are explicitly documented rather than hidden. Full audit: [Maintainability & Modularization (D69)](docs/engineering/maintainability-refactoring.md).

---

## Installation & Offline Demo

### 1. Zero-Credential Offline Demo (30 seconds)

Requires **Node.js 24+** and `npm`:

```sh
npm ci
npm run demo
```

The [Lantern replay](docs/engineering/release-replay.md) exercises card generation, deterministic source validation, contextual dictionary lookup, and persisted spaced review using a scripted provider and embedded PostgreSQL (PGlite).

### 2. Run the Full Web Application Locally

1. Copy `.env.example` to `.env.local`, point `DATABASE_URL` to a UTF-8 PostgreSQL database, and run `npm run migrate`.
2. Provision the single private owner session ([Private setup](docs/DOKPLOY_DEPLOYMENT.md#cuenta-privada)). Manual decks, active recall, and the 62,409-headword contextual dictionary work offline with no AI agent.
3. For AI-assisted lookups and generation, configure the isolated pilot service ([Agent authentication](docs/AGENT_AUTHENTICATION.md#piloto-web-privado)) and link an authorized account under **Ajustes → Tus agentes**.
4. Start the background worker and web server in separate terminals:

```sh
npm run worker
npm run dev
```

Open `http://localhost:3000`. Local Kokoro TTS downloads model weights on first synthesis.

---

## Limitations & Engineering Transparency

### Measured Scope & Known Limitations
- **Small development samples & heuristic screening**: The 2026.1 matched comparison covers 12 distinct development cases (4 low-effort calls and 2 medium-effort calls per model). Heuristic gloss cues and literal reader checks are screening signals — **not human accuracy**. The partial blind review covers 20/54 earlier proposals by a single reviewer; paired blind human evaluation on the updated pipeline remains open.
- **Incomplete provider telemetry & no synthetic cost claims**: Antigravity ACP does not expose per-request token totals, and Codex CLI does not confirm effective backend model IDs or internal reasoning effort. Subscription allowances differ across providers, so Vokai publishes **zero fabricated dollar costs** and marks unavailable telemetry explicitly.
- **Incomplete live scaling & visual panels**: Controlled 10–100 card runs use a scripted provider without media; live seeded testing completed 10 cards on Codex while the 25-card probe stopped at its 16-call cap. Visual retrieval checks validate contracts, licenses, and scoring thresholds, not blind human image relevance.
- **Content & access boundaries**: Assisted generation transmits selected excerpts to the user's chosen provider; learners should process only authorized material. JavaScript-rendered web pages without server-side readable markup fall back to paste.

### Transparent Use of AI Coding Agents
Vokai was built by its founder with iterative assistance from AI coding agents (used for code proposals, refactoring drafts, test scaffolding, and offline analysis scripts). Every product requirement, architectural decision (`D01`–`D69`), privacy boundary, scope trade-off, provider/billing constraint, code review, live deployment verification, and human blind evaluation was directed, reviewed, and approved by the founder. Commits are never fabricated, backdated, or attributed to unverified models, and private learning notes, credentials, raw provider captures, and copyrighted reading material remain strictly excluded from this repository.

---

## Technical Documentation

- **Core Product & Architecture**: [Project Context](CONTEXT.md) · [Architecture](docs/ARCHITECTURE.md) · [Generation Workflow](docs/WORKFLOW.md) · [Data Model](docs/DATA_MODEL.md) · [Decision Log (D01–D69)](docs/DECISIONS.md) · [Reader Guide](docs/READER.md) · [Multimedia & Visuals](docs/MULTIMEDIA.md) · [Editorial Design](docs/DESIGN.md)
- **Vokai Language Benchmark (2026.1)**: [Leaderboard & 11 Charts](docs/benchmark/2026/README.md) · [Evidence Matrix & Protocol](docs/benchmark/README.md) · [Authenticated Comparison](docs/benchmark/authenticated.md) · [Provider Telemetry](docs/benchmark/providers.md) · [Deck Scaling](docs/benchmark/decks.md) · [Repair Crossover](docs/benchmark/repair.md) · [Media Benchmark](docs/benchmark/media.md)
- **Engineering Deep Dives**: [Engineering Index](docs/engineering/README.md) · [Maintainability Audit (D69)](docs/engineering/maintainability-refactoring.md) · [Prompt Traceability (H04)](docs/engineering/prompt-traceability.md) · [Occurrence Identity (H02)](docs/engineering/contextual-occurrence-identity.md) · [H03 Ablation](docs/engineering/occurrence-ablation.md) · [Partial Media Recovery (H05)](docs/engineering/partial-media-recovery.md) · [Typed Errors (H06)](docs/engineering/error-propagation-and-retries.md) · [Shared Preferences (D62)](docs/engineering/shared-preferences.md) · [Agent Connections (D63)](docs/engineering/agent-connections.md)
- **Operations & Governance**: [Dokploy Deployment](docs/DOKPLOY_DEPLOYMENT.md) · [Agent Authentication](docs/AGENT_AUTHENTICATION.md) · [Agent Security](docs/AGENT_SECURITY.md) · [Execution Telemetry](docs/AGENT_USAGE.md) · [Requirements](docs/REQUIREMENTS.md) · [Roadmap](docs/ROADMAP.md) · [Deskathon](docs/HACKATHON.md) · [Contributing (`AGENTS.md`)](AGENTS.md)
