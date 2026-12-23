# Controlled generation at four deck sizes

[Recorded medians and ratios](2026/README.md#deck-scaling) · [All 48 runs](2026/decks.json) · [Production workflow](../../src/workflow/generate.ts)

The 2026.1 stress test injects a scripted provider into generateDeck and preselects unique invented forms in a reproducible original passage of up to 100 sentences. This isolates enrichment, repair, phonetics and publication from vocabulary mining. Audio and image search are disabled. Calls sleep for 1 ms. Three consecutive repetitions per cell share one process, so startup and cache warmth can affect timing. Use the exact timings only to inspect this run.

| Scenario | Controlled behavior |
| --- | --- |
| valid | Complete structured response for every item |
| missing | Omit the first candidate of each combined batch. Allow meaning and translation repair |
| failed | Raise an invalid-output error for the first combined batch only |
| exhausted | Apply the missing condition and return empty translation repairs |

An initial fixture used the wrong translation task name. The published run uses the production `translations` contract. A regression test now requires full recovery in both recoverable scenarios. The terminal fault leaves 8, 21, 43 and 87 cards. Roughly one in eight is missing by construction, so these numbers cannot establish an intrinsic size effect. The number of calls grows from 13 to 39 at size 100 for a recoverable omission. A first-batch failure costs two repairs at that size. The workflow's repair counter counts repair operations, which can each involve multiple attempts. Total calls include all attempts.

Exact evidence requires the source slice, target offset, original spelling and any shortened quote to match. Duplicate forms use lowercased lemmas. The historical field `usefulCards` counts only presence of gloss, translation, example, translated example and evidence. Human quality and semantic duplication remain null. The timing checkpoint can precede a human acceptance decision. Do not pool these values with chapter timings.

Reproduce with `npm run benchmark:decks`. Optional flags after `--` include `--sizes 10,25,50,100 --modes valid,missing,failed,exhausted --repetitions 3 --delay-ms 1`. Output goes to stdout. Keep subsequent measurements in a new release directory.

For a live replication, use nested subsets of natural authorized material, a frozen candidate plan and fixed level. First compare identical selections. Separately measure the unseeded path and report selection shortfall. Blind reviewers inspect pedagogical usefulness, duplicate meanings, glosses, examples, translations, citation location and IPA. Track first accepted publication, final linguistic and final media status independently. Report both pending and exhausted media. No scaling claim is possible from one live job per size or unrelated passages.
