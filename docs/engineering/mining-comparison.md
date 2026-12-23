# Does requiring an occurrence index improve mining?

20 December 2026 UTC · `mining-schema-v1` · runner `4835529` · service `f6e2dfc` · ARM64 · Node 24.24.0

The [two development passages](../../evals/experiments/vocabulary-v3-contract.ts) contain four repeated forms with eight annotated spans. Input contains only sentence IDs, text, B2 level, limit 8 and preview disabled. Both arms use the deployed `vocabulary@v2` instructions. The treatment substitutes the experimental output schema requiring a zero-based occurrence index. [Code](../../evals/runners/mining-comparison.ts) · [tests](../../tests/mining-comparison.test.ts)

| Start UTC | Passage | Contract | Latency ms | Returned / accepted | Target spans |
| --- | --- | --- | ---: | ---: | ---: |
| 06:24:14.417 | 1 | v2 | 5,145 | 5 / 5 | 4 / 4 |
| 06:24:19.613 | 1 | indexed | 3,919 | 4 / 4 | 4 / 4 |
| 06:24:23.572 | 2 | indexed | 3,823 | 7 / 7 | 4 / 4 |
| 06:24:27.437 | 2 | v2 | 4,369 | 7 / 7 | 4 / 4 |

All four real calls used Antigravity ACP 1.6.0, requested fast, requested model null, effective display label `Gemini Helium · low`. Exact model revision, separate reported effort field and token counts were null. All schemas and prompt traces matched. Zero retries, repairs, rejections or missed target spans. Mean latency was 4,757 ms for v2 and 3,871 ms with the indexed schema. Two samples per arm cannot establish a speed advantage. Both reached 8/8. The extra resolved candidates (4 vs 3) are outside the annotated targets. This experiment cannot score their usefulness, semantic precision, examples, translations, pronunciation or publication. Those outcomes were not collected.

### Reproduction and limits

- `pilot-b-v1` dataset SHA-256 `ffb720738804ff342bf4f1de5a86d39d3ab2b817768b32c182e7b139e41efa89`
- Template `76a43a6ab27be22278067ad32c57b024a1479f5082fb7b6e84298bff620110c9`
- Assembled v2 `a17ff85583eea803d21fb1ee4ebfbb53a887213d7ad42f47c57b5cfd02823eae`
- Assembled indexed `0871402255f2747643452257919fdd1aa184b02c7cdb27bf62ce95da9682795a`

Run `node evals/runners/mining-comparison-cli.ts` to inspect the plan and add `--score` to replay private captures. Adding `--indexed-prompt` selects the separate full comparison with `vocabularyIndexed@v3`. Its service must opt in with `VOKAI_EVAL_MINING_V3=1` and use a signed-in isolated profile. The production catalog remains unchanged. No such profile was signed in, so the new prompt has only contract tests. No holdout data was used. See the [position ablation](occurrence-ablation.md) for the distinct case where the wrong sense passes validation.

### Cumulative request register

The [previous register](functional-validation.md#ledger-reconciliation) counted 31 observed attempts and six excess reservations. Four new observed calls bring the total to **35 observed, 41 charged against 52, 11 available**. Failures stay charged. The six uncertain reservations cannot be reused. No Claude inference has run. Keep using the single shared ledger, avoid simultaneous application jobs and stop on uncertain outcome. The empty-profile checks and offline replays issued no inference.

## 2026 evidence update

This report preserves its original checkpoint. See the [versioned inventory](../benchmark/README.md), [per-call study metadata](../benchmark/2026/captures.json) and [later repair experiment and cumulative budget](../benchmark/2026/README.md#translation-repair). Missing model IDs and effort fields remain unknown.
