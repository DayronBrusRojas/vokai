<div align="center"><img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-cover.png" width="1200" alt="Vokai · Source-checked vocabulary cards, audio and spaced review"></div>

# Vokai

**Learn English from the books you already read.** Vokai turns English passages into editable vocabulary cards for Spanish speakers. Each card links a sense, an example and pronunciation to a specific occurrence in the original text.

[Try the offline demo](#try-it) · [Architecture](#how-it-works) · [Engineering evidence](docs/engineering/README.md) · [Measured results](#what-we-measured) · [Run locally](#run-the-app)

## Try it

With Node.js 24 and npm, run these commands from the repository root.

```sh
npm ci
npm run demo
```

The [Lantern replay](docs/engineering/release-replay.md) uses a scripted provider and embedded PostgreSQL. It exercises card generation, source validation, dictionary lookup and a persisted review without provider credentials. After dependency installation it runs offline.

## From a chapter to a review

A reader can meet a dozen unfamiliar expressions on one page. Creating good study material means preserving the sentence, identifying the right sense, translating it and finding an example that teaches the same thing. Vokai keeps that work connected to the passage.

<p align="center"><img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-source-evidence.png" width="1100" alt="Two source quotations use drew for drawing a picture and drawing a weapon. Each card highlights the relevant span."></p>

- **Read** imported books, text and supported HTTPS pages. Look up a selection, translate in context, save vocabulary and return to the last reading position.
- **Build** an empty deck, create a card from a selection, generate a batch or append to a deck. Correct a translation or example without losing the source.
- **Listen** with local Kokoro speech, US and UK voices, CMUdict pronunciation and IPA where available. Media can finish after a card becomes usable.
- **Study** due cards with four ratings, practice separately and inspect activity from review events. Shared settings support reading and deck overrides. [Preference precedence](docs/engineering/shared-preferences.md)

## How it works

```mermaid
flowchart LR
  R[Reader in Spanish] --> W[Next.js web app]
  W --> D[(PostgreSQL)]
  D -->|Claim job with lease| G[TypeScript worker]
  G -->|Versioned task| P[Private provider adapter]
  P -->|Candidate data| G
  G --> V[Evidence and schema checks]
  V -->|Cards and checkpoints| D
  V --> M[Speech and image retrieval]
  M -->|Media status| D
  D --> W
  W --> S[Review and activity]
  S --> D
```

| Design question | Implementation |
| --- | --- |
| Which occurrence did the learner select? | Resolve the sentence and UTF-16 span against the source. Reject ambiguous matches. [Occurrence identity](docs/engineering/contextual-occurrence-identity.md) |
| Can one translation attach to a different word? | Check candidate IDs, discard duplicate pairs and repair only missing entries. [Association tests](tests/combined-association.test.ts) |
| What if a worker dies? | PostgreSQL leases, fenced writes, saved plans and per-card checkpoints allow another worker to resume while preserving edits. [Recovery](docs/engineering/partial-media-recovery.md) |
| Which instructions ran? | A [prompt registry](prompts/registry.mjs) versions templates and hashes assembled instructions. Captures distinguish requested settings from reported model information. [Trace verification](docs/engineering/prompt-traceability.md) |

### Provider boundaries

The operator provisions isolated Antigravity, Codex or opt-in Claude Code profiles. The connection manager supports priority, per-task routing and settings pinned to an in-progress job. Quota or session failure does not rotate accounts. Model and reasoning options depend on the adapter. A requested preference is not proof of a particular model or comparable compute. See [contracts and limits](docs/engineering/provider-contracts.md), [authentication](docs/AGENT_AUTHENTICATION.md), [security](docs/AGENT_SECURITY.md) and [telemetry](docs/AGENT_USAGE.md).

<!-- benchmark:start -->
## Vokai Language Benchmark — 2026 Edition

20 December 2026 UTC · Explicit selection · Four low-effort calls per row, 16 target slots across 12 distinct development cases. Each request contains four targets. The two calls on repeated words are replicates. Sonnet is the reported resolution of the sonnet alias. GPT is the CLI argument only. The two Gemini IDs were confirmed by ACP. Exact cards count published cards with matching evidence in offline replay. Cue hits screen Spanish glosses. Human usefulness is unknown.

| Requested configuration | Harness | Calls | Cue hits | Exact cards | Median ms | Tokens / exact card |
| --- | --- | --- | --- | --- | --- | --- |
| gemini-4-hydrogen | antigravity-acp 1.6.0 | 4 | 16/16 | 16/16 | 7566 | — |
| gemini-helium | antigravity-acp 1.6.0 | 4 | 16/16 | 16/16 | 7728.5 | — |
| claude-sonnet-5-5 | claude-code 2.1.318 | 4 | 16/16 | 16/16 | 10724.5 | 1151 |
| gpt-6.3-astra | codex-cli 0.177.3 | 4 | 14/16 | 16/16 | 19591 | 2403 |

```text
gemini-4-hydrogen    ████████ 7566 ms
gemini-helium        ████████ 7728.5 ms
claude-sonnet-5-5    ███████████ 10724.5 ms
gpt-6.3-astra        ████████████████████ 19591 ms
```

Two matched rounds of translation repair took a median **4795 ms** for two serial calls and **2463.5 ms** for one batch of two (−48.6%). This measures service time for a subtask. The [full leaderboard](docs/benchmark/2026/README.md) separates contextual fit, mining, cards, decks, media and efficiency. [Reproduce the evidence](docs/benchmark/README.md) with `npm run benchmark:check`. [Provider capabilities](docs/benchmark/providers.md) and [request accounting](docs/benchmark/2026/README.md#experimental-budget) explain which comparisons remain open.
<!-- benchmark:end -->

## What we measured

| Evidence | Observation | Interpretation |
| --- | --- | --- |
| [Chapter run](docs/PERFORMANCE.md) | 96 of 100 requested cards published, 96 exact citations | Source alignment on one run |
| [Three effort modes](docs/engineering/effort-comparison.md) | 12 live requests, 48 entries across Antigravity and Codex | Exploratory dev comparison. Claude was absent from this earlier comparison |
| [Repeated words](docs/engineering/occurrence-ablation.md) | Supplying the selected occurrence changed heuristic sense matches from 1/3 to 3/3 | A small fixed-order intervention. The targeted arm lacks human ratings |
| [Blind review](docs/engineering/review-findings.md) | 20/54 proposals reviewed. Four alternate senses traced to ambiguous legacy inputs | Recorded choices cannot establish contextual accuracy |
| [Mining experiment](docs/engineering/mining-comparison.md) | Both output contracts located 8/8 targets over four live calls | Same v2 prompt. No observed gain in span coverage |
| [Deployed study flow](docs/engineering/functional-validation.md) | 7 cards, first at 60.805 s, complete at 122.536 s | Single synthetic passage with real Codex inference |
| [Repair benchmark](docs/engineering/generation-performance.md) | 9 → 3 requests and 277 → 91 ms to first card | Matched offline replay with simulated latency |

Vokai Evals separates 20 development cases from 20 holdout cases. The [synthetic baseline](docs/engineering/semantic-evaluation.md) checks the evaluator. Valid JSON and accurate citations can still hide a wrong meaning. [Blind ratings](docs/engineering/human-review.md) are tracked separately. The [experiment register](docs/engineering/live-evaluation.md) links prior evidence. No private passages, captures or sign-in files are required to run the public checks.

```sh
npm run eval:validate
npm run eval:offline
npm run eval:report
npm run eval:live                  # dry run by default
node evals/runners/mining-comparison-cli.ts
node scripts/benchmark-generation.ts
```

## Run the app

1. Install dependencies as above. Copy `.env.example` to `.env.local`, set `DATABASE_URL` to a UTF-8 PostgreSQL database and run `npm run migrate`.
2. [Create the private owner](docs/DOKPLOY_DEPLOYMENT.md#cuenta-privada). For assisted generation, configure the [private pilot](docs/AGENT_AUTHENTICATION.md#piloto-web-privado) and connect a permitted account in **Ajustes → Tus agentes**.
3. Run `npm run worker` and `npm run dev` in separate terminals. Open [localhost:3000](http://localhost:3000). Kokoro downloads weights on first use.

Manual decks, study and the local dictionary work without an agent. Assisted features send relevant content to the selected provider. Use material you have permission to process. Web import is restricted to supported public sources. Audio setup requires local resources, image matches can remain pending and model output needs review.

### Verify a change

Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm run build`. For isolated native PostgreSQL checks, set `PG_BIN` to the PostgreSQL 17 binaries directory and run `npm run test:postgres`. It creates a temporary cluster for clean migrations, a populated upgrade, competing workers and recovery.

[Context](CONTEXT.md) · [Contributing](AGENTS.md) · [Decision history](docs/DECISIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [Workflow](docs/WORKFLOW.md) · [Data model](docs/DATA_MODEL.md) · [Agent runtime](docs/AGENT_RUNTIME.md) · [Providers](docs/AI_PROVIDERS.md) · [Media](docs/MULTIMEDIA.md) · [Dokploy deployment](docs/DOKPLOY_DEPLOYMENT.md) · [Deska](docs/DESKA_INTEGRATION.md) · [Requirements](docs/REQUIREMENTS.md) · [Roadmap](docs/ROADMAP.md) · [Deskathon](docs/HACKATHON.md)
