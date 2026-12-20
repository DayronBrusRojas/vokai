# Live evaluation guard and provider comparison

2026-12-19 · Commits `803dd0c` to `354f55a` · [Evals README](../../evals/README.md#live-comparison) · Manifest [`provider-compare-v1.json`](../../evals/experiments/provider-compare-v1.json)

**Guard implemented and tested. The first real runs used 8 of the 52 global requests on 2026-12-20. [First results](provider-comparison.md) · [Application ledger](functional-validation.md#ledger-reconciliation) · [Checkpoint after mining](mining-comparison.md#cumulative-request-register)**

## Defects fixed before any inference

| Audit finding | Reproduction | Fix |
| --- | --- | --- |
| A well-formed but wrong `assembledHash` was accepted | A stub returning 64 zeroes with HTTP 200 produced `ok: true` | [`capturePilotLearnCall`](../../evals/runners/live-pilot.ts) recomputes the assembled hash for the schema it sent and requires equality. The record keeps `transportOk`, `traceMatch` and `schemaValid` separately. Data from a mismatched trace is discarded |
| Two processes could spend the same budget | The JSON ledger had no exclusion | [`budget-ledger.ts`](../../evals/runners/budget-ledger.ts) takes an exclusive lock file. A second process gets `LedgerLockedError`. A lock left by a dead process on the same host is replaced. A lock from another host or container is never replaced automatically |
| A crash left no outcome | Claims were saved, outcomes were not | Each claim is written before dispatch and settled after the body is read. After a restart, an attempt without an outcome raises `UnreconciledAttemptError`. `--reconcile` marks it counted without replaying it |
| Corrupt ledgers were partly trusted | `claims` was not checked | Inconsistent counts, numbering or JSON fail closed |
| The 12 and 52 ceilings were independent | Separate files with no relation | The study ledger charges the global ledger on every claim. An environment override can lower the study ceiling but never raise it |
| Latency stopped at the headers and tokens were fixed to unavailable | `performance.now()` ran before reading the body | Latency now covers the full body. Provider-reported tokens are kept and missing ones stay `null` |
| Holdout text was loaded by the live runner | `loadPilotDataset` read both files | [`loadDevSubset`](../../evals/datasets/load.ts) reads only the dev file and rejects IDs outside it |
| One provider only | The CLI took one Antigravity URL | [`live-pilot-cli.ts`](../../evals/runners/live-pilot-cli.ts) plans Antigravity, Codex and Claude Code through the same `/learn` contract. Provider order rotates between batches, and a failed arm is not retried |

Offline replays were unchanged: `npm run eval:validate` reports 40 valid cases with hash `f0b58ad3…1d75`, and the synthetic baseline still has 4 unpublished candidates. Synthetic results measure the evaluator, not any model.

## Comparison plan

`npm run eval:live` (dry run) on 2026-12-19, commit `d377a90`:

| Field | Value |
| --- | --- |
| Task and prompt | `combined@v2`, template `4b34e833…6fc92`, assembled `648fcd4f…7d739` |
| Cases | `dev-poly-01..03`, `dev-phr-01..02`, `dev-het-01..03`, subset hash `024b9b4b…e413c` (canonical `computeDatasetHash`, a different serialisation from the audit's anchor) |
| Arms | Antigravity ACP, Codex CLI, Claude Code CLI, each `fast` with no model alias (Antigravity picks a Flash model, the others use the account default) |
| Requests | 6 planned (2 batches of 4 per arm), 12 as the ceiling. No automatic retries; `/activity` and `/check` consume no budget |
| Candidates | Same shape as production `batchInputs`: lemma, form, sentence and CMUdict `phoneticOptions` for heteronyms. No expected label |
| Planning | An arm is planned only when its URL is set, `/activity` reports it idle and `/check` reports a session. `--providers=a,b` limits a controlled repeat |

The fast preset maps to different models per provider, so the comparison is between whole configurations. Eight cases give an exploratory signal only. The blinded rubric fields stay empty until a human reviewer scores them.

## Status of the real run

Run on 2026-12-20 with Antigravity and Codex: 4 comparison requests and 4 effort-ablation requests, all with matching traces. Claude Code had no signed-in profile. The isolated profiles were started on the private host but never signed in, so the production profiles were used while idle. See [results, deviation and blind review](provider-comparison.md).

To repeat with fresh profiles, start the three services on a private host, sign in each one through its official flow, confirm that extra usage is off, then:

```bash
export VOKAI_AGENT_PILOT_TOKEN=…   # same token as the services
export VOKAI_EVAL_ANTIGRAVITY_URL=http://127.0.0.1:3812
export VOKAI_EVAL_CODEX_URL=http://127.0.0.1:3813
export VOKAI_EVAL_CLAUDE_URL=http://127.0.0.1:3814
npm run eval:live              # plan, /activity and /check
npm run eval:live -- --execute # at most 12 requests
npm run eval:score             # offline scoring and blind review sheet
```

Raw attempts go to `evals/results/local/<experiment>/attempts.jsonl`, which is ignored by Git. The [validator ablation](../../evals/experiments/ablation-v2.json) replays those captures offline. No holdout case is read by any live runner.

[Current inventory and request balance](../benchmark/2026/README.md) · [Authorized catalogues](../benchmark/providers.md)

## Experiment register

Product runs (what Vokai sent to a model):

| UTC date | Provider / harness | Model and settings | Result |
| --- | --- | --- | --- |
| 2026-12-11 | Google / Antigravity ACP | Gemini 4 Hydrogen, low | [96/100 published, 96/96 citation offsets](../PERFORMANCE.md#phase-44--one-live-chapter-run). No semantic accuracy measured |
| 2026-12-18 | Synthetic / offline | None | Evaluator fixtures, 4/40 and 3/40 unpublished |
| 2026-12-20 04:46 | Google / Antigravity ACP (image with CLI 1.6.0) | `Gemini Helium · low` reported, mode fast | [8/8 accepted offline, 2 batches, ~7 s each](provider-comparison.md) |
| 2026-12-20 04:46 | OpenAI / Codex CLI 0.177.3 | Model not reported, effort low | [8/8 accepted offline, 2 batches, ~14–15 s each, ~9.3k tokens per batch](provider-comparison.md) |
| 2026-12-20 04:48 | Antigravity and Codex | Balanced: `Gemini Helium · medium`, Codex medium | [Effort ablation, 4 requests](provider-comparison.md#effort-ablation-balanced-mode) |
| 2026-12-20 05:31 | Antigravity ACP 1.6.0 and Codex CLI 0.177.3 | Advanced, Gemini Helium high and Codex requested high | [Four calls, two per provider](effort-comparison.md) |
| 2026-12-20 05:34–05:43 | Codex CLI 0.177.3 | Default model, low requested | [17 application attempts, eight cards across two decks](functional-validation.md) |
| 2026-12-20 05:48 | Antigravity ACP 1.6.0 | Gemini Helium low | [Two calls with and without position](occurrence-ablation.md) |
| 2026-12-20 | Antigravity ACP 1.6.0 | Gemini Helium low | [Mining schemas, four attempts](mining-comparison.md) |
| 2026-12-20 | Antigravity ACP 1.6.0 | Gemini Helium low | [Two matched translation-repair rounds, six attempts](../benchmark/repair.md) |
| 2026-12-20 | Anthropic / Claude Code 2.1.318 | — | Not run: no signed-in profile |

Development tooling (who or what wrote the code) is a separate register from product runs. No development model is attributed in this repository: the commits carry no model evidence, so none of them, earlier or current, is credited to a specific model.
