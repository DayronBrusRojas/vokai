# Vokai Language Benchmark — 2026 Edition

Generated with `npm run benchmark:report` from release 2026.1. [Engineering report](../README.md) · [Per-call metadata](captures.json) · [Token counters](counters.json) · [Application](application.json) · [Catalogue](catalog.json)

## Authenticated comparison

20 December 2026 UTC · Explicit selection · Four low-effort calls per row, 16 target slots across 12 distinct development cases. Each request contains four targets. The two calls on repeated words are replicates. Sonnet is the reported resolution of the sonnet alias. GPT is the CLI argument only. The two Gemini IDs were confirmed by ACP. Exact cards count published cards with matching evidence in offline replay. Cue hits screen Spanish glosses. Human usefulness is unknown.

| Requested configuration | Harness | Calls | Cue hits | Exact cards | Median ms | Tokens / exact card |
| --- | --- | --- | --- | --- | --- | --- |
| gemini-4-hydrogen | antigravity-acp 1.6.0 | 4 | 16/16 | 16/16 | 7566 | — |
| gemini-helium | antigravity-acp 1.6.0 | 4 | 16/16 | 16/16 | 7728.5 | — |
| claude-sonnet-5-5 | claude-code 2.1.318 | 4 | 16/16 | 16/16 | 10724.5 | 1151 |
| gpt-6.3-astra | codex-cli 0.177.3 | 4 | 14/16 | 16/16 | 19591 | 2403 |

| Configuration | Flag | Reported level | Paired median ms | Failed calls | Alternate cues / scored | Exact IPA key / scored | Descriptions | Queries |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gemini-4-hydrogen | low | low | 9256 | 0/4 | 0/6 | 6/6 | 16/16 | 14/16 |
| gemini-helium | low | low | 7903 | 0/4 | 0/6 | 5/6 | 16/16 | 13/16 |
| claude-sonnet-5-5 | low | — | 13900.5 | 0/4 | 0/6 | 4/6 | 16/16 | 9/16 |
| gemini-4-hydrogen | medium | medium | 12546.5 | 0/2 | 0/6 | 6/6 | 8/8 | 2/8 |
| gemini-helium | medium | medium | 12885.5 | 0/2 | 0/6 | 4/6 | 8/8 | 2/8 |
| claude-sonnet-5-5 | medium | — | 14574 | 1/2 | 0/3 | 2/3 | 4/8 | 3/8 |
| gpt-6.3-astra | medium | — | 16890.5 | 0/2 | 0/6 | 4/6 | 8/8 | 2/8 |
| gpt-6.3-astra | low | — | 19851.5 | 0/4 | 0/6 | 4/6 | 16/16 | 4/16 |

Post-hoc repeated-word screen across the 45 scored heteronym slots (from `matched-2026-v1.json`): **45/45 compatible IPA variants**, **45/45 target-aligned visual descriptions**, and **0/45 alternate-sense visual conflicts**.

![Latency by model](charts/latency-by-model.svg)

![Semantic cues and IPA by configuration](charts/semantic-cues-by-config.svg)

![Quality screening vs speed](charts/quality-vs-speed.svg)

![Reported tokens per exact replayed card](charts/tokens-per-exact-card.svg)

Paired medians compare only the two calls per effort on the same four targets. Other columns include all attempts at that effort. The medium Sonnet batch in slot 25 returned null verb forms for a noun. Its four slots count as missing. Across the other 45 repeated targets, no gloss matched an alternate-sense cue. The three words recur across configurations. This cannot establish an error rate on unseen text. Exact IPA agreement penalizes an alternative stressed verb vowel in *record*. [Interpretation and protocol](../authenticated.md) · [Card and repair rows](matched-2026-v1.json).

### Reader and literary translation

| Requested | Valid calls | Coverage | Literal cues | Reader median ms | Sheath explicit | Pair median ms |
| --- | --- | --- | --- | --- | --- | --- |
| gpt-6.3-astra | 2/2 | 16/16 | 11/16 | 7016 | 2/2 | 5304 |
| gemini-helium | 2/2 | 16/16 | 12/16 | 3743 | 2/2 | 2631 |
| gemini-4-hydrogen | 2/2 | 16/16 | 13/16 | 3843 | 2/2 | 2998.5 |
| sonnet | 1/2 | 8/16 | 7/16 | 3675.5 | 0/2 | 1966.5 |

[Reader](reader-2026-v1.json) used two batches of eight language-2026.1 cases per configuration. Medians include failed calls. Literal matches are sensitive to synonyms. The last two columns describe separate two-item translations repeated twice. A missing noun can be implicit in a verb. Naturalness is ungraded.

[Long-context probe](literary-2026-v1.json) used 100 preceding sentences and three new paragraphs. The dialogue, thought and detail checks are string tests. A dash means no valid response.

| Requested | Reported | Paragraphs | Dialogue | Thought | Brass + third + blue | ms |
| --- | --- | --- | --- | --- | --- | --- |
| gemini-helium | gemini-helium | 3/3 | true | true | true | 3924 |
| gpt-6.3-astra | — | 3/3 | true | true | true | 5985 |
| gemini-4-hydrogen | gemini-4-hydrogen | 3/3 | true | true | true | 2953 |
| sonnet | claude-sonnet-5-5 | 3/3 | true | true | true | 5885 |
| opus | — | 0/3 | — | — | — | 3088 |

Separate [alias probes](aliases-2026-v1.json) used the short translation task. haiku → claude-haiku-5-5, opus → claude-opus-5-5, fable → unavailable. No effective Claude effort is reported.

### Deployment measurement

[PR 4 release](release-pr4.json) · 50a070c · Codex default, fast, one-off worker, seeded candidates and no media. 10/10 cards, 10 exact citations, 0 repeated lemmas. First checkpoint 37933 ms, elapsed 92703 ms, 8 calls including 6 repairs. The first run stopped after four calls. A new capped run recovered the ten-card case and exhausted the shared 16-call cap during the 25-card case. No completed live scaling curve. Earlier automatic timings use a different workload.

## Category standings (2026.1)

Observed best configurations per dimension on the available 2026.1 evidence. No single model is claimed to be universally superior, and no composite overall score is computed because metrics use incompatible units and incomplete denominators.

| Category | Observed leader on current sample | Evidence & limitations | Status |
| --- | --- | --- | --- |
| Translation Quality | No universal leader (screened: gemini-4-hydrogen 13/16 reader cues; 4/4 valid configs passed literary cues) | 16 correct, 3 incorrect, 1 uncertain in partial blind review; 16-case reader literal screen is synonym-sensitive. | Open — paired human review required |
| Contextual Accuracy | All 4 matched configs: 0/45 alternate cues (3/3 on H03 selector treatment) | Post-hoc screen: 45/45 aligned visuals, 0/45 conflicts, 45/45 compatible IPA. Earlier legacy review found 4 alternate senses from missing offsets. | Open — heuristic screening, small repeated sample |
| Flashcard Generation | gemini-4-hydrogen, gemini-helium, claude-sonnet-5-5 (16/16 cue hits, 16/16 exact cards at low effort) | Deterministic replay verifies citations, offsets and required fields; gpt-6.3-astra hit 14/16 cues and 16/16 exact cards. Medium Sonnet failed 1/2 calls on schema. | Open — no paired human acceptance labels |
| Deck Generation | Pipeline verified up to 100 cards offline (48 runs); live PR #4 Codex seeded 10-card deck completed in 92.7 s (6 repairs) | 48 controlled scripted runs across 10/25/50/100; live 25-card seeded run hit the 16-call sub-study cap before finishing. | Open — incomplete live scaling curve |
| Visual Grounding | Deterministic hybrid router: 7/7 offline fixture checks passed | Live matched runs check description/query presence only; retrieval does not certify blind image relevance. | Open — no blind visual relevance panel |
| Latency | gemini-4-hydrogen (7,566 ms low-effort cards; 2,953 ms literary probe) · gemini-helium (3,743 ms reader batches) | Four low-effort card calls and two reader calls per configuration on a single host; small sample, no tail p95. | Provisional — replicate on larger sample |
| Token Efficiency | claude-sonnet-5-5 (1,151 tokens/exact card) vs gpt-6.3-astra (2,403 tokens/exact card, 78.6% cached input) | Antigravity ACP does not report per-request token totals (unavailable, not zero). Denominator is structural exact cards, not human-accepted cards. | Partial — provider telemetry incomplete |
| Reliability | gemini-4-hydrogen, gemini-helium, gpt-6.3-astra (0 failed matched calls across low+medium; 2/2 valid reader calls) | claude-sonnet-5-5 had 1 schema failure (medium slot 25) and 1 adapter failure (reader batch 2); opus failed literary probe (invalid); fable unavailable. | Observed on dev sample — track across larger runs |

[Blind review](review.json) covered 20/54 proposals (13 with notes). The 20 positive sense marks included valid alternate senses. [Separate inspection](../../engineering/review-findings.md) traced four alternate senses to missing occurrence positions in legacy inputs.

## Historical defaults & reasoning effort

**2026-12-20 UTC · Exploratory** · Two four-item calls per configuration on the same eight development cases. Sorted by median request latency. Sense cues are lexical screening flags. Coverage counts published candidates. Errors count failed calls. A dash means unavailable. No exact model ID was requested or confirmed in these runs.

| Harness | Reported model label | Mode | Sense cues | Covered | Errors | Median ms | Tokens |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Antigravity ACP — | Gemini Helium · low | fast | 6/8 | 8/8 | 0 | 6888 | — |
| Antigravity ACP — | Gemini Helium · medium | balanced | 8/8 | 8/8 | 0 | 9627 | — |
| Codex exec JSONL 0.177.3 | — | balanced | 6/8 | 8/8 | 0 | 13771 | 18612 |
| Codex exec JSONL 0.177.3 | — | fast | 5/8 | 8/8 | 0 | 14662.5 | 18631 |
| Antigravity ACP 1.6.0 | Gemini Helium · high | advanced | 6/8 | 8/8 | 0 | 21129 | — |
| Codex exec JSONL 0.177.3 | — | advanced | 6/8 | 8/8 | 0 | 21492.5 | 19487 |

![Effect of reasoning effort across matched and historical studies](charts/reasoning-effort-effect.svg)

| Provider / mode | CLI effort field | Input | Output | Identity | Bad translation cues | IPA | Gloss / example / translation present | Visual description | Query |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Antigravity fast | — | — | — | 8/8 | 2/8 | 0/3 | 8 / 8 / 8 | 8/8 | 5/8 |
| Antigravity balanced | — | — | — | 8/8 | 0/8 | 2/3 | 8 / 8 / 8 | 8/8 | 1/8 |
| Codex balanced | medium | 17320 | 1292 | 8/8 | 1/8 | 2/3 | 8 / 8 / 8 | 7/8 | 2/8 |
| Codex fast | low | 17320 | 1311 | 8/8 | 1/8 | 1/3 | 8 / 8 / 8 | 7/8 | 1/8 |
| Antigravity advanced | — | — | — | 8/8 | 2/8 | 0/3 | 8 / 8 / 8 | 8/8 | 1/8 |
| Codex advanced | high | 17320 | 2167 | 8/8 | 1/8 | 1/3 | 8 / 8 / 8 | 8/8 | 0/8 |

ACP returned a display label including the selected level. The Codex effort field repeats the CLI setting. Neither proves the internal effort used. All six rows use combined v2. The IPA denominator includes only annotated targets. Visual fields and study fields count nonblank strings, including cases where no search was needed.

## Targeting, repeated occurrences & vocabulary mining

Antigravity ACP 1.6.0, Gemini Helium · low, fast. The H03 selector study changed the input shape on three repeated forms (1/3 → 3/3 heuristic sense cues; 0/3 → 2/3 model IPA). The mining study kept the v2 instructions and varied only the schema. All calls returned valid results with no retries. Token counts unavailable.

![Repeated-occurrence ablation](charts/repeated-occurrence-ablation.svg)

| Mining schema | Calls | Targets located | Accepted / returned | Median ms |
| --- | --- | --- | --- | --- |
| v2 | 2 | 8/8 | 12/12 | 4757 |
| indexed-schema | 2 | 8/8 | 11/11 | 3871 |

## Translation repair & optimizations

Two matched rounds of translation repair took a median **4795 ms** for two serial calls and **2463.5 ms** for one batch of two (−48.6%). This measures service time for a subtask. Antigravity ACP 1.6.0, Gemini Helium · low, fast, translations v2. Six calls, no retries or failures. Both arms preserved all four identities and explicitly retained the sheath twice. [Design and limits](../repair.md)

| Round | Two serial calls (ms) | One batch (ms) |
| --- | --- | --- |
| 1 | 4689 | 2412 |
| 2 | 4901 | 2515 |

![Grouped vs individual translation repair](charts/grouped-vs-individual-translation.svg)

![Before vs after engineering optimizations](charts/optimizations-before-after.svg)

## Deck scaling & repair burden (controlled offline)

[Scripted provider](../decks.md), 3 runs per cell. Medians in milliseconds. **Simulated / controlled offline replay — do not compare directly with live network inference.** Complete means essential fields are present. Semantic duplication, human-accepted cards, tokens per useful card and media completion are unknown.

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

![Controlled offline deck scaling](charts/deck-scaling-controlled.svg)

![Repair burden across controlled runs and live PR #4 probe](charts/repair-burden.svg)

## Media, deployed workflow & maintainability

[Offline media](../media.md) passed 7/7 visual checks and 6/6 pronunciation fixtures. Local af_heart synthesized 2 samples in 4672 ms. No listening grades. The separate [deployed run](../../engineering/functional-validation.md) first published at 60,805 ms, reached first audio at 72,248 ms, first image at 115,061 ms and stopped at 122,536 ms with five images still pending.

Across the automatic deck, reader and follow-up operations at f6e2dfc, 17 Codex exec JSONL attempts included 2 invalid responses and 1 retry. Fast mode, CLI 0.177.3 and low when recorded. No confirmed model. 15 attempts reported 134992 tokens in all (132468 input including 99840 cached, 2524 output). Two missing totals prevent an exact cost per deck. The worker observations are separate from the benchmark captures.

![Maintainability evolution after D69 refactoring](charts/maintainability-evolution.svg)

## Experimental budget

41 earlier attempts + 32 matched calls + 20 deployment probes + 8 reader calls + 5 literary probes + 3 alias probes = 109 observed. Six previous reservations remain counted. **115/148 accounted for, 33 unused.** Includes invalid results and repairs. No new billing enabled. The historical plan is a dry estimate only. [Controls, stop rules and pending work](../README.md)
