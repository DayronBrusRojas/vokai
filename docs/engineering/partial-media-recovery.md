# Partial Media Recovery (H05)

- **Status:** Implemented and regression-tested (domain logic + isolated PGlite persistence). The [release check](release-replay.md) also exercises migrations and worker locking on PostgreSQL 17.9.
- **Baseline commit:** `3ee1ccc`
- **Historical reproduction (kept untouched):** [`tests/repro/baseline-h01-h06.test.ts`](../../tests/repro/baseline-h01-h06.test.ts) (`H05` test)
- **Regression suite:** [`tests/media-recovery.test.ts`](../../tests/media-recovery.test.ts) (`H05-1` through `H05-10`)

## Problem

Each study card expects three audio clips (`word`, `source`, `example[0]`) and one optional/strategy-driven image resolution. Before Phase 6:

1. `completeAudio` swallowed per-clip synthesis errors with `.catch(() => undefined)` and always called `markResource(card, "audio")`.
2. `checkpointCardMedia` hardcoded `jsonb_build_object($8::text, true)` in PostgreSQL regardless of actual completion status.
3. Resuming checked `if (card.mediaCheckpoint?.audio) continue`, so a card with 2/3 valid clips (`audioStatus: "partial"`) was permanently skipped and never retried the missing clip.
4. `completeImages` likewise wrote `image: true` even after transient timeouts, search failures, or download errors.
5. `retryDeck(..., true)` only accepted decks with non-empty `failedCandidateKeys`, ignoring completed decks with recoverable partial media.

## Root Cause

A single boolean (`mediaCheckpoint.audio` / `mediaCheckpoint.image`) tried to represent seven distinct lifecycle outcomes: pending, available, partial, temporary recoverable failure, permanent failure, intentionally omitted, and retries exhausted.

## Implementation

Rather than introducing a heavy state-machine framework or distributed queue, we extended `mediaCheckpoint` additively while keeping existing booleans (`image`, `audio`) honest and backward-compatible:

- **Domain contracts & helpers** — [`src/domain/decks.ts`](../../src/domain/decks.ts)
  - `mediaResourceStateSchema`: `pending`, `available`, `partial`, `retryable_failure`, `permanent_failure`, `omitted`, `exhausted`.
  - `mediaRecoveryEntrySchema`: `{ state, attempts, maxAttempts?, nextRetryAt?, lastError?, lastErrorKind? }`.
  - `DEFAULT_MEDIA_MAX_ATTEMPTS = 3` and capped exponential backoff (`mediaBackoffMs`: 1s, 2s, 4s... max 60s).
  - `classifyMediaError()`: marks `TypeError`/`RangeError`/`SyntaxError` and explicit invalid-config/HTTP `400`/`404`/`422` errors as `"permanent"`, and timeouts/network/transient failures as `"temporary"`.
  - `mergeAudioClips()`: idempotent deduplication by `(role, exampleIndex ?? 0)` preserving existing valid clips.
  - `isCardMediaRecoverable()` and `isCardMediaDue()`: treat historical partial cards (`audio: true`, `audioStatus: "partial"`, `< 3` clips, no `audioRecovery`) as recoverable while leaving manual cards without `mediaCheckpoint` untouched.
- **Audio lane** — [`src/workflow/generation/media-audio.ts`](../../src/workflow/generation/media-audio.ts)
  - Synthesizes **only missing clips**, preserves existing valid asset keys, stops immediately on permanent errors, respects `nextRetryAt`, and sets `mediaCheckpoint.audio = false` for `partial` or `retryable_failure` until resolved, permanently failed, or exhausted.
- **Image lane** — [`src/workflow/generation/media-images.ts`](../../src/workflow/generation/media-images.ts)
  - Keeps intentionally omitted visuals (`visualStrategy: "none"` / `suitability: "omit"`) terminal with `state: "omitted"`.
  - Keeps clean search completions with no valid match (`status: "no-image"`, `incomplete: false`) terminal (`image: true`, `imageStatus: "unavailable"`, no `imageRecovery`), so optional/unmatched concepts are **not** treated as recoverable errors.
  - Marks timeouts, search rejections, generator pending outcomes, and cache download errors (`incomplete: true` or `status: "pending"`) as `retryable_failure` with bounded retries and backoff (`permanent_failure` / `exhausted` when terminal).
- **Orchestration & persistence** — [`src/workflow/generate.ts`](../../src/workflow/generate.ts), [`src/workflow/generation/contracts.ts`](../../src/workflow/generation/contracts.ts), [`src/storage/decks.ts`](../../src/storage/decks.ts)
  - `markResource` no longer forces `[medium]: true`.
  - `checkpointCardMedia` persists the real boolean and merges/removes `audioRecovery`/`imageRecovery` under `lease_token=$3` without overwriting learner-edited text fields (`lemma`, `gloss`, `translation`, `examples`, `revision`).
  - `retryDeck(..., true)` accepts completed standalone decks containing recoverable media (including legacy partial audio cards), safely coalescing `failedCandidateKeys` to `[]`.
  - Valid cards with incomplete media remain studyable (`inDeck` does not gate on media completeness).

## Decisions Considered

1. **Full event-sourced media state table / Redis queue (rejected):** Adds schema and operational complexity unjustified for a single-worker personal deployment.
2. **Blindly retry all `partial` or `unavailable` cards (rejected):** Wastes synthesis calls on intentionally omitted audio, manual cards, clean visual no-matches, and permanent configuration errors.
3. **Additive `mediaRecovery` metadata inside `mediaCheckpoint` JSONB (selected — `D57`):** Zero migration required, full backward compatibility with historical cards and `generation-summary.ts`, atomic lease-guarded updates, and explicit distinction among all seven states.

## Verification

| Check | Scope | Result |
| --- | --- | --- |
| `H05-1` & `H05-2` | 2 ok + 1 temporary failure -> `partial`, `audio: false`; resume generates only clip #3, preserves keys & card ID | Pass |
| `H05-3` | Permanent `TypeError` halts retries immediately (`permanent_failure`, `audio: true`) | Pass |
| `H05-4` | Exhausts after `3` attempts (`exhausted`, `audio: true`); 0 subsequent calls | Pass |
| `H05-5` & `H05-9` | PGlite `checkpointCardMedia` writes `audio: false` keeping user edits + `revision`, rejects stale `lease_token`, `retryDeck(..., true)` succeeds | Pass |
| `H05-6` | Backoff skips duplicate attempt before `nextRetryAt`; `mergeAudioClips` deduplicates idempotently | Pass |
| `H05-7` | Legacy partial card recovers missing clips; legacy manual card untouched | Pass |
| `H05-8` | Storage write error propagates instead of silently marking complete | Pass |
| `H05-10` | Omitted and clean optional no-match images are terminal; transient search failure is recoverable | Pass |

*(See [`README.md`](README.md) and Phase 6 verification notes for full `npm test`, `typecheck`, `lint`, and `format:check` results.)*

## Limitations

- The [native integration check](release-replay.md) exercises concurrent claims, lease expiry, checkpoint fencing and edit preservation. Object-storage crash timing and production media latency remain unmeasured.
- Live ablation experiments remain pending (`0/12` Antigravity pilot requests consumed).
