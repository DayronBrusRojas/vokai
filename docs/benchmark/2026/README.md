# Vokai Language Benchmark — 2026 Edition

Generated with `npm run benchmark:report` from release 2026.1. [Engineering report](../README.md) · [Per-call metadata](captures.json) · [Application](application.json) · [Catalogue](catalog.json)

**2026-12-20 UTC · Exploratory** · Two four-item calls per configuration on the same eight development cases. Sorted by median request latency. Sense cues are lexical screening flags. Coverage counts published candidates. Errors count failed calls. A dash means unavailable. No exact model ID was requested or confirmed in these runs.

| Harness | Reported model label | Mode | Sense cues | Covered | Errors | Median ms | Tokens |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Antigravity ACP — | Gemini Helium · low | fast | 6/8 | 8/8 | 0 | 6888 | — |
| Antigravity ACP — | Gemini Helium · medium | balanced | 8/8 | 8/8 | 0 | 9627 | — |
| Codex exec JSONL 0.177.3 | — | balanced | 6/8 | 8/8 | 0 | 13771 | 18612 |
| Codex exec JSONL 0.177.3 | — | fast | 5/8 | 8/8 | 0 | 14662.5 | 18631 |
| Antigravity ACP 1.6.0 | Gemini Helium · high | advanced | 6/8 | 8/8 | 0 | 21129 | — |
| Codex exec JSONL 0.177.3 | — | advanced | 6/8 | 8/8 | 0 | 21492.5 | 19487 |

### Median time per four-card request

```text
Antigravity fast       ███████ 6888 ms
Antigravity balanced   ██████████ 9627 ms
Codex balanced         ██████████████ 13771 ms
Codex fast             ███████████████ 14662.5 ms
Antigravity advanced   █████████████████████ 21129 ms
Codex advanced         █████████████████████ 21492.5 ms
```

One block represents about one second. The balanced ACP configuration matched the most reference cues on this sample. More effort did not consistently improve agreement. There is no independent replication here. Harness builds differ or are unavailable, and no configuration has a confirmed model revision. No tail percentile is reported for these tiny strata.

| Provider / mode | CLI effort field | Input | Output | Identity | Bad translation cues | IPA | Gloss / example / translation present | Visual description | Query |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Antigravity fast | — | — | — | 8/8 | 2/8 | 0/3 | 8 / 8 / 8 | 8/8 | 5/8 |
| Antigravity balanced | — | — | — | 8/8 | 0/8 | 2/3 | 8 / 8 / 8 | 8/8 | 1/8 |
| Codex balanced | medium | 17320 | 1292 | 8/8 | 1/8 | 2/3 | 8 / 8 / 8 | 7/8 | 2/8 |
| Codex fast | low | 17320 | 1311 | 8/8 | 1/8 | 1/3 | 8 / 8 / 8 | 7/8 | 1/8 |
| Antigravity advanced | — | — | — | 8/8 | 2/8 | 0/3 | 8 / 8 / 8 | 8/8 | 1/8 |
| Codex advanced | high | 17320 | 2167 | 8/8 | 1/8 | 1/3 | 8 / 8 / 8 | 8/8 | 0/8 |

ACP returned a display label including the selected level. The Codex effort field repeats the CLI setting. Neither proves the internal effort used. All six rows use combined v2. The IPA denominator includes only annotated targets. Visual fields and study fields count nonblank strings, including cases where no search was needed. More strings do not imply better pedagogy. Cached and reasoning counts are unavailable for this comparison.

## Category standings

| Category | Evidence | Decision |
| --- | --- | --- |
| Best Translation | 16 correct, 3 incorrect and 1 uncertain sentence rating across a partial blind sample. Two matched repair rounds below. | Open. Naturalness and fidelity require paired review. |
| Best Contextual Understanding | Alternate senses in 4 inspected proposals. The selector changed cue matches from 1/3 to 3/3. | Open. Three dev cases and fixed order. |
| Best Vocabulary Selection | Both mining arms below located the annotated spans. | Open. Additional words have no utility labels. |
| Best Deck Generation | 48 scripted runs, one live automatic flow published 7/8. | Open. No human-accepted scaling curve. |
| Best Visual Grounding | 7/7 fixture checks, two images retrieved in the seven-card flow. | Open. Retrieval does not certify relevance. |
| Best Efficiency | Incomplete token coverage and no independent denominator of useful cards. | Open. |
| Best Latency | Two requests per configuration in the table above. | Open. Replicate under matched conditions. |

[Blind review](review.json) covered 20/54 proposals. The 20 positive sense marks included valid alternate senses. [Separate inspection](../../engineering/review-findings.md) found a missing position in legacy requests. Contextual accuracy remains unknown.

No overall score. The measures have different units, missing denominators and no approved weighting.

## Targeting and vocabulary

Antigravity ACP 1.6.0, Gemini Helium · low, fast. The selector study changed the input shape on three repeated forms. The mining study kept the v2 instructions and varied only the schema. All calls returned valid results with no retries. Token counts unavailable.

| Mining schema | Calls | Targets located | Accepted / returned | Median ms |
| --- | --- | --- | --- | --- |
| v2 | 2 | 8/8 | 12/12 | 4757 |
| indexed-schema | 2 | 8/8 | 11/11 | 3871 |

## Translation repair

Two matched rounds of translation repair took a median **4795 ms** for two serial calls and **2463.5 ms** for one batch of two (−48.6%). This measures service time for a subtask. Antigravity ACP 1.6.0, Gemini Helium · low, fast, translations v2. Six calls, no retries or failures. Both arms preserved all four identities and explicitly retained the sheath twice. [Design and limits](../repair.md)

| Round | Two serial calls (ms) | One batch (ms) |
| --- | --- | --- |
| 1 | 4689 | 2412 |
| 2 | 4901 | 2515 |

## Deck scaling

[Scripted provider](../decks.md), 3 runs per cell. Medians in milliseconds. Complete means essential fields are present. First measures a publication checkpoint. Language measures completion before media. The final two columns use structurally complete cards as a proxy. Semantic duplication, accepted cards, tokens per useful card and media completion are unknown.

| Size | Scenario | Published | Exact evidence | Duplicate lemmas | Lost | Calls | Repairs | Repairs / item | First | Language | Complete / call | ms / complete |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | valid | 10 | 10 | 0 | 0 | 2 | 0 | 0.00 | 31 | 63 | 5.00 | 6.6 |
| 10 | missing | 10 | 10 | 0 | 0 | 6 | 4 | 0.40 | 42 | 93 | 1.67 | 9.5 |
| 10 | failed | 10 | 10 | 0 | 0 | 4 | 2 | 0.20 | 42 | 63 | 2.50 | 6.4 |
| 10 | exhausted | 8 | 8 | 0 | 2 | 8 | 4 | 0.40 | 310 | 630 | 1.00 | 78.9 |
| 25 | valid | 25 | 25 | 0 | 0 | 4 | 0 | 0.00 | 18 | 67 | 6.25 | 2.8 |
| 25 | missing | 25 | 25 | 0 | 0 | 12 | 8 | 0.32 | 43 | 158 | 2.08 | 6.4 |
| 25 | failed | 25 | 25 | 0 | 0 | 6 | 2 | 0.08 | 43 | 83 | 4.17 | 3.4 |
| 25 | exhausted | 21 | 21 | 0 | 4 | 16 | 8 | 0.32 | 311 | 1238 | 1.31 | 59.0 |
| 50 | valid | 50 | 50 | 0 | 0 | 7 | 0 | 0.00 | 22 | 123 | 7.14 | 2.6 |
| 50 | missing | 50 | 50 | 0 | 0 | 21 | 14 | 0.28 | 45 | 294 | 2.38 | 6.1 |
| 50 | failed | 50 | 50 | 0 | 0 | 9 | 2 | 0.04 | 43 | 158 | 5.56 | 3.3 |
| 50 | exhausted | 43 | 43 | 0 | 7 | 28 | 14 | 0.28 | 310 | 2127 | 1.54 | 49.6 |
| 100 | valid | 100 | 100 | 0 | 0 | 13 | 0 | 0.00 | 14 | 238 | 7.69 | 2.5 |
| 100 | missing | 100 | 100 | 0 | 0 | 39 | 26 | 0.26 | 40 | 534 | 2.56 | 5.5 |
| 100 | failed | 100 | 100 | 0 | 0 | 15 | 2 | 0.02 | 40 | 255 | 6.67 | 2.7 |
| 100 | exhausted | 87 | 87 | 0 | 13 | 52 | 26 | 0.26 | 313 | 4022 | 1.67 | 46.4 |

## Media and deployed workflow

[Offline media](../media.md) passed 6/6 pronunciation fixtures. Local af_heart synthesized 2 samples in 4672 ms. No listening grades. The separate [deployed run](../../engineering/functional-validation.md) first published at 60,805 ms, reached first audio at 72,248 ms, first image at 115,061 ms and stopped at 122,536 ms with five images still pending.

Across the automatic deck, reader and follow-up operations at f6e2dfc, 17 Codex exec JSONL attempts included 2 invalid responses and 1 retry. Fast mode, CLI 0.177.3 and low when recorded. No confirmed model. 15 attempts reported 134992 tokens in all (132468 input including 99840 cached, 2524 output). Two missing totals prevent an exact cost per deck. The worker observations are separate from the benchmark captures.

## Experimental budget

24 archived calls + 17 application attempts = 41 observed. Six unresolved reservations remain counted. 47/52 accounted, 5 available. No automatic spending. The [catalogue snapshot](catalog.json) exposed gpt-6-luna, gpt-5.6-luna, gemini-helium, gemini-4-hydrogen. Each proposed cell pairs one ID with low, medium or high, subject to a fresh capability and allowance check. Claude requires personal sign-in and remains outside these totals.

| Stage | Repeats | Base / repeat | Repairs | Retries | Max / cell | Max for 12 cells |
| --- | --- | --- | --- | --- | --- | --- |
| calibration | 2 | 2 | 1 | 1 | 8 | 96 |
| language + mining | 3 | 18 | 2 | 2 | 66 | 792 |
| seeded decks | 3 | 26 | 8 | 4 | 114 | 1368 |

**Approval requested only for calibration** as an additional 96 attempts, increasing the ceiling to 148 and preserving the existing five. No paid fallback. The other stages are separate alternatives for planning. Unused allowances expire with their stage. [Controls, stop rules and pending work](../README.md)
