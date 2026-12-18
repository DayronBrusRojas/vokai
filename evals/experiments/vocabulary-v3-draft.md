# Experimental Draft: `vocabulary@v3` (Occurrence-Aware Mining)

- **Status:** Draft only — **not** registered in `prompts/registry.mjs` and **not** active in production.
- **Baseline preserved:** `vocabulary@v2` (`prompts/vocabulary/v2.md`) remains unchanged as the production baseline.

## Why Test `v3` Against `v2`?

Since Phase 3 (H02), `mineVocabulary()` rejects repeated words in the same sentence when the model omits `startOffset`/`endOffset` and `occurrenceIndex`, rather than silently anchoring to the first match. Because `vocabulary@v2` does not instruct the model to supply `occurrenceIndex`, repeated heteronyms and homographs are safely skipped but lose recall.

## Contract Change

Defined in `evals/experiments/vocabulary-v3-contract.ts`:

- `vocabularyV3CandidateSchema` makes `occurrenceIndex` (0-based left-to-right word-boundary match index inside `sentence.text`) **required**, and keeps UTF-16 `startOffset`/`endOffset` optional.
- Rationale: LLMs are substantially more reliable counting 0-based word occurrences (`0`, `1`) than performing UTF-16 code-unit arithmetic (especially with emojis or combining marks). Code (`resolveCandidateOccurrence()`) then derives exact UTF-16 coordinates deterministically.

## Pilot B Evaluation Design (Not Yet Executed)

- **Passages:** 2 fixed original passages (`pilot-b-p1`, `pilot-b-p2`) containing 4 repeated-word sentences (`record`, `wind`, `lead`, `bat` — 8 expected occurrences total).
- **Budget:** 2 requests for `v2` + 2 requests for `v3` (plus optional up to 4 reserve retries/repairs inside the 12-request Phase 5 pilot cap).
- **Metrics:** correctly identified occurrences, valid UTF-16 offsets, ambiguous candidates rejected, recovered candidates, distinct vs repeated senses, latency, and request count.
- **Deployment prerequisite for live execution:** because `deploy/antigravity/server.mjs` enforces the authoritative registry (H04), add `v3` side-by-side under an opt-in experimental task ID (without altering `vocabulary@v2`) inside the rebuilt pilot container before running live Pilot B.
- **Statistical caveat:** two passages test **feasibility only**; they cannot demonstrate general superiority across web novels or long chapters.
