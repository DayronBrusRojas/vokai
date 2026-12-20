# Vokai Language Benchmark · Engineering report

[2026 Edition leaderboard](2026/README.md) · [Provider inventory](providers.md) · [Language](language.md) · [Deck scaling](decks.md) · [Media](media.md) · [Repair study](repair.md)

## What changed

The benchmark extends Vokai Evals. It uses the same prompt registry, source offsets, candidate IDs, workflow, adapter boundary, single-owner request ledger and offline scoring. No product schema or deployment change is needed to reproduce the public report. The product release remains in [PR 4](https://github.com/DayronBrusRojas/vokai/pull/4). The benchmark is [PR 5](https://github.com/DayronBrusRojas/vokai/pull/5).

Two actionable findings emerged. The historical enrichment request dropped the position needed to disambiguate repeated words. The release preserves that position. Separately, Codex and Antigravity accepted model overrides at the HTTP boundary but ignored them at dispatch. This branch applies the requested selection and records the ACP ID when exposed. A malformed explicit model now fails before inference. Historical studies used defaults, so these fixes leave their observations unchanged.

The strongest new timing evidence is a [two-round service comparison](repair.md). Serial time for the same two translation repairs fell 48.6% when grouped. This justifies a matched whole-job test. The controlled deck failures also show why card count alone is misleading. At size 100 a recoverable omission tripled scripted calls even with full publication.

## Evidence and provenance

[Public study rows](2026/captures.json) contain UTC timestamps, commit prefixes, protocols, recorded versions, requested and reported settings, task, prompt version, template and assembly digests, dataset digests, response counters, latency and derived checks. The release pins seven private attempt-file digests. The prompt assembly hash covers instructions and schema, excluding the actual input. It cannot establish which occurrence was sent. The private trace reconstructs the request from the archived runner and manifest. Raw vendor streams were never assumed to exist.

| 20 December 2026 UTC | Commit | Calls | Evidence |
| --- | --- | ---: | --- |
| Fast and balanced, combined v2 | 354f55a | 8 | [Initial study](../engineering/provider-comparison.md), two harnesses, eight shared cases |
| Advanced | f6e2dfc | 4 | [Effort study](../engineering/effort-comparison.md) reuses those first eight attempts |
| Interactive application | f6e2dfc | 17 | [Sanitized worker rows](2026/application.json) from the scoped Codex exec JSONL exercise. Two invalid responses and one retry included |
| H03 | 0e985f8 | 2 | [Legacy and position-aware requests](../engineering/occurrence-ablation.md) |
| Mining | 4835529 | 4 | [Counterbalanced schema comparison](../engineering/mining-comparison.md). Both arms kept v2 instructions |
| Translation repair | 2a9fa8e | 6 | [Registered plan and measured outcome](repair.md). Execution is closed |

Version numbers missing from a response stay null even when a container inventory describes an installed CLI. The early ACP image was documented as 1.6.0. A configured label, an account default and a confirmed per-call choice are different levels of evidence. The [20 December catalogues](2026/catalog.json) came from metadata calls with no inference. They cannot fill historical gaps. New optional counters are retained privately and do not mutate the application table.

### Earlier evidence outside this request ledger

[Performance history](../PERFORMANCE.md) is the authority for older product runs. Those reports contain summaries, with no equivalent complete per-attempt packet in this release. Keep their original settings, including the recorded Gemini 4 Hydrogen label when available. Do not infer IDs, dates, hashes or token totals from later profiles. No chapter text or generated assets are redistributed.

| Historical probe | Recorded result |
| --- | --- |
| Phases 4.1 and 4.2, Antigravity | A checkpoint resumed to 10 cards. A separate 10-card run completed in 317.3 s with 30 audio clips and four retrieved images |
| Phase 4.3, Hydrogen low | Five cards with reused analysis in 30.8 s |
| Phase 4.4, Hydrogen low | 96 of 100, all 96 citations exact. First at 9.083 s, linguistic completion 398.174 s, media queues ended 891.723 s. 15 generation attempts included two targeted repairs and an uncertain completion |
| Phase 5, Hydrogen low | 100 saved senses published, first at 7.304 s, linguistic completion 1,384.718 s, queues ended 3,213.733 s. 299 valid WAV headers |
| Phase 5.1, Hydrogen low | Ten sentences with and without alignments. 10.50 versus 7.79 s and 4 versus 0 exact hits on 20 taps |
| [Synthetic evaluation](../engineering/semantic-evaluation.md) | Evaluator controls, separate from live inference and review |

These workloads used different inputs, checkpoints and pipelines. An earlier ten-card job and a later hundred-card job cannot estimate a size effect. A valid media header cannot certify pronunciation.

## Reproduce

Use Node 24, npm ci and the repository root. Public checks do not need an agent, user passage, credentials or the review key.

```sh
npm run eval:validate
npm run eval:offline
npm run benchmark:language
npm run benchmark:decks
npm run benchmark:media
npm run benchmark:plan
npm run benchmark:report
npm run benchmark:check
npm test
```

The three benchmark runners print fresh JSON to stdout. Neither fresh timings nor fixture results replace the frozen release. Media synthesis skips if local weights are absent and can write WAVs to ignored local storage. The report generator reads only reviewed public files, regenerates both the README block and full tables and draws the latency chart. CI checks drift without writing. For 2027 create a new edition directory and generator inputs. Preserve this snapshot, the historical report and its checksums. Do not combine results across changed labels, prompts or scoring methods.

Maintainers with the original private data can additionally run `npm run benchmark:inventory`. This validates and scores all 24 archived study calls against their digests and prompt traces. The worker export contains allowlisted execution metadata only. Its original scope is documented in [functional validation](../engineering/functional-validation.md). The independent [review trace](../engineering/review-findings.md) requires the original local bundle and key. Neither private replay is a prerequisite for public regeneration.

## Measurement design

| Dimension | Primary comparison | What remains unverified |
| --- | --- | --- |
| Translation | Detail preservation, invention alerts, answered and rejected cases over scheduled cases | Human fidelity, fluency and acceptable paraphrase |
| Context | Position integrity and cue agreement on the selected span, reported separately | Sense adjudication, ambiguity and coherent examples |
| Mining | Unique grounded targets recovered over annotated spans, extra and duplicate candidates separately | Utility of extras and level alignment |
| Cards | Candidate ID, publication, exact evidence, supplied gloss, translation and example | Blind acceptability and semantic duplication |
| Decks | Requested, published, first publication, language completion, terminal media state, repair and retry burden | Human utility and causal size effect |
| Visual | Description and query presence, search attempts, selection threshold, license and provenance checks | Blind image relevance and live search latency by source |
| Pronunciation and TTS | IPA on annotated cases, contextual variant, synthesis, WAV checks and recovery | Listener judgement of intended sense and intelligibility |
| Efficiency | Request latency and failures, observed usage, calls and repair operations per candidate | Attributable quota and cost per accepted card |

Use the [40-case pilot](../../evals/datasets/) as 20 development and 20 reserved cases. The 16 supplemental development cases include five exact pilot references. Do not count these as independent new cases. Long controlled inputs use up to 100 sentences, with historical chapter results separate. Distinguish AI-proposed cues, dictionary-checked forms and original human choices. The latter cover only 20 proposals, including 13 notes. No holdout tuning or review replacement occurred.

The [repeated occurrence metric](language.md#repeated-occurrence-metric) counts omitted plus mislocated targets over expected targets. A sense alert requires a correct span and a missing or mismatched cue. Inspect the intended span, serialized request, raw adapter result, candidate join and displayed form in that order. Preserve the first supported defect and classify an unobserved cause as indeterminate. The [review summary](2026/review.json) keeps ratings and findings separate. Four internally consistent alternate senses do not imply a corrected score of 16/20.

### Prospective blind rubric

Use `node evals/benchmark/rubric-cli.ts path/to/private-file.json` for new reviews only. Input has version "2026.1" and rows containing a unique blindId and a ratings object. The [schema](../../evals/benchmark/rubric.ts) accepts yes, no, uncertain or null. Keep keys, comments and source material private. Example for an internally coherent alternate sense follows.

```json
{"version":"2026.1","rows":[{"blindId":"sample","ratings":{"lexical":"yes","context":"no","coherence":"yes","presentation":"yes"}}]}
```

A study card passes only with positive lexical, context, coherence, presentation, fidelity, naturalness, details, example, usefulVocabulary and pronunciation marks and an explicit negative semanticDuplicate mark. Missing or uncertain evidence stays undetermined unless a disqualifying result is known. Ambiguity, visual description, query, image and audio are scored independently. A visual review holds the returned pool fixed to test selection, then holds the query fixed to test retrieval. Record elapsed search time, resolved assets over eligible requests, provenance and refusal reason. For audio separate incorrect phoneme plans from synthesis failure and listening results.

### Budget and analysis plan

[Dry matrix](2026/README.md#experimental-budget) · [Protocol capabilities](providers.md)

1. Preserve five slots. Prioritize one isolated Claude smoke request after personal authentication and confirmation that additional spending is disabled. Reserve four for a separately enabled full mining-instruction ablation. A failed or uncertain attempt consumes a slot. Do not spend just to fill a quota.
2. Request **96 additional attempts** for calibration only. For four offered IDs and three effort settings use two repetitions of two four-item dev batches. Allow one repair and one retry per repetition. The nominal cost is 48 and the maximum is 96. This does not change the authorized limit of 52. A future Claude ID adds up to 24 attempts and requires a revised plan.
3. Compare fast, balanced and advanced within the same confirmed model, harness build and profile. Do not infer model size from a name. Recheck capabilities before dispatch. Skip unsupported cells. Counterbalance order within paired case blocks. Keep instructions, schema, item order, batch size, tool access, timeout and cache policy fixed. Compare only complete harness configurations if the effective selection cannot be established. Capture both attempts and first-pass performance.
4. The later language and mining stage assumes 16 individual dev tasks plus two mining passages per repeat. The deck stage assumes preselected plans with 2, 4, 7 and 13 initial calls for 10, 25, 50 and 100 cards. Both stages are unapproved. Stop with partial results at any cap. Stop on session loss, busy profile, unconfirmed requested ACP selection, changed trace, uncertain accounting, quota warning or possible paid fallback. The parent ledger must be current, single-owner and reconciled. The 47-request floor rejects earlier copies but cannot coordinate divergent replicas. Suspend other jobs on the test profile.
5. Hypotheses include lower grouped latency with intact details, fewer sense errors with position, improved target recall with indexed instructions, and increasing repair burden with deck size. For confirmation, freeze code and labels before reserved evaluation. Determine independent passage count from pilot variance, a prespecified meaningful effect and power analysis. Repetitions measure variation, not new passages. Compare paired differences with passage-clustered intervals and multiplicity control. Publish the median, and nearest-rank p95 only with at least 20 independent timings per cell, always with sample counts. Use a quality, latency and consumption frontier, leaving a category open when evidence overlaps or the primary outcome is missing.

Usage is reported only when supplied. Count input including cached tokens once and output including reported reasoning once. For an adjudicated cohort divide total measured tokens and elapsed time by accepted cards, and accepted cards by all attempts, including repairs and failures. Missing counts or a missing denominator leave the ratio unknown. No extra billing was enabled. Actual incremental spend and per-call quota deltas were not measured. A single account snapshot cannot attribute consumption. No dollar simulation is published without an exact billable model, matching dated tariff and compatible counters. Any future API simulation must separate uncached, cache-read, cache-write and output rates from actual subscription spending.

## Release checklist

| State | Work |
| --- | --- |
| Verified | Frozen study replay, app export, human audit, model menus, translation repair timing, offline deck and media checks, public report generation |
| Verified | [Linux amd64 application build and network-isolated HTTP 200](https://github.com/DayronBrusRojas/vokai/actions/runs/50647907748) at the proposed release base 42b773c |
| Requires personal authentication | Isolated Claude Code subscription session and a real structured response. Confirm paid fallback is disabled. Authenticate isolated comparison profiles before the wider study |
| Requires budget approval | Calibration only. No expanded stage or new billing enabled |
| Requires release authorization | Merge PR 4 independently, then take a verified backup before rollout, verify migrations, health, worker, reader, review persistence and rollback readiness using the [release procedure](../engineering/release-deployment.md) |
| Future validation | Matched whole-job production timing, blind utility and listening checks, per-provider live search and a powered reserved-set comparison |
