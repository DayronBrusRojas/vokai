# Vokai Evals

Reproducible, offline-first evaluation framework for Vokai's contextual reading-to-flashcard pipeline. Built with TypeScript, Node 24 (`--experimental-strip-types`), and Zod using existing repository dependencies.

## Layout

- `schemas/` — Zod contracts for datasets (`dataset.ts`) and recorded outputs, evaluations, traces, and metrics (`run.ts`).
- `datasets/` — Versioned `pilot-v1` corpus (`pilot-dev.jsonl`, `pilot-holdout.jsonl`: 20 dev / 20 holdout cases across 9 categories, zero cross-split lemma overlap) and deterministic validator/hasher (`load.ts`).
- `rubrics/` — Versioned scoring rubric (`v1.json`, 0–2 scale) separating deterministic checks, heuristic triage, and human judgment.
- `metrics/` — Pure scorers (`scoring.ts`), formal aggregator with explicit numerators/denominators/missing counts (`aggregate.ts`), and run comparator (`compare.ts`).
- `fixtures/` — Controlled synthetic response fixtures (`synthetic-baseline-responses.jsonl`, `synthetic-improved-responses.jsonl`) exercising valid, invalid, duplicate, out-of-order, missing-particle, wrong-citation, ambiguous, wrong-pronunciation, and incomplete cases.
- `experiments/` — Frozen ablation study manifest (`ablation-v1.json`) with a 52-request provisional Antigravity cap (`draft_not_executed`).
- `runners/` — Offline runner with network guard (`offline.ts`), Markdown reporter (`report.ts`), and CLI scripts.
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

## Important Distinctions

- **Synthetic fixtures vs live runs:** synthetic offline outputs verify evaluator logic and rejection tracking. They do **not** measure real Antigravity or LLM quality.
- **Label provenance:** `source_verified` covers bundled linguistic evidence (e.g., CMUdict `3.0.0` pronunciations for heteronyms). `ai_proposed` and `pending_review` labels are provisional and are never reported as independent human ground truth.
- **Pilot size:** 40 cases (20 `dev` / 20 `holdout`) are exploratory and cannot establish statistical superiority.
- **Token counts:** `verifiedTotalTokens` remains `null` whenever `tokenSource !== "provider"` (e.g., Antigravity ACP).
- **Privacy:** keep personal passages, credentials, session material, and raw private traces out of Git.
