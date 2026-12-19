# Live evaluation guard and provider comparison

2026-12-19 · Commit `803dd0c` · [Evals README](../../evals/README.md#live-comparison) · Manifest [`provider-compare-v1.json`](../../evals/experiments/provider-compare-v1.json)

**Guard implemented and tested offline. Real comparison not executed: 0 of 12 study requests and 0 of 52 global requests consumed.**

## Defects fixed before any inference

| Audit finding | Reproduction | Fix |
| --- | --- | --- |
| A well-formed but wrong `assembledHash` was accepted | A stub returning 64 zeroes with HTTP 200 produced `ok: true` | [`capturePilotLearnCall`](../../evals/runners/live-pilot.ts) recomputes the assembled hash for the schema it sent and requires equality. The record keeps `transportOk`, `traceMatch` and `schemaValid` separately. Data from a mismatched trace is discarded |
| Two processes could spend the same budget | The JSON ledger had no exclusion | [`budget-ledger.ts`](../../evals/runners/budget-ledger.ts) takes an exclusive lock file. A second process gets `LedgerLockedError`. A lock left by a dead PID is replaced |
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
| Arms | Antigravity ACP, Codex CLI, Claude Code CLI, each `fast` with the account default model |
| Requests | 6 planned (2 batches of 4 per arm), 12 maximum including probes, errors and repairs |
| Availability | No service URL configured locally, so the plan is empty and nothing would be sent |

The fast preset maps to different models per provider, so the comparison is between whole configurations. Eight cases give an exploratory signal only. The blinded rubric fields stay empty until a human reviewer scores them.

## Why the real run did not happen

- **Isolation.** The protocol requires isolated agent profiles with no real user work. The production profiles serve the founder's own jobs. The only local CLIs are the founder's everyday profiles, one of them running this development session.
- **Cost.** Neither the plan pages nor the CLIs expose whether usage beyond the plan is enabled. Without the founder's confirmation, zero additional spend cannot be established.
- **Claude Code.** Signing in must be done by the operator inside the Claude container.

To run it, start the three services on a private host with fresh profiles, sign in each one through its official flow, confirm that extra usage is off, then:

```bash
export VOKAI_AGENT_PILOT_TOKEN=…   # same token as the services
export VOKAI_EVAL_ANTIGRAVITY_URL=http://127.0.0.1:3812
export VOKAI_EVAL_CODEX_URL=http://127.0.0.1:3813
export VOKAI_EVAL_CLAUDE_URL=http://127.0.0.1:3814
npm run eval:live              # check plan and availability
npm run eval:live -- --execute # at most 12 requests
```

Raw attempts go to `evals/results/local/provider-compare-v1/attempts.jsonl`, which is ignored by Git.

The [ablation study](../../evals/experiments/ablation-v1.json) stays separate and depends on captured outputs from this run. No holdout case is read by any live runner.

## Experiment register

Product runs (what Vokai sent to a model):

| UTC date | Provider / harness | Model and settings | Result |
| --- | --- | --- | --- |
| 2026-12-11 | Google / Antigravity ACP | Gemini 4 Hydrogen, low | [96/100 published, 96/96 citation offsets](../PERFORMANCE.md#phase-44--one-live-chapter-run). No semantic accuracy measured |
| 2026-12-18 | Synthetic / offline | None | Evaluator fixtures, 4/40 and 3/40 unpublished |
| 2026-12-19 | — | — | Provider comparison prepared, not executed |

Development tooling (who wrote the code) is a separate register. Only sessions with direct evidence are listed:

| Date | Commits | Harness | Model reported to the session |
| --- | --- | --- | --- |
| 2026-12-19 | `803dd0c` to the documentation commits of this branch | Claude Code 2.1.318 | `claude-opus-5-5` |

Earlier commits have no recorded model and stay unattributed.
