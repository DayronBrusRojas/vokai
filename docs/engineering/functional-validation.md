# Functional validation and request accounting

20 December 2026 UTC · Deployed build `f6e2dfc` · Personal ARM64 deployment · Authenticated Chromium via Deska. No rollout of the changes in this branch. All learner writes were scoped to identifiable [PRUEBA VOKAI] fixtures. No real book, account ID, screenshot, generated file or raw log is included here.

## Reproducible path

Use a disposable owner when repeating this exercise. In a live installation the web app can prefetch, repair and retry beyond the number of visible actions. A pilot ledger alone does not cap worker calls.

1. Concatenate the eight dev sentences in [manifest order](../../evals/experiments/provider-compare-v1.json). Paste into the automatic deck flow, request eight cards, and inherit the English voice. Monitor first publication and completion separately. Study one card and rate it **Bien**. Check the review row and reload Home.
2. Paste only the three repeated-form sentences as a new reading. Open the chapter, query the second *wind*, save the word and create a new deck. Pause after the first card is published and resume before multimedia completes. Check card count, citation, audio and the source position.
3. In the test audiobook select Alex for this reading, reload, check the exception and return to **Usar Ajustes**. Inspect the primary connection and task routes in Settings. Do not change other readings or the owner's global configuration.

| Scope | Observed on the deployment | Boundary |
| --- | --- | --- |
| Automatic deck | 8 requested, 7 selected, 7 published, no selected candidate failed. First card 60,805 ms, first audio 72,248 ms, first image 115,061 ms, total 122,536 ms | 21 audio slots, two cache hits. 2 images retrieved, 5 pending. The eighth slot was never selected. No image generation claim. |
| Review | One good rating persisted at 05:38:07 UTC. Home showed one review and six remaining cards before the reader deck | No long-term retention measurement |
| Reading | Pasted text imported, chapter reopened, translation prefetched. The lookup returned *dar cuerda*, verb, /ˈwaɪnd/. Original paragraph [49,53), quote [18,22) | File formats and external URL imports were not re-tested live |
| Reader deck | 1 requested, 1 published, still 1 after manual pause/resume. Card accessible during pause. Three clips present after resume, one image pending. Example uses winding a clock before bed | Stored first-card metric 5,436 ms and total metric 5,479 ms. These are worker metrics, excluding the manual pause interval. No subjective listening test |
| Preferences | Heart for English, inherited Dora for Spanish, Alex exception survived reload. Restored inheritance. Codex primary for generation and reader, fast mode, default account model | No global setting changes or live connection reordering. [Two-frame sync and stale writes](shared-preferences.md) and [simulated routing changes](agent-connections.md) were separate isolated tests |
| Recovery | Manual pause preserved the visible card and the stored plan | Crashed worker, competing leases, stale checkpoint fencing and preservation of edits exercised on isolated PostgreSQL 17. No production process was killed |

## Attempts, including failures

Codex was the primary route, requested mode fast, requested model null, effective model null. Successful rows recorded Codex CLI 0.177.3 and low effort. The adapter echoes its requested parameter. Independent confirmation by the model is unavailable. Times below are UTC on the date above. Token counts are reported totals. Null means no measurement. All prompt versions are v2.

| Start | Task | Result | ms | Tokens |
| --- | --- | --- | ---: | ---: |
| 05:34:30.700 | vocabulary | ok | 4517 | 8807 |
| 05:34:35.237 | combined | invalid | 12856 | null |
| 05:34:48.099 | meanings | ok | 5915 | 9883 |
| 05:34:54.020 | meanings | invalid | 6160 | null |
| 05:35:00.433 | meanings | retry ok | 6384 | 9912 |
| 05:35:06.823 | meanings | ok | 5893 | 9903 |
| 05:35:12.720 | meanings | ok | 6560 | 9927 |
| 05:35:19.288 | translations | ok | 2945 | 8380 |
| 05:35:22.237 | translations | ok | 3005 | 8374 |
| 05:35:25.245 | translations | ok | 3287 | 8374 |
| 05:35:28.536 | translations | ok | 2934 | 8371 |
| 05:35:31.506 | combined | ok | 11422 | 9046 |
| 05:35:42.935 | meanings | ok | 10300 | 9909 |
| 05:35:54.857 | translations | ok | 5881 | 8381 |
| 05:39:05.566 | readerSentences | prefetch ok | 6936 | 8557 |
| 05:39:26.459 | readerLookup | ok | 3516 | 8409 |
| 05:43:45.478 | combined | reader deck ok | 5415 | 8759 |

Template / assembled SHA-256 prefixes from successful rows are `76a43a6ab2/a17ff85583` (vocabulary), `4b34e833e6/648fcd4f7d` (combined), `81791fda1f/ab5cf5335b` (meanings), `7bb3de845a/b7bd83d8a7` (translations), `6814516492/b79cca0a09` (readerSentences) and `46b531d2a6/04b180a0bb` (readerLookup). Both invalid rows lack assembled hash, harness version, reported effort and token counts. Separate meanings and translations include recovery work. Only one row explicitly marks a retry. There is no per-candidate repair counter. An automatic deck mines freely and cannot be scored as the fixed eight-target benchmark.

## Ledger reconciliation

| Work | Observed attempts | Counted toward ceiling |
| --- | ---: | ---: |
| [Three preferences](effort-comparison.md) | 12 | 12 |
| Automatic deck | 14 | 15 |
| Prefetch, lookup and reader deck | 3 | 8 |
| [H03 comparison](occurrence-ablation.md) | 2 | 2 |
| Total | 31 | 37 of 52 |

The first application run was initially reserved as eight slots, then seven more were accounted for by the previous operator. Rechecking by job found 14 rows, consistent with the global row-count delta. A further eight slots were reserved for the reader. Only three were observed. Leave all six excess reservations counted. At this checkpoint the shared ledger had 15 slots left. [The subsequent mining comparison](mining-comparison.md#cumulative-request-register) used four. Reservations recorded as settled are accounting entries, not evidence of successful responses. The web app does not enforce the evaluation ledger. Avoid further unbounded app jobs near a hard ceiling.

## Provider and release boundaries

- Antigravity and Codex both completed real Vokai `/learn` runs. The full browser path here used Codex. ACP offered Gemini Helium and Gemini Hydrogen and four thought levels. The current fast route reported Gemini Helium · low. A model catalog is not proof of the effective Codex model. The UI incorrectly called Flash an effort. `428968a` labels the requested effort and records the actual ACP level when supplied. This change is tested locally.
- The isolated Claude image inspected as ARM64 and reported CLI 2.1.318. An authenticated service probe returned 200 and idle for activity, then 401 session for the CLI check. Zero Claude inference calls. See [operator steps](claude-code-adapter.md). No billing was enabled.
- Local release checks passed on Node 24.11.1. Run `npm test` (188 tests), `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npm run test:postgres` (PostgreSQL 17, 28 migrations), and `npm run demo`. The Lantern demo uses a fixture provider. `npm run eval:validate`, `npm run eval:offline` and `npm run eval:report` checked the frozen synthetic baseline (40 cases, four unpublished). This separate offline validation includes both splits. Live inputs and occurrence comparisons used dev only. No holdout prompt tuning.
- Quality remains under review. The private 54-item form hides model, mode and run order, highlights the selected occurrence and exports ratings separately. The subsequent [partial review](review-findings.md) collected ratings for 20 proposals. The underlying dataset labels are unchanged. The public results describe inference configurations only. They do not attribute development work to any model.

## 2026 evidence update

This report preserves its original checkpoint. See the [versioned inventory](../benchmark/README.md), [per-call worker metadata](../benchmark/2026/application.json) and [later repair experiment and cumulative budget](../benchmark/2026/README.md#translation-repair). Missing model IDs and effort fields remain unknown.
