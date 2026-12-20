# Experimental Draft: `vocabulary@v3` (Occurrence-Aware Mining)

- **Status:** Experimental `vocabularyIndexed@v3` registered for isolated opt-in services only. The [live schema test](../../docs/engineering/mining-comparison.md) held the v2 prompt constant. The full prompt comparison is pending.
- **Baseline preserved:** `vocabulary@v2` (`prompts/vocabulary/v2.md`) remains unchanged as the production baseline.

## Why Test `v3` Against `v2`?

Since Phase 3 (H02), `mineVocabulary()` rejects repeated words in the same sentence when the model omits `startOffset`/`endOffset` and `occurrenceIndex`, rather than silently anchoring to the first match. Because `vocabulary@v2` does not instruct the model to supply `occurrenceIndex`, repeated heteronyms and homographs are safely skipped but lose recall.

## Contract Change

Defined in `evals/experiments/vocabulary-v3-contract.ts`:

- `vocabularyV3CandidateSchema` makes `occurrenceIndex` (0-based left-to-right word-boundary match index inside `sentence.text`) **required**, and keeps UTF-16 `startOffset`/`endOffset` optional.
- Rationale: the hypothesis is that a model may be more reliable counting 0-based word occurrences (`0`, `1`) than performing UTF-16 code-unit arithmetic (especially with emojis or combining marks). Code (`resolveCandidateOccurrence()`) then derives exact UTF-16 coordinates deterministically.

## Pilot B full-prompt design

- **Passages:** 2 fixed original passages (`pilot-b-p1`, `pilot-b-p2`) containing 4 repeated-word sentences (`record`, `wind`, `lead`, `bat` — 8 expected occurrences total).
- **Budget:** 2 requests for `v2` + 2 for `v3`, charged to the existing global ledger, without automatic retries.
- **Metrics:** correctly identified occurrences, valid UTF-16 offsets, ambiguous candidates rejected, recovered candidates, distinct vs repeated senses, latency, and request count.
- **Deployment prerequisite for live execution:** because `deploy/antigravity/server.mjs` enforces the authoritative registry (H04), enable `VOKAI_EVAL_MINING_V3=1` on the isolated service and authenticate its profile before running live Pilot B.
- **Statistical caveat:** two passages test **feasibility only**; they cannot demonstrate general superiority across web novels or long chapters.
