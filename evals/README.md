# Vokai Evals

Reproducible, offline-first evaluation framework for Vokai's contextual reading-to-flashcard pipeline. Built with TypeScript, Node 24 (`--experimental-strip-types`), and Zod using existing repository dependencies.

## Layout

- `schemas/` — Zod contracts for datasets (`dataset.ts`) and recorded outputs, evaluations, traces, and metrics (`run.ts`).
- `datasets/` — Versioned `pilot-v1` corpus (`pilot-dev.jsonl`, `pilot-holdout.jsonl`: 20 dev / 20 holdout cases across 9 categories, zero cross-split lemma overlap) and deterministic validator/hasher (`load.ts`).
- `rubrics/` — Versioned scoring rubric (`v1.json`, 0–2 scale) separating deterministic checks, heuristic triage, and human judgment.
- `metrics/` — Pure scorers (`scoring.ts`), formal aggregator with explicit numerators/denominators/missing counts (`aggregate.ts`), and run comparator (`compare.ts`).
- `fixtures/` — Controlled synthetic response fixtures (`synthetic-baseline-responses.jsonl`, `synthetic-improved-responses.jsonl`) exercising valid, invalid, duplicate, out-of-order, missing-particle, wrong-citation, ambiguous, wrong-pronunciation, and incomplete cases.
- `experiments/` — Frozen ablation study manifest (`ablation-v1.json`), the eight-case Pilot A subset (`pilot-a-dev-8.json`) and the three-provider comparison (`provider-compare-v1.json`, 6 planned and 12 maximum requests inside the 52-request global ceiling).
- `runners/` — Offline runner with network guard (`offline.ts`), Markdown reporter (`report.ts`), live capture (`live-pilot.ts`), exclusive request ledger (`budget-ledger.ts`), comparison planner (`live-compare.ts`) and CLI scripts.
- `results/synthetic/` — Generated reports from **synthetic offline fixtures** only (never real model accuracy).
- `results/local/` — Gitignored directory for private or future real provider runs.

## Commands

```bash
npm run eval:validate
npm run eval:offline
npm run eval:report
```

The default offline and report commands write to ignored `evals/results/local/`. Run them in the order shown. Committed examples live under `evals/results/synthetic/`.

Custom run comparison:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning evals/runners/offline-cli.ts evals/fixtures/synthetic-improved-responses.jsonl evals/results/synthetic/improved-run.json synthetic-offline-improved-v1
node --experimental-strip-types --disable-warning=ExperimentalWarning evals/runners/report-cli.ts evals/results/synthetic/baseline-run.json evals/results/synthetic/improved-run.json evals/results/synthetic/comparison-report.md
```

## Live comparison

```bash
npm run eval:live                 # dry run: plan, hashes, GET /activity and POST /check (no inference)
npm run eval:live -- --execute    # spends at most the manifest ceiling
npm run eval:live -- --reconcile 3 "process killed; not replayed"  # study and global ledgers
npm run eval:score                # offline scoring, eval-<arm>.json, summary and blind review sheet
```

Each provider service is addressed with `VOKAI_EVAL_ANTIGRAVITY_URL`, `VOKAI_EVAL_CODEX_URL` and `VOKAI_EVAL_CLAUDE_URL` plus `VOKAI_AGENT_PILOT_TOKEN`. The runner reads only the dev split, rotates provider order between batches and never retries a failed arm.

- **One spender.** A persistent ledger takes an exclusive lock file. A second process fails with `LedgerLockedError`. A lock left by a dead process on the same host is replaced; a lock from another host or container is always treated as held.
- **Outcome before the next call.** Every claim is written before dispatch and settled after the body is read. After a crash, an attempt without an outcome blocks further claims until `--reconcile` marks it counted. It is never replayed.
- **Two ceilings.** The study ledger (12) charges the global ledger (52) on each claim. `VOKAI_EVAL_MAX_REQUESTS` can lower the study ceiling, never raise it.
- **Exact trace.** Capture recomputes the assembled instruction hash for the schema it sent. A service reporting another hash, even well formed, is recorded as `prompt_trace_mismatch` with its data discarded. Transport, trace and schema validity are separate fields.
- **Recoverable log.** `evals/results/local/<experiment>/attempts.jsonl` gains one line per attempt with provider, harness version, requested and reported model and effort, latency through body completion, error kind and provider-reported tokens or `null`.

## Repeated targets

Manifests without `candidateShape` reproduce the legacy input. The H03 comparison uses `legacy` and `occurrence`. The latter sends the target span's start and ordinal for repeated forms, matching deck generation. No expected meaning or pronunciation is sent. See the [live control and offline repair replay](../docs/engineering/occurrence-ablation.md) and [current ledger](../docs/engineering/functional-validation.md#ledger-reconciliation). The two H03 studies each have a one-request ceiling, already consumed.

```sh
node --test tests/occurrence-ablation.test.ts
# With the respective private captures, offline only
node evals/runners/occurrence-ablation-cli.ts evals/experiments/h03-legacy-v1.json
node evals/runners/occurrence-ablation-cli.ts evals/experiments/h03-occurrence-v1.json
```

## Important Distinctions

- **Synthetic fixtures vs live runs:** synthetic offline outputs verify evaluator logic and rejection tracking. They do **not** measure real Antigravity or LLM quality.
- **Label provenance:** `source_verified` covers bundled linguistic evidence (e.g., CMUdict `3.0.0` pronunciations for heteronyms). `ai_proposed` and `pending_review` labels are provisional and are never reported as independent human ground truth.
- **Pilot size:** 40 cases (20 `dev` / 20 `holdout`) are exploratory and cannot establish statistical superiority.
- **Token counts:** `verifiedTotalTokens` remains `null` whenever `tokenSource !== "provider"` (e.g., Antigravity ACP).
- **Privacy:** keep personal passages, credentials, session material, and raw private traces out of Git.
