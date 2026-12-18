# Atomic Candidate Association (H01)

- **Baseline snapshot:** `3ee1ccc` (`refactor/skill-directives`)
- **Decision record:** `D54` ([`docs/DECISIONS.md`](../DECISIONS.md))
- **Status:** Implemented and verified by automated regression tests

## Original Problem

In `combinedLearning` mode, two entries sharing the same `candidate` integer (or a cached `preparedEntry` colliding with a re-indexed fresh response) could produce a hybrid card combining English fields from one entry with Spanish translations from an incompatible entry.

## Reproduction Evidence

Preserved unmodified in [`tests/repro/baseline-h01-h06.test.ts`](../../tests/repro/baseline-h01-h06.test.ts) (`H01a`, `H01b`):

- **H01a:** Entry A (invalid example, `"traducción A"`) + Entry B (valid example, `"traducción B"`), both with `candidate: 1`, yielded a card pairing Entry B's `gloss`/`example` with Entry A's Spanish translations.
- **H01b:** A cached `preparedEntry` for `candidate: 1` (invalid example) collided with a model response that mistakenly re-indexed missing `candidate: 2` (`beacon`) back to `1`, attaching the cached entry's `spanishExample` to the fresh example.
- After the fix, both Phase 1 reproduction tests fail to construct a hybrid card.

## Root Cause

- [`src/workflow/generate.ts`](../../src/workflow/generate.ts) merged `[...cachedEntries, ...fresh.entries]`, split objects into parallel `result.entries` and `combinedTranslations` arrays, did not validate uniqueness or membership in the requested `missing` subset, and re-paired them with `translated.find(usable)`.
- Individual repair removed only the first matching translation via `findIndex`, leaving stale duplicates behind.

## Alternatives Considered

1. **Take the first or last entry on duplicate IDs:** rejected because it silently masks contradictory model output.
2. **Filter with Zod `safeParse` before checking duplicates:** rejected because one malformed duplicate would disappear before conflict detection, leaving the sibling entry silently accepted.
3. **Accept partial fields (valid meaning + separate translation):** rejected in favor of atomic rejection and bounded repair.

## Implemented Fix

Created [`src/workflow/generation/entry-association.ts`](../../src/workflow/generation/entry-association.ts):

- `indexCombinedBatch()` keeps cached `preparedEntry` items strictly disjoint from fresh responses, validates fresh IDs against `allowedFreshCandidates` (`missingNumbers`), groups raw fresh entries by candidate ID **before** Zod parsing (so even one valid + one malformed duplicate rejects the conflict), drops unknown IDs, preserves out-of-order entries, and parses `meaning` + `translation` atomically.
- `indexUniqueByCandidate()` applies the same duplicate/unknown rejection rules to bounded repairs and the separate `enrich`/`translate` path.
- [`src/workflow/generate.ts`](../../src/workflow/generate.ts) now tracks `combinedPairs` in a `Map<number, CombinedPair>`, deleting the entire pair on example failure or repair so stale Spanish fields can never attach to a repaired English entry.

## Regression Tests

[`tests/combined-association.test.ts`](../../tests/combined-association.test.ts) (6 tests):

1. Duplicate candidate IDs in combined response never merge fields (`H01a`).
2. Cached `preparedEntry` and re-indexed fresh `candidate: 1` remain isolated (`H01b`).
3. Out-of-order, unknown, incomplete, and partially invalid combined responses preserve integrity.
4. Duplicate candidate IDs in separate `enrich`/`translate` mode are rejected instead of picking first.
5. One valid + one malformed duplicate sharing an ID still reject the conflict and record a warning.
6. Resuming a combined generation preserves existing card IDs and learner edits.

## Limitations

- Rejecting conflicting or malformed combined entries triggers extra bounded repair requests (`enrich` + `translate`), trading latency/quota for strict data integrity.
- Live conflict frequency with Antigravity has not yet been measured (`0/12` pilot requests executed).

## Reproduction Commands

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/combined-association.test.ts
```
