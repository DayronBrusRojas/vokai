# Experimental Pilot & Repair Strategy Analysis

- **Status:** Harness ready; **live execution blocked** (authorized Antigravity pilot service is unreachable in this environment: `enabled=true`, `reachable=false`, `errKind="unavailable"`, Docker unavailable). **0 / 12** authorized pilot requests consumed (**52 / 52** remaining in the global provisional cap).
- **Policy:** Per the experiment safety rule, no live inference was attempted outside the sanctioned pilot HTTP service, and no synthetic output is presented as live results.

## Budget-Capped Live Capture Harness

- [`evals/runners/live-pilot.ts`](../../evals/runners/live-pilot.ts): implements `createRequestBudget(maxRequests, { ledgerPath? })` (hard synchronous cap `0..52` covering retries, repairs, concurrent claims, and optional restart-safe atomic ledger persistence; in-memory only when `ledgerPath` is omitted), `checkPilotAvailability()` (`GET /activity` preflight), and `capturePilotLearnCall()` (verifies prompt trace match, captures raw output, errors, latency, `effectiveModel`, `promptVersion`, `templateHash`, `assembledHash`, and keeps `tokenSource: "unavailable"`).
- [`evals/runners/live-pilot-cli.ts`](../../evals/runners/live-pilot-cli.ts): reuses production `combinedOutputSchema` from [`src/workflow/generation/model-requests.ts`](../../src/workflow/generation/model-requests.ts) and verifies `assembleAuthoritativePrompt` hashes on startup; defaults to `dry_run` reporting `budgetMode: "persistent"` (`evals/results/local/pilot-a.budget.json`, gitignored); refuses `--execute` when the pilot service is missing, unreachable, or busy; writes raw captures to gitignored `evals/results/local/`.
- Offline verification is tested via a local loopback stub in [`tests/live-pilot.test.ts`](../../tests/live-pilot.test.ts) (`0` real AI calls), covering concurrency (`Promise.allSettled`), retry accounting, restart persistence, and exact prompt-assembly hash agreement.

## Planned Pilot Experiments (Not Yet Executed)

1. **Pilot A (`dev`-only, 8 cases — [`evals/experiments/pilot-a-dev-8.json`](../../evals/experiments/pilot-a-dev-8.json)):**
   - Covers `3 polysemy` (`dev-poly-01..03`), `2 phrasal_verb` (`dev-phr-01..02`), and `3 heteronym` (`dev-het-01..03`). Zero `holdout` access.
   - Max budget: `4` requests (`2` combined batches of 4 + `2` repair/retry reserve).
   - Separates model output, software-accepted output, and linguistically evaluated output.
2. **Pilot B (`vocabulary@v2` vs `vocabulary@v3` draft — [`evals/experiments/vocabulary-v3-draft.md`](../../evals/experiments/vocabulary-v3-draft.md)):**
   - [`evals/experiments/vocabulary-v3-contract.ts`](../../evals/experiments/vocabulary-v3-contract.ts) keeps `vocabulary@v3` strictly outside production, requiring 0-based `occurrenceIndex` (optional UTF-16 `startOffset`/`endOffset`) across 2 repeated-word passages (`record`, `wind`, `lead`, `bat`).
   - Max budget: `8` requests (`2` for `v2` + `2` for `v3` + `4` reserve).
   - Requires adding `v3` side-by-side under an opt-in experimental task ID in the pilot container (keeping `vocabulary@v2` untouched) before live execution.

## Conceptual Evaluation of Repair Strategies (A / B / C)

| Strategy | Advantages | Limitations | Cost / Quota | Key Risk |
| --- | --- | --- | --- | --- |
| **A. Reject and regenerate** *(current)* | Simple, preserves trust boundary, avoids choosing between bad conflicting drafts | Extra latency and quota on conflicts; new call may still fail or repeat the mistake | 1–2 extra calls per conflicting candidate | Wasted retries if conflicts stem from prompt ambiguity |
| **B. Model-as-selector** *(proposed idea)* | Can pick the contextually best candidate among existing drafts without regenerating full fields | Still subject to model bias/hallucination; adds a second prompt surface that must be versioned and evaluated | +1 call per conflict (bounded only when conflicts occur) | Can endorse a flawed draft if all conflicting options are wrong |
| **C. Contextual / linguistic rules** | Deterministic, instant, zero token/quota cost, fully reproducible | Only handles cases with strong explicit evidence (POS tags, particle retention, unique offset, CMUdict rules) | 0 requests | False positives/negatives if rules overreach beyond curated patterns |

**Empirical justification status:** Because **0 live pilot requests** have run yet, real conflict frequency in Antigravity is **unknown**. Do **not** add Strategy B (second AI judge/selector) until a live pilot measures how often conflicting duplicates occur relative to total requests. A hybrid C-then-A path (deterministic rules first, bounded regeneration second) remains the lowest-risk default.

## Limitations & Prerequisites to Run Live

- Running Pilot A and B requires a reachable, verified Antigravity pilot service (`GET /activity` -> `200`, `busy: false`) and explicit founder execution of `live-pilot-cli.ts --execute`.
- `combinedOutputSchema` is now wired directly from production into `live-pilot-cli.ts` (`dry_run` verifies `promptVersion: "v2"` and SHA-256 `assembledHash` offline). `vocabulary@v3` remains strictly outside production and pilot registration until explicitly approved for Pilot B.
- Persistent budget tracking covers single-process runs and restarts via an atomic JSON ledger (`evals/results/local/pilot-a.budget.json`). Running two separate OS processes simultaneously against the same ledger file is not supported without file locking.
- Even after completing 12 live pilot requests, sample size (`8` cases + `2` passages) will remain exploratory and cannot prove statistical superiority.
