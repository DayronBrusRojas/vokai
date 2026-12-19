# Experiment index and proposed comparison

Reader audit · 2026-12-19 · `69a9c57` · **Zero live inference requests during this review**

## Development history

No model-level attribution was established from the reviewed engineering reports, README or commit trailers. Changes such as `2423c97` document a product integration. They do not identify who or what wrote the code. Keep this register separate from product runs. For future verified development entries record date, change, tool/harness and version, explicitly reported model or unknown, task and a sanitized evidence reference. Do not reconstruct private agent histories.

## Product history

Dates below are **documentation commit dates** unless a UTC run timestamp is present. Unknown versions and models stay unknown. Product timings include different workloads. Treat each as a case study.

| Evidence date | Provider / harness | Reported model and settings | Evidence and limits |
| --- | --- | --- | --- |
| 2026-12-10 · `0ff8992` | Local / llama.cpp | Qwen3 4B Q4, CPU | [Phase 3](../../WORKFLOW.md), ten cards. Historical reasoning route. |
| 2026-12-11 · `8e131f6` | Google / Antigravity ACP | Unknown | [Private pilot](../../PERFORMANCE.md#phase-41-private-pilot), two grounded items and a separate interrupted ten-card job. |
| 2026-12-11 · `6abd030` | Google / Antigravity ACP | Gemini 4 Hydrogen, low | [Phase 4.4](../../PERFORMANCE.md#phase-44--one-live-chapter-run), 96 published out of 100 requested, 96/96 citations matched offsets. No overall semantic accuracy was measured. |
| 2026-12-11 · `bdf502c` | Google / Antigravity ACP | Gemini 4 Hydrogen, low | [Smart Reader](../../PERFORMANCE.md#translation-experiment), ten-sentence translation timing. |
| 2026-12-18 · `2423c97` | OpenAI / Codex CLI | No evaluated model | [Device-flow evidence](../../AGENT_AUTHENTICATION.md#piloto-privado-de-codex). No comparable live card score established. |
| 2026-12-18 22:07:35.827 UTC | Synthetic / Vokai offline | No model, combined v2, rubric v1 | [Baseline](../../../evals/results/synthetic/baseline-run.json), 4/40 unpublished. |
| 2026-12-18 22:07:37.203 UTC | Synthetic / Vokai offline | No model, same configuration | [Improved fixture](../../../evals/results/synthetic/improved-run.json), 3/40 unpublished. Both traces report `3ee1ccc` with a dirty checkout. |
| 2026-12-19 · `69a9c57` | Offline rerun | Node 24.11.1, no model | Both [fixture](../../../evals/fixtures) summaries reproduced in memory by [runOfflineEvaluation](../../../evals/runners/offline.ts). [Dry run](../../../evals/runners/live-pilot-cli.ts) assembled the live schema only. |

No controlled three-way live result was located in tracked [results](../../../evals/results). [Claude](claude.md) remains pending. Do not infer a running harness version from a Dockerfile. [Antigravity defaults](../../../deploy/antigravity/Dockerfile) even differ by target architecture. [Codex](../../../deploy/codex/Dockerfile) pins 0.177.3 at build time.

## Reproduced and inspected gaps

- [Pilot A](../../../evals/experiments/pilot-a-dev-8.json) specifies 4 maximum requests, 12 across the pilot and a separate provisional ceiling of 52. The [CLI](../../../evals/runners/live-pilot-cli.ts) defaults to 12, takes one Antigravity URL and reads only case IDs and batch size from the manifest. Its normal loop covers two batches and breaks on failure. It has no three-provider coordinator. The current dry run does not verify connections or remaining funds.
- [Dataset loading](../../../evals/datasets/load.ts) reads both files before selecting dev cases. Offline validation intentionally checks both splits. Live capture currently filters out holdout before dispatch but hashes the whole corpus. Use a dev-only reader for the new run and validate exact ordered membership before the first dispatch.
- [Budget claims](../../../evals/runners/live-pilot.ts) persist before dispatch and survive restart. The JSON ledger is safe for a single writer. Two processes can read the same starting balance. [Existing tests](../../../tests/live-pilot.test.ts) exercise shared-object concurrency. Require exclusive ownership, fail closed on corrupt ledgers and reconcile incomplete attempts without automatic replay. Save each outcome before the next call.
- **Trace probe.** Replaced fetch in memory with an HTTP 200 JSON response containing the correct `resolvePromptSpec("combined")` fields, `assembledHash` of 64 zeroes and `data: { unexpected: true }`. With one in-memory claim and the real [combined schema](../../../src/workflow/generation/model-requests.ts), `capturePilotLearnCall` returned `ok: true`. It checks hex format only. The [app](../../../src/agents/pilot.ts) checks equality. Recompute exact hashes in capture and distinguish transport, matching trace, schema validity, candidate association and semantic judgment. Add a negative test. A successful HTTP request alone earns no card credit.
- The [offline runner](../../../evals/runners/offline.ts#L103) assembles a minimal entries schema for its trace. This explains the different assembled hash in synthetic history. Preserve the original trace when replaying live captures. Derive the sample warning from the actual subset instead of the hardcoded 40 cases in the recorded-output disclaimer. [Run schema](../../../evals/schemas/run.ts) has provider, effective model, dataset, commit, timestamp and prompt fields. Extend it compatibly for requested/effective effort, harness version, distinct batch attempts, errors and retry lineage. Current capture fixes tokens to unavailable and measures successful latency before reading the response body.

## Protocol for a later authorized trial

**Blocked.** Require three authorized, verified connections, non-billable availability, a confirmed budget and isolated services with no real user jobs, profiles shared with active work, production data or output paths. Check readiness and session independently. An idle service is insufficient. Stop for any required vendor login. No switching accounts after quota. Keep all captures under the [ignored local results directory](../../../.gitignore) without secrets, private aliases or user passages.

1. Create a separate comparison manifest referencing the eight ordered IDs in Pilot A. Preserve the original manifest and [ablation study](../../../evals/experiments/ablation-v1.json). Use `dev-poly-01..03`, `dev-phr-01..02`, `dev-het-01..03`. Verify the three heteronym pronunciations separately from the eight proposed Spanish labels. Have a reviewer check those labels before unblinding.
2. Reuse B2, identical sentences, lemmas, forms, candidate numbers 1–4 per batch, `combined@v2`, output schema and validation. Send the same two batches to Google / Antigravity ACP, OpenAI / Codex CLI and Anthropic / Claude Code CLI. Rotate provider order **between batches** to document timing effects, never to work around limits. Record configured and reported effort. A common “fast” preset can select different models. This compares whole configurations.
3. Six planned batch requests. Cap **all arms together at 12** including functional probes, errors, retries and repairs. A probe consumes reserve unless it is an approved first batch. Count ambiguous outcomes. No new allowance from older manifests. One serial controller, one persistent ledger and a strict ceiling independent of environment overrides. Reserve before each attempt. Refuse a thirteenth, even after restart. Harnesses may retry internally. If the founder requires a ceiling on underlying model calls and it cannot be enforced, keep the run blocked.
4. Capture UTC, commit and dirty state, provider, harness/version, requested and reported model/effort with provenance, prompt ID/version/both hashes, dataset version and both corpus/subset hashes, parameters, batch and attempt IDs, retry/repair parent, latency through body completion, result or sanitized error, reported token fields and request count. Keep private raw task responses separate from validated outputs. Link responses to case IDs, preserving missing, rejected and duplicate entries. Replay locally without network. Export only reviewed aggregates.
5. Publish the first pass separately from repaired results. Show requested, returned, valid and published counts out of eight per arm. Record rejection reasons, exact quote matches and UTF-16 offsets with applicable denominators and missing evidence. Obtain quotes and offsets from the same grounded assembly for each arm. Do not copy expected offsets into observations. Score sense, translation fidelity, example coherence and naturalness independently, blinded, using [rubric v1](../../../evals/rubrics/v1.json) on 0–2. Report counts, missing values and reviewer provenance.
6. [Scoring](../../../evals/metrics/scoring.ts) and [aggregation](../../../evals/metrics/aggregate.ts) currently provide heuristic sense triage. Propagate the human contextual-sense score separately. Keep automated useful cards/request distinct from reviewer-approved cards/request. Count every batch once, including failures, without multiplying latency or tokens by four cases. Missing provider usage stays null. Show individual latencies and coverage. Eight cases cannot establish a general winner.

### Reproduction anchors

| Value checked on 2026-12-19 | SHA-256 |
| --- | --- |
| `npm run eval:validate`, pilot-v1, 20 dev + 20 holdout, 31 proposed / 6 source-verified / 3 pending | `f0b58ad319a84b0cf1a5340d43297b5eef38d867b1aa8a493c92409f89101d75` |
| Audit-only subset, UTF-8 `JSON.stringify` of parsed [dev](../../../evals/datasets/pilot-dev.jsonl) rows filtered by manifest membership in file order, verified equal to manifest order | `456687b1801598338ac9a9fc11628212d0c964d6356b3e6d1a23f9cf133c5e8b` |
| `node evals/runners/live-pilot-cli.ts` without execution, template | `4b34e833e6aae8cf30b1ac48ceaed54b4a4f270e6fb25a6c66b115844f76fc92` |
| Same dry run, instructions plus production schema | `648fcd4f7de71de57d9bcb50b0aebd8d71bbcea426604c639a75c647fee7d739` |

### Follow-up designs, each with separate approval

Hold cases, validation and prompt fixed to vary a model within one harness, then vary effort within one model. Compare harnesses only with a demonstrably shared model and settings or report the confound. Change prompt versions in a separate paired run. Compare combined versus separate generation under equal case coverage with actual request counts. Replay identical saved outputs through different validators first, then separately budget repair strategies on identical failures. Leave vocabulary ablation and holdout untouched by the proposed comparison.
