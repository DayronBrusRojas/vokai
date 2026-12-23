# H03 · Can the model identify the requested occurrence?

**20 December 2026 UTC.** Two live calls on the same reported model, six proposals, then an offline replay through the deck generator. The first-pass [effort study](effort-comparison.md) found schema-valid responses that chose the other sense of a repeated word. This follow-up isolates the missing selector. It does not establish human-rated accuracy.

## Intervention

The sentence “The wind made her wind the clock” supports both *viento* and *dar cuerda*. Before `4159123`, a validated UTF-16 offset reached the citation but disappeared from the combined enrichment input. The lookup path already sent a position. The new [helper](../../src/domain/study-evidence.ts) adds `targetOffset: 18` and `targetOccurrence: { number: 2, of: 2 }` only for a verified repeated form. The ordinal is one-based for readability. The underlying mining index remains zero-based. The selected span is input, like a reader's selection. No expected translation, sense, part of speech or correct IPA was provided.

We expected a better match on the two second occurrences. The first occurrence of *record* was a control. Both batches used the same order, schema, B2 level, CMUdict options, Vokai task and instructions. The [control](../../evals/experiments/h03-legacy-v1.json) retained the legacy payload. The [treatment](../../evals/experiments/h03-occurrence-v1.json) added the selector. Each manifest allowed one request. The runner in `0e985f8` was mounted read-only over the isolated `f6e2dfc` app image. The existing idle Antigravity service handled both calls through Vokai's authenticated `/learn` contract. Its paid-credit setting was off. No production code or profile was replaced.

- Node 24.24.0, Antigravity ACP 1.6.0, requested model null, Vokai fast (requested low), ACP label `Gemini Helium · low`. Separate reported-effort and token fields were null. No model revision was exposed.
- `pilot-v1`, dev-het-01, 02 and 03 only, rubric v1. Subset SHA-256 `dc146176268728836152fc3fa5a21f571fa69446106c68e07c9ddbdca916b0aa`.
- `combined@v2` template `4b34e833e6aae8cf30b1ac48ceaed54b4a4f270e6fb25a6c66b115844f76fc92`, assembled `648fcd4f7de71de57d9bcb50b0aebd8d71bbcea426604c639a75c647fee7d739`. Assembly excludes passage data, so the input shape is logged separately. Both traces matched.

| Start UTC | Input | Body complete | Returned / requested | Rejected | Sense triage | Model IPA choice |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 05:48:19.973 | Legacy | 6,161 ms | 3/3 | 0 | 1/3 | 0/3 |
| 05:48:28.383 | With selector | 5,726 ms | 3/3 | 0 | 3/3 | 2/3 |

Zero live retries, repairs, errors or incomplete batches. Time to first study card and actual publication are null for direct evaluation calls. The reported timings include transport. The 435 ms difference is not a speed claim.

| Dev target | Legacy meaning | With selector | Observation |
| --- | --- | --- | --- |
| record, first | grabar | grabar | Same verb. Both chose CMUdict variant 3. The generator's contextual rule selected the verb IPA in both replays. |
| wind, second | viento | dar cuerda | The original whole-sentence translation conveyed winding a clock, but the example illustrated blowing wind. The new example uses a pocket watch. |
| lead, second | guiar, dirigir | plomo | Both translated the pipes as metal. Only the second example described metal rather than leading a project. |

The translation and example observations are an AI review of public dev outputs. The numeric sense checks are term-list heuristics. One fixed-order pair cannot separate an input effect from sampling variation. The selector fixes a demonstrable loss of information. Retain it, leave defaults unchanged and obtain blinded human judgments before generalizing.

## Four offline observations of the same response

[Replay code](../../evals/runners/occurrence-ablation.ts) · [Tests](../../tests/occurrence-ablation.test.ts) · `9f1511b`. For each arm we reuse its own capture. The direct observation counts raw entries in an already structured response. A separate unconstrained free-text generation would require a different registered contract and was not measured. The replay is restricted to initially valid, complete dev batches of up to four.

| Replay input, per arm | Raw entries | Individually schema-valid | Unique validated candidates | Cards after generation | Repair calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 3 | 3 | 3 | 3 | 0 |
| Offline duplicate of candidate 2 | 4 | 4 | 2 | 3 | 2 simulated |

The negative control appends a second copy of candidate 2. [Association](../../src/workflow/generation/entry-association.ts) drops both copies. The real [generator](../../src/workflow/generate.ts) then requests one meaning and one translation from an offline provider replaying that candidate's original fields. A preselected plan replaces mining. Images, audio synthesis and database persistence are outside the replay. All three exact citations and offsets survived each run. The legacy arm retained its two flagged senses after repair, and the selector arm retained zero. A structurally valid wrong sense alone did not trigger repair.

## Mining is a separate experiment

The [v3 draft](../../evals/experiments/vocabulary-v3-contract.ts) requires an occurrence index. The current v2 prompt does not require one, although its schema allows one. We tested the production resolver on both occurrences of *record*, *wind*, *lead* and *bat* in the two Pilot B passages. All eight unqualified candidates were ambiguous, all eight fixture-supplied indices resolved to the exact expected spans, and all eight invalid indices were rejected. These are deterministic contract results. No model generated the fixture indices. The installed service has no registered v3 mining task. The isolated services lacked authenticated profiles, so live v2 versus v3 mining remains unmeasured. No holdout was used for these experiments.

## Follow-up

The [blind review investigation](review-findings.md) traced alternate senses in the legacy inputs. No ratings from this subset adjudicate the targeted arm.

## Reproduction

From the repository root, Node 24 and installed dependencies. The first two commands are offline tests and a non-inference plan. The last two require private capture files and never send data. Repeat with `h03-legacy-v1.json` for the control.

```sh
node --test tests/occurrence-identity.test.ts tests/occurrence-ablation.test.ts tests/live-score.test.ts
npm run eval:live -- evals/experiments/h03-occurrence-v1.json
npm run eval:score -- evals/experiments/h03-occurrence-v1.json
node evals/runners/occurrence-ablation-cli.ts evals/experiments/h03-occurrence-v1.json
```

For live collection follow the [ledger protocol](live-evaluation.md) with authorization and the existing shared budget. These two one-request studies have spent their limits. Never reset the ledgers to repeat a study.

## 2026 evidence update

This report preserves its original checkpoint. See the [versioned inventory](../benchmark/README.md), [per-call study metadata](../benchmark/2026/captures.json) and [later repair experiment and cumulative budget](../benchmark/2026/README.md#translation-repair). Missing model IDs and effort fields remain unknown.
