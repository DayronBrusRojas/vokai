# What a correct rating means in this pilot

20 December 2026 UTC · `pilot-v1` development cases · `combined@v2` · [summary v2](../../evals/runners/human-review.ts) at `6578598` · [offline trace](../../evals/runners/review-trace-cli.ts) at `36b9cbf`

One reviewer completed 20 of 54 shuffled proposals covering eight distinct development cases. Thirteen reviews include notes. The remaining 34 proposals were absent from the partial export. The review stopped for time. Repeated cases, unequal representation across configurations and a single reviewer preclude a provider ranking. Dataset references, historical scores and the holdout remain unchanged.

## Recorded choices

| Field | Correcto | Incorrecto | Incierto | No rating in the 20 |
| --- | ---: | ---: | ---: | ---: |
| Sense | 20 | 0 | 0 | 0 |
| Original sentence translation | 16 | 3 | 1 | 0 |
| Example | 20 | 0 | 0 | 0 |
| Example translation | 20 | 0 | 0 | 0 |
| Pronunciation proposal | 9 | 0 | 0 | 11 |

The reviewer accepted valid alternate senses and examples when the highlighted word appeared to be a selection problem. The form had no separate field for that distinction. **Contextual accuracy is unknown.** Neither 20/20 nor subtracting four from twenty produces an adjudicated accuracy estimate. IPA refers to displayed dictionary variants. No listening test was performed.

## Separate inspection of the reported discrepancies

Three comments pointed to the wrong occurrence. Inspecting the other reviewed proposals revealed a fourth. The four checks below describe those four proposals only. They do not replace the reviewer's choices.

| Dimension | Question | Observation |
| --- | --- | --- |
| Lexical validity | Does the word admit the proposed meaning? | All four represent an existing sense. |
| Contextual fit | Does that sense match the selected span? | Three noun answers for the second *wind* and one verb answer for the second *lead* fit the first occurrence instead. |
| Internal coherence | Do part of speech, gloss, meaning, example and pronunciation agree with each other? | In all four, these fields agree on the alternate sense. The full sentence can still translate both occurrences correctly. |
| Presentation integrity | Did the review show the intended span and the corresponding response? | All four matched. A separate mechanical check matched all 54 bundled proposals and their rendered fields. This does not score their meanings. |

The five reviewed *wind* proposals target UTF-16 [18, 22) in “The wind made her wind the clock.” Two agree with the selected verb. Three return moving air, variant 2 /ˈwɪnd/ and examples about air, instead of winding a mechanism, variant 1 /ˈwaɪnd/. The one reviewed *lead* targets [36, 40) in “He will lead the team away from the lead pipes.” The response describes guiding a group, variant 2 /ˈliːd/, instead of the metal, variant 1 /ˈlɛd/. Offsets are zero-based and ends exclusive. Variant numbers index the options for each word, independently of occurrence order.

### Where the discrepancy first appears

1. The development references select the second occurrence. Both spans match the annotated text.
2. The archived runners at `354f55a` and `f6e2dfc` mapped each case to a numbered candidate. The legacy control at `0e985f8` retained that shape. Reconstructing the four requests gives level B2, candidate ID, lemma, form, sentence and phonetic options. **There is no target selector.** The [combined task](../../prompts/registry.mjs) uses inline instructions with an empty template list. It asks for contextual meanings and exact source evidence without identifying which occurrence. Neither standalone context nor translation templates were active. The candidate number identifies a batch item, not a word position.
3. The captured [adapter response](../../evals/runners/live-pilot.ts) already contains the alternate sense, example and variant number. The trace is the structured `/learn` result. The vendor's original token stream and exact wire input were not retained. Prompt hashes exclude input data. The model-specific cause is **indeterminate**.
4. Within each recorded attempt the selected case maps to exactly one numbered entry. Reordering entries does not change the join. The proposal uses the corresponding CMUdict variant and the dataset span. No evidence of a swapped candidate or shifted highlight was found.
5. In Chromium, the review page was replayed across 54 positions. The text before, inside and after the visible mark and all six displayed answer fields matched the bundle. The original index was restored and stored responses were unchanged. This checks the review page, not the separate deck UI or every historical browser state.

The demonstrated defect is loss of position in the historical enrichment input. The [current generator](occurrence-ablation.md) carries the offset and ordinal for verified repetitions. The separate matched experiment changed heuristic matches from 1/3 to 3/3 in two fixed-order calls. None of the twenty ratings covers that experiment's targeted arm. This audit made zero inference requests.

### Translation and example scope

Three original translations made the scabbard implicit in *desenvainar*. The source explicitly names it. The captured strings were already shorter, and the form displayed them intact. Two reviewed controls explicitly mention the sheath. The combined instructions ask for natural Spanish for the exact sentence field. They give no specific rule for implicit details. Whether this compression is an unacceptable loss or an idiomatic choice remains indeterminate beyond the recorded ratings. One comment referred to the example while the negative choice was on the original. Its intended field remains uncertain.

A comment about *broke down in tears* concerns an expanded example. The original target spans *broke down* only. Both were displayed as stored. Other concerns about phrasing in the clock translations do not establish a software defect. The uncertain translation remains uncertain.

## Reproduction and privacy

Run the [import](human-review.md) first. The private replay expects the original 54-card bundle and separate key under `.private/review/`, plus one run metadata file and `attempts.jsonl` per study under `evals/results/local/`. It parses the bundle as data. It checks ordered cases, subset hashes, planned provider and batch, prompt hashes, candidate uniqueness, field equality and IPA. The output contains private per-card traces and must stay outside Git. Browser checks are a separate step.

```sh
node evals/runners/review-trace-cli.ts .private/review/vokai-revision.json .private/review/new-trace.json
node --test tests/human-review.test.ts tests/occurrence-ablation.test.ts tests/live-score.test.ts tests/occurrence-identity.test.ts
```

The tests use fixtures and local datasets. No private export is required. The [effort study](effort-comparison.md) lists the three comparison capture fingerprints. The additional SHA-256 fingerprints for the two H03 attempt files are `0cdb70549aa9ace0ffad3064e63796ee0b2b514e56d464d7b2988bdd51336e3f` (legacy) and `de6da3990c6615cac277590d55d1a72cff233ceb6a32afb189c5142e395fa255` (targeted).