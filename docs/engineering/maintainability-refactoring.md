# Maintainability Audit and Modularization (D69)

## Context

An independent technical audit verified Vokai's end-to-end functionality while flagging maintainability pressure in oversized multi-responsibility modules—specifically `src/workflow/generate.ts` (1,311 lines) and `src/storage/decks.ts` (1,077 lines)—alongside secondary mixed-responsibility modules in domain logic, web ingestion, and HTTP route handling.

Rather than splitting files mechanically by line count, this refactoring audited responsibilities, function complexity, fan-in/fan-out coupling, circular dependencies, and layer boundaries across `src/` and `app/`, added characterization tests before moving code, and decomposed each target along cohesive domain boundaries while preserving all public facades and behavioral invariants.

## Structural Diagnosis (Before Refactoring)

Baseline measurements were taken against `origin/main` (`50a070c`, deployed PR #4). Open PR #5 (`feat/language-benchmark-2026`, `D68`) touches no files in `src/` or `app/`, so this refactoring branch is based directly on `origin/main` to avoid duplicating or mixing benchmark work:

| Module | Lines | Max Function | Coupling / Structural Finding |
| --- | ---: | ---: | --- |
| `src/workflow/generate.ts` | 1,311 | `generateDeck` (1,215 lines) | Single monolithic orchestrator mixing telemetry, source/passage resolution, candidate occurrence matching, resume deduplication, combined/split LLM enrichment, bounded group repair, Spanish translation validation, CMUdict/Phonemizer phonetics, card assembly, provenance validation, and parallel/serial media queuing. Fan-in of 7 from sibling workflows that only imported `runStructured`/`loadPromptsV2`/`minePassage`. |
| `src/storage/decks.ts` | 1,077 | `updateCard` (147 lines) | 30 exports across 7 persistence subdomains (connection retries/transactions, read aggregates, deck CRUD/queue controls, worker leases/fencing/checkpoints, approved visual cache/media state, optimistic card editing, card collection moves, and spaced-repetition review recording). |
| `src/domain/visuals.ts` | 1,000 | `resolveVisual` (348 lines) | Mixed pure synchronous visual classification/scoring/blocklists with asynchronous multi-provider search, generation, vision assessment, and persistence orchestration. |
| `src/domain/phonetics.ts` | 845 | `resolveWordPhonetics` (246 lines) | Combined static heteronym/ARPAbet tables, deterministic syllabification/IPA rendering, and contextual US/UK heteronym disambiguation in one file. |
| `src/workflow/web-series.ts` | 764 | `extractWebNavigation` (220 lines) | Runtime circular dependency with `src/workflow/web-document.ts` because pure DOM/URL navigation lived alongside async chapter recovery. |
| `app/api/readings/[id]/vocabulary/route.ts` | 455 | `POST` (338 lines) | Fan-out of 21; executed a raw SQL `INSERT` for lookup measurements and orchestrated prepared-sentence alignment, offline dictionary resolution, connected-agent fallback, and local neural translation inside the Next.js Route Handler. |
| `src/modules/preferences/policy.ts` | 110 | — | Two circular type imports (`policy.ts <-> services/voices.ts` and `policy.ts <-> services/legacy.ts`). |

Static dependency analysis detected **8 circular dependency chains** across `src/` and `app/`: **3 in backend (`src/`)** and **5 in client reader lookup UI (`app/components/reader/`)**.

## Cohesive Modularization Performed

### 1. Deck Generation Pipeline (`src/workflow/generate.ts` + `src/workflow/generation/`)

`src/workflow/generate.ts` was reduced to the workflow coordinator (preserving every existing public export and `safeGenerationMessage`), delegating to four new cohesive stage modules alongside the existing `entry-association.ts`, `media-audio.ts`, `media-images.ts`, `model-requests.ts`, and `vocabulary-mining.ts`:

- `src/workflow/generation/metrics.ts` (186 lines): telemetry initialization, elapsed clock, visual coverage, progress snapshots, and `[10, 30, 50, 70, 100]` publication milestones.
- `src/workflow/generation/candidate-preparation.ts` (228 lines): source extraction/segmentation, UTF-16 occurrence resolution, legacy candidate-key resume deduplication, and progressive batch partitioning (`4`/`8` combined vs `2`/`3` split).
- `src/workflow/generation/linguistic-batch.ts` (487 lines): CMUdict variant hinting, combined vs split enrichment, example-root validation, bounded 4-item group repair with singleton fallback, and Spanish localization checks.
- `src/workflow/generation/card-assembly.ts` (418 lines): known-sense and destination deduplication, visual strategy classification, CMUdict/Phonemizer resolution, reusable prepared word audio checks, `studyCardSchema` parsing, and `validateDeckResult` provenance verification.

All seven sibling workflows (`analyze.ts`, `card-actions.ts`, `reader-preparation.ts`, `reader-translation.ts`, `reading-lookup.ts`, `literary-translation.ts`, and `explain-selection.ts`) were repointed directly to `generation/model-requests.ts` and `generation/vocabulary-mining.ts`, dropping internal `src/` fan-in to `generate.ts` from **7 to 0**.

### 2. Deck Persistence Subdomains (`src/storage/decks.ts` + `src/storage/decks/`)

Following the existing `src/storage/readings.ts` facade convention, `src/storage/decks.ts` became a 40-line public facade backed by eight subdomain modules (every file between 76 and 239 lines):

- `types.ts` (114 lines): `DeckRow`, `Job`, `isTransientDeckStorageError`, `writeDeckCheckpoint`, `inDeck`, `computeAudioStatus`.
- `queries.ts` (86 lines): SQL lateral aggregates, `listDecks`, `getDeck`.
- `lifecycle.ts` (145 lines): `createEmptyDeck`, `editDeckDetails`, `enqueue`, `deleteDeck`, `retryDeck`, `pauseDeck`.
- `jobs.ts` (239 lines): `claimJob` (`FOR UPDATE SKIP LOCKED`), `saveGenerationPlan`, `pauseLeasedJob`, `requeueLeasedJob`, `touchJob`, `checkpointCardMedia`, `finishJob`.
- `media-state.ts` (125 lines): `getApprovedVisual`, `saveApprovedVisual`, `updateCardImage`, `updateCardAudio`.
- `card-edits.ts` (189 lines): optimistic-revision `updateCard` (with phonetic helper and selective audio invalidation) and `replaceCardInDeck`.
- `card-operations.ts` (146 lines): `addManualCard`, `deleteCard`, `reorderCard`, `moveCard`.
- `reviews.ts` (76 lines): idempotent `recordReview` with `schedule-conflict` protection.

### 3. Visual Policy, Phonetics, Circular Dependencies and Route Thinning

- **Visuals (`src/domain/visuals/`)**: split `lexicon.ts` (220 lines, zero internal imports), `scoring.ts` (313 lines, pure sync strategy classification and scoring), and `resolver.ts` (506 lines, async multi-provider search/generation/vision orchestration) behind an 18-line facade (`src/domain/visuals.ts`).
- **Phonetics (`src/domain/phonetics/`)**: split static `tables.ts` (350 lines, zero internal imports), deterministic `arpabet.ts` (222 lines), and contextual `resolver.ts` (354 lines) behind a 14-line facade (`src/domain/phonetics.ts`).
- **Backend circular dependencies (3 -> 0)**: extracted pure DOM/URL navigation to `src/workflow/web-navigation.ts` (321 lines, zero internal imports) so `web-document.ts` no longer imports `web-series.ts`; moved `type Settings` into `src/modules/preferences/schemas/preferences.schema.ts` to remove the `policy.ts` cycles.
- **Vocabulary HTTP route**: extracted lookup orchestration, audio status resolution, term mutation, and SQL measurement recording into `src/workflow/reading-vocabulary.ts` (399 lines), reducing `app/api/readings/[id]/vocabulary/route.ts` to a 189-line HTTP validation and dispatch boundary with zero raw SQL.

## Before and After Comparison

| Metric | Before | After | Change |
| --- | ---: | ---: | --- |
| `src/workflow/generate.ts` lines | 1,311 | 540 | -58.8% |
| Largest function in `generate.ts` (`generateDeck`) | 1,215 lines | 287 lines | -76.4% |
| Internal `src/` fan-in to `generate.ts` | 7 | 0 | -100% |
| `src/storage/decks.ts` lines | 1,077 | 40 (facade) + 8 files (76–239 lines) | Max file -77.8% |
| Largest function in deck storage (`updateCard`) | 147 lines | 94 lines | -36.1% |
| Largest function in visual domain (`resolveVisual`) | 348 lines | 159 lines (`resolveGeneratedStrategy`) | -54.3% |
| Largest function in phonetics (`resolveWordPhonetics`) | 246 lines | 163 lines | -33.7% |
| `app/api/readings/[id]/vocabulary/route.ts` lines (`POST`) | 455 (338) | 189 (91) | -58.5% (-73.1%) |
| Backend (`src/`) circular dependencies | 3 | 0 | -100% |
| Automated unit/integration tests (on `origin/main`) | 205 passing | 208 passing (+3 characterization suites) | +3 tests, 0 regressions |
| Controlled 100-card synthetic offline run | 2,137 ms (single run) | 1,997 ms (single run) | Offline sanity check only; not a statistically confirmed speedup |
| Native PostgreSQL 17.9 integration (`npm run test:postgres`) | Passing | Passing (disposable UTF-8 cluster) | 28 migrations, SKIP LOCKED, lease/fencing, edits verified |

## Concrete Maintainability Wins

1. **Modifying worker leases or fencing tokens** now happens solely in `src/storage/decks/jobs.ts` (239 lines) without wading through spaced-repetition SQL or card-edit phonetics logic.
2. **Changing spaced-repetition review idempotency** is isolated to a 76-line file (`src/storage/decks/reviews.ts`).
3. **Tuning bounded LLM repair or batch association** is isolated in `src/workflow/generation/linguistic-batch.ts` without touching phonetic synthesis, visual classification, or media queuing.
4. **Testing pure visual scoring or ARPAbet syllabification** no longer requires traversing async provider orchestration (`visuals/resolver.ts`) or contextual heteronym heuristics (`phonetics/resolver.ts`).
5. **Auditing HTTP boundaries** in `app/api/readings/[id]/vocabulary/route.ts` shows CSRF checks, Zod parsing, and status mapping in under 100 lines of `POST`, with all persistence and multi-engine fallback logic in `src/workflow/reading-vocabulary.ts`.

## Verification

- **Characterization tests**: `tests/refactoring-characterization.test.ts` locks public facade exports, worker lease fencing, append deduplication, optimistic card-edit audio invalidation, review idempotency, cross-deck `moveCard`, legacy candidate-key resume deduplication, and `safeGenerationMessage`.
- **TypeScript**: `npx tsc --noEmit` — passed with 0 errors.
- **Formatting & Linting**: `npm run format:check` and `npm run lint` — passed with 0 errors and 0 warnings.
- **Automated suite**: `npm test` — **208/208 passed** (PGlite + domain + workflow + evals; 205 baseline on `origin/main` + 3 new characterization suites).
- **Evals integrity**: `npm run eval:validate` and `npm run eval:offline` — passed with identical corpus hash (`f0b58ad3...`) and unchanged offline rejection counts.
- **Offline demo**: `npm run demo` — passed.
- **Production build**: `npm run build` — passed cleanly (all 17 routes compiled and generated).
- **Native PostgreSQL 17.9 (`npm run test:postgres`)**: **passed** against an isolated disposable PostgreSQL 17.9 UTF-8 cluster (`PG_BIN`), verifying all 28 migrations (clean install + populated upgrade), concurrent preference patches across multiple TCP connections, competing `claimJob()` with `FOR UPDATE SKIP LOCKED`, expired lease recovery, fencing-token rejection (`lease_token`), resumed `generation_plan`, preserved user edits (`'edición'`), and delayed append publication.

## Remaining Scope and Limitations

- **Pending UI technical debt**: Five client-side circular import chains remain inside `app/components/reader/lookup/` (UI hooks/panel mutual type and callback references). They cause no demonstrable runtime failure and are documented here as tracked technical debt rather than folded into this backend modularization PR.
- `src/providers/kokoro-spanish.ts` (659 lines) and `app/components/landing/vokai-story.tsx` (740 lines) remain single-responsibility modules (Spanish phonemization/WAV encoding and landing scroll choreography) and were intentionally left intact rather than fragmented artificially.
- Single offline synthetic timing runs are reported strictly as non-regression sanity checks, not as statistically confirmed performance gains.
