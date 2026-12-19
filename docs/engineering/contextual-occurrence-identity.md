# Contextual Occurrence Identity (H02)

- **Baseline snapshot:** `3ee1ccc` (`refactor/skill-directives`)
- **Decision record:** `D55` ([`docs/DECISIONS.md`](../DECISIONS.md))
- **Status:** Implemented and verified by automated regression tests (no SQL migration required)

## Original Problem

Repeated occurrences of the same lemma inside one sentence — such as `"They had to record the record."`, `"The wind made her wind the clock."`, and `"He will lead the team away from the lead pipes."` — lost distinct positions, collapsed into one key (`s1:record`), anchored citations to the first match, and triggered both heteronym context regexes simultaneously (resolving ties by CMUdict record order).

## Reproduction Evidence

Preserved unmodified in [`tests/repro/baseline-h01-h06.test.ts`](../../tests/repro/baseline-h01-h06.test.ts) (`H02`):

- `mineVocabulary()` collapsed two occurrences of `record` into 1 entry via `s1:record`.
- `targetOffset()` and `citeStudyExcerpt()` without `sourceOffset` always anchored to the first occurrence (`12`, `4`, `8`).
- `resolveWordPhonetics()` on the full sentence returned the first CMUdict variant when `partOfSpeech` was generic (`record`, `wind`, `lead`).
- After the fix, the Phase 1 repro test fails because ambiguous un-offset repeats are rejected (`0 !== 1`).

## Root Cause

- [`src/domain/document.ts`](../../src/domain/document.ts): `candidateKey()` returned `selectionId ?? "${sentenceId}:${lemma}"` with no occurrence coordinates.
- [`src/domain/study-evidence.ts`](../../src/domain/study-evidence.ts): `targetOffset()` used `RegExp.exec` without occurrence indexing, surrogate-pair checks, or NFD/NFC mapping.
- [`src/workflow/generation/vocabulary-mining.ts`](../../src/workflow/generation/vocabulary-mining.ts): collapsed repeated occurrences before enrichment and dropped un-hinted repeats in preview mode.
- [`src/domain/phonetics.ts`](../../src/domain/phonetics.ts): evaluated `contextMatch` over the entire sentence and selected the first maximum-scoring variant on ties.

## Alternatives Considered

1. **Append `@start-end` only when a word repeats:** rejected for inconsistent key formats; all newly mined resolved candidates now carry explicit coordinates while legacy `s1:lemma` keys remain readable.
2. **Call `.normalize("NFC")` on source text before slicing:** rejected because `"e\u0301"` (2 UTF-16 units) shrinks to `"é"` (1 unit), shifting downstream offsets. A cluster-to-original-span index (`buildNormalizedIndex`) keeps original UTF-16 coordinates exact.
3. **Resolve phonetic ties by rule ordering:** rejected because it hides ambiguity. Ties and zero-evidence cases now set `ambiguous: true` and `matchedByContext: false` (so Kokoro refuses to splice ambiguous heteronyms).

## Implemented Fix

- [`src/domain/document.ts`](../../src/domain/document.ts): added optional sentence-local `startOffset`, `endOffset`, `occurrenceIndex`, document-absolute `documentStart`, `documentEnd`, `isLegacyCandidateKey()`, and offset-aware `candidateKey()` (max theoretical length `98 <= 100` chars).
- [`src/domain/study-evidence.ts`](../../src/domain/study-evidence.ts): added `isSurrogateBoundarySplit()`, `findTargetOffsets()` (emojis, NFD/NFC, typographic apostrophes `’` vs `'`, multiword phrasal verbs), `resolveCandidateOccurrence()` (rejects `ambiguous` and `invalid_offset` explicitly), and strict `sourceOffset` validation in `citeStudyExcerpt()`.
- [`src/domain/phonetics.ts`](../../src/domain/phonetics.ts) & [`src/domain/contracts.ts`](../../src/domain/contracts.ts): added `scopedEvidenceWindow()` (masks sibling occurrences of the target word to `___` when an offset is provided), `targetOffset`/`targetEnd`, and `ambiguous?: boolean`.
- [`src/workflow/generation/vocabulary-mining.ts`](../../src/workflow/generation/vocabulary-mining.ts), [`src/workflow/generate.ts`](../../src/workflow/generate.ts), [`src/workflow/contextual-lookup.ts`](../../src/workflow/contextual-lookup.ts), and [`src/providers/kokoro.ts`](../../src/providers/kokoro.ts): wired explicit offsets, warnings, legacy resume compatibility (without mutating historical card IDs or inventing offsets), and post-enrichment pedagogical sense deduplication.

## Regression Tests

[`tests/occurrence-identity.test.ts`](../../tests/occurrence-identity.test.ts) (6 tests) covers heteronym pairs (`record`, `wind`, `lead`, including out-of-order responses), ambiguous ties, homograph `"bat"` vs same-sense deduplication, invalid/ambiguous offset rejection, emojis (`😀🚀`), NFD/NFC (`cafe\u0301` vs `café`), typographic apostrophes (`didn’t`), phrasal verbs (`gave up`), manual reader `selectionId`, legacy and new plan resumption, and cross-deck known-sense filtering.

Two existing exact-snapshot assertions were updated: [`tests/document.test.ts`](../../tests/document.test.ts) and [`tests/generation-runtime.test.ts`](../../tests/generation-runtime.test.ts).

## Limitations

- `prompts/vocabulary/v2.md` still does not ask live LLMs for `occurrenceIndex`; repeated un-offset words from a live model are safely rejected with a warning until the experimental `vocabulary@v3` prompt is evaluated.
- Sibling masking resolves local contextual heteronym rules for the 8 curated pairs in `HETERONYM_RULES` and is not a universal semantic disambiguator.

## Reproduction Commands

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/occurrence-identity.test.ts
```
