# Where the first minute went

20 December 2026 · Production baseline `f6e2dfc` · Change `4b9d6d1`

## Critical path

In the [deployed trace](functional-validation.md#attempts-including-failures), the first eleven Codex calls took 60,456 ms in sequence. Mining took 4,517 ms, the invalid combined response 12,856 ms, five meanings attempts 30,912 ms and four translations 12,171 ms. That leaves 349 ms of the 60,805 ms to first card outside the recorded service durations. This is a reconstruction from timestamps, with transport and scheduling uncertainty. It does not isolate CPU time or SQL latency. The first group awaited all its linguistic repairs before publication. The first audio arrived at 72,248 ms, the first image at 115,061 ms and the job ended at 122,536 ms. Media and subsequent batch preparation overlap.

The [generator](../../src/workflow/generate.ts) already uses a smaller first group, prepared reader entries, ordered persistence and separate image and audio queues. Parallel calls against a single busy pilot would increase contention. We instead reduce requests on the failed combined path. Meanings and translations each accept groups of at most four even when a later combined batch has eight candidates. Check IDs against the pending group, reject collisions and preserve valid pairs. Try a singleton only for unresolved members of a multi-item group. The singleton meanings request retains the legacy local ID 1. Errors such as quota or session failure still propagate. A completely failed group can cost one more logical request per four items than the old path.

## Matched offline comparison

The [benchmark](../../scripts/benchmark-generation.ts) invokes production `generateDeck` on a fixed plan with four synthetic words, a scripted 25 ms delay on every response, no network, no audio and an empty search list. The first combined response is either valid or empty. Seven measured runs per condition after a warmup, Windows x64, Node 24.11.1. Copy the same script into a clean `3727fd5` checkout for the control and run `node scripts/benchmark-generation.ts` at each revision. Times are medians.

| Scenario | Calls before → after | First card, ms | End, ms |
| --- | ---: | ---: | ---: |
| Four valid pairs | 1 → 1 | 30 → 30 | 31 → 31 |
| Four missing pairs | 9 → 3 | 277 → 91 | 278 → 92 |

This measures serial request overhead with synthetic responses. Real providers may take longer for larger responses or change the content. No new deployed speed or quality claim follows. [Regression tests](../../tests/generation-performance.test.ts) assert pairing, bounded fallback and group size without wall-clock thresholds.

## Interpreting metrics

- Extraction includes normalization. `segmentationMs` measures the normalization and sentence-selection subset. Plans bypass live mining.
- `cardPreparationMs` covers a batch from input preparation through linguistic work and phonetics to card assembly. `repairMs` overlaps `llmEnrichMs` and `translationMs`. `repairCalls` counts logical repair operations. For actual provider attempts use [execution records](../AGENT_USAGE.md), which include lower-level retries.
- `validationMs` measures the final evidence check. First-card time marks readiness in memory. `publicationMs` includes snapshot and queue wait through the batch save callback. Its value appears in subsequent reports. It excludes the final job commit. Time from enqueue to worker claim is outside generation. Use the job timestamps and [lease test](../../scripts/test-postgres.ts) for that boundary.
- Audio stage counters include queue, cache, model load, synthesis and writes. Image queries report rejects, timeouts and retrieval failures. Do not sum overlapping timers or infer a per-stage breakdown for older jobs without these counters.

## 2026 evidence update

This report preserves its original checkpoint. See the [versioned inventory](../benchmark/README.md), [per-call study metadata](../benchmark/2026/captures.json) and [later repair experiment and cumulative budget](../benchmark/2026/README.md#translation-repair). Missing model IDs and effort fields remain unknown.
