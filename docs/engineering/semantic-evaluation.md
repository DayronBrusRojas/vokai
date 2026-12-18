# Semantic Evaluation (Vokai Evals)

- **Decision record:** `D56` ([`docs/DECISIONS.md`](../DECISIONS.md))
- **Status:** Framework implemented and verified on **synthetic offline fixtures only** (no live model scores yet)

## Original Problem

Structural unit tests (`zod`, `validateDeckResult`) guarantee shape and source quotes, but cannot distinguish semantically wrong translations (e.g., `"cargar"` for `"charged with fraud"`) or measure quality across prompt iterations.

## Design Overview

Vokai Evals lives under [`evals/`](../../evals/README.md) in TypeScript/Node 24 with zero new dependencies:

- **Schemas:** [`evals/schemas/dataset.ts`](../../evals/schemas/dataset.ts) and [`evals/schemas/run.ts`](../../evals/schemas/run.ts).
- **Corpus (`pilot-v1`):** 40 original `CC0-1.0` cases split into 20 `dev` ([`pilot-dev.jsonl`](../../evals/datasets/pilot-dev.jsonl)) and 20 `holdout` ([`pilot-holdout.jsonl`](../../evals/datasets/pilot-holdout.jsonl)) across 9 categories, validated with zero cross-split lemma overlap and exact UTF-16 offsets (SHA-256 `f0b58ad319a84b0cf1a5340d43297b5eef38d867b1aa8a493c92409f89101d75`).
- **Label honesty:** `6 source_verified` (CMUdict `3.0.0` pronunciations for heteronyms), `31 ai_proposed`, `3 pending_review`, and `0 manually_reviewed`. AI-drafted labels are never presented as human ground truth.
- **Rubric:** [`evals/rubrics/v1.json`](../../evals/rubrics/v1.json) (`0–2` scale across contextual sense, translation fidelity, example coherence, naturalness, and ambiguity handling).
- **Metrics:** [`evals/metrics/scoring.ts`](../../evals/metrics/scoring.ts), [`evals/metrics/aggregate.ts`](../../evals/metrics/aggregate.ts), and [`evals/metrics/compare.ts`](../../evals/metrics/compare.ts) separate `deterministic`, `heuristic_triage`, `rubric`, and `operational` metrics. Empty denominators return `null`; `verifiedTotalTokens` stays `null` when `tokenSource !== "provider"`; unpublished candidates remain in denominators.
- **Offline isolation:** [`evals/runners/offline.ts`](../../evals/runners/offline.ts) blocks `globalThis.fetch` during evaluation and stamps synthetic outputs prominently.

## Observed Synthetic Fixture Results

These tracked artifacts validate **evaluator logic only** — they do **not** measure real Antigravity accuracy:

- [`evals/results/synthetic/baseline-report.md`](../../evals/results/synthetic/baseline-report.md): 40 cases, 4 unpublished candidates, catches `known_bad_translation` (1), `missing_phrasal_particle` (1), `citation_mismatch` (1), `offset_mismatch` (1), `duplicate_candidate_id` (1), `schema_invalid` (2), `unhandled_ambiguity` (2), `wrong_pronunciation` (1), `missing_response` (1), while passing valid synonym `"gestiona"` and out-of-order batches.
- [`evals/results/synthetic/comparison-report.md`](../../evals/results/synthetic/comparison-report.md): detects `3` improved cases (`dev-het-01`, `dev-phr-01`, `dev-poly-02`) and `0` regressions.

## Regression Tests

[`tests/evals.test.ts`](../../tests/evals.test.ts) (5 tests): dataset quota/offset/leakage validation, duplicate/bad-offset/surrogate-split rejection, empty denominator and null token handling, network-blocked offline reproducibility + scenario differentiation + comparison, and `ablation-v1.json` 52-request budget cap verification.

## Limitations

- `pilot-v1` (20 `dev` / 20 `holdout`) is exploratory and insufficient for statistical superiority claims.
- 34 cases still require founder manual review (`31 ai_proposed`, `3 pending_review`).
- Synonym/stem matching is heuristic triage and does not prove semantic equivalence.

## Reproduction Commands

```bash
npm run eval:validate
npm run eval:offline
npm run eval:report
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/evals.test.ts
```
