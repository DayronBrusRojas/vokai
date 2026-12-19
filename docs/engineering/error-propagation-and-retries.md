# Typed Error Propagation and Retry Policies (H06)

- **Status:** Implemented and regression-tested (domain, pilot client, runtime, analyzer, pilot server, API status mapping, and isolated PGlite migration `001..024 -> 025`). The [release check](release-replay.md) also exercises migrations and worker locking on PostgreSQL 17.9.
- **Baseline commit:** `3ee1ccc`
- **Historical reproduction (kept untouched):** [`tests/repro/baseline-h01-h06.test.ts`](../../tests/repro/baseline-h01-h06.test.ts) (`H06` test)
- **Regression suite:** [`tests/error-taxonomy.test.ts`](../../tests/error-taxonomy.test.ts)

## Problem

Error categories were inconsistently classified and lost between the pilot container, HTTP client, retry loop, document analyzer, worker, and API routes:

1. `PilotBusyError` extended `Error` rather than `AgentFailure`, so HTTP `409` busy responses were misclassified as `"unavailable"`, retried twice, finished as `stage='error'` instead of pausing, and stripped to a generic message.
2. `pilotCall` ran `response.json()` outside error handling without distinguishing non-JSON proxy errors, so HTML `502 Bad Gateway` threw `SyntaxError` and was misclassified as `"invalid"` (blaming the LLM).
3. `pilotCall`'s default 20-second `AbortSignal.timeout(20_000)` left caller `signal?.aborted` false, misclassifying timeouts as `"unavailable"`.
4. `deploy/antigravity/server.mjs` returned HTTP `422` for `timeout` instead of `504`.
5. `analyzeRecovered` swallowed `quota`, `session`, and `busy` failures into `UNCERTAIN_EXTRACTION`, and marked passages under 30 words as `UNCERTAIN_EXTRACTION` instead of `INSUFFICIENT_CONTENT`.
6. `vokai_deck` had no typed `error_kind` column, and `/api/decks` + `/api/analysis` returned HTTP `409` for any `AgentFailure`, conflating provider auth/quota/availability failures with destination conflicts (and risking confusion with user session `401` errors).

## Error Taxonomy & Retry Policy

Implemented in [`src/domain/agent-runtime.ts`](../../src/domain/agent-runtime.ts), extending the 5 existing categories without renaming `invalid` (preserving compatibility with existing callers and `vokai_agent_execution.outcome`):

| Kind | Retried in `runStructured`? | Pauses worker job? | Vokai API HTTP status | Authorized fallback allowed? |
| --- | --- | --- | --- | --- |
| `quota` | No | Yes | `429` | Yes (non-metered only) |
| `session` *(provider session, NOT Vokai login)* | No | Yes | `503` | Yes (non-metered only) |
| `busy` | No | Yes | `409` | Yes (non-metered only) |
| `timeout` | Bounded (exp. backoff) | No (`stage='error'`, resumable) | `504` | Yes |
| `unavailable` | Bounded (exp. backoff) | No (`stage='error'`, resumable) | `503` | Yes |
| `network` | Bounded (exp. backoff) | No (`stage='error'`, resumable) | `502` | Yes |
| `bad_gateway` | Bounded (exp. backoff) | No (`stage='error'`, resumable) | `502` | Yes |
| `invalid` *(invalid LLM JSON/schema)* | Bounded (exp. backoff) | No (`stage='error'`, resumable) | `422` | No |
| `insufficient_content` | No | No | `422` | No |
| `storage_failure` | Handled by DB checkpoint retries | Yes | `503` | No |
| `cancelled` | No | No (requeued on shutdown) | `499` | No |

Note the deliberate boundary between **provider HTTP codes** and **Vokai HTTP codes**: when the upstream pilot returns `401`, Vokai classifies it as `AgentFailure("session")`, invalidates only `vokai_agent_pilot.verified`, returns HTTP `503` (never `401`), and tells the learner in Spanish that **their Vokai session remains open**.

## Implementation

- **Domain taxonomy & policy** — [`src/domain/agent-runtime.ts`](../../src/domain/agent-runtime.ts): typed `AgentFailureKind`, `agentFailurePolicy()`, `shouldPauseJob()`, `agentFailureHttpStatus()`, cause-preserving `AgentFailure`, and refined `agentFailureKind()`.
- **Pilot client & busy error** — [`src/agents/pilot.ts`](../../src/agents/pilot.ts):
  - `PilotBusyError extends AgentFailure` with `kind = "busy"`.
  - Distinguishes default client `timeoutSignal` and `TimeoutError` from caller `AbortError` (`cancelled`) and `fetch` transport errors (`network`).
  - Parses body via `response.text()` + guarded `JSON.parse()` so non-JSON `502`/proxy HTML becomes `bad_gateway` with `cause` preserved and zero raw HTML leaked in user messages.
- **Retry loop** — [`src/agents/runtime.ts`](../../src/agents/runtime.ts): enforces `policy.retryable`, exponential backoff (`250 * 2^attempt` ms), `allowAuthorizedFallback`, and distinguishes attempt timeouts from caller cancellations (`"interrupted"`).
- **Pilot server** — [`deploy/shared/pilot-handler.mjs`](../../deploy/shared/pilot-handler.mjs), used by [`deploy/antigravity/server.mjs`](../../deploy/antigravity/server.mjs) and [`deploy/codex/server.mjs`](../../deploy/codex/server.mjs): maps `timeout` -> HTTP `504` and `unavailable` -> HTTP `503` (preserving `401` session, `429` quota, `409` busy).
- **Analyzer & worker** — [`src/workflow/analyze.ts`](../../src/workflow/analyze.ts), [`src/domain/document.ts`](../../src/domain/document.ts), [`scripts/worker.ts`](../../scripts/worker.ts): stops swallowing `quota`/`session`/`busy`/`cancelled`, accepts complete short passages after classification and reports insufficient usable content below the 20-character text-input minimum, propagates typed `errorKind` through `emptyAnalysis` and `worker.ts`, pauses on `shouldPauseJob(kind)` (including `busy` and `storage_failure`), and logs `errorKind` cleanly.
- **Persistence** — [`db/025_error_kind.sql`](../../db/025_error_kind.sql), [`src/storage/decks.ts`](../../src/storage/decks.ts): adds nullable `vokai_deck.error_kind text`, populates it in `pauseLeasedJob` and `finishJob`, clears it in `retryDeck` and successful completion, and exposes optional `errorKind` on `DeckSummary` / `DeckDetail`.
- **HTTP API routes** — [`src/http/session.ts`](../../src/http/session.ts), [`app/api/decks/route.ts`](../../app/api/decks/route.ts), [`app/api/analysis/route.ts`](../../app/api/analysis/route.ts), [`app/api/readings/[id]/translation/chapter/route.ts`](../../app/api/readings/%5Bid%5D/translation/chapter/route.ts): uses `agentFailureHttpStatus(error.kind)` and attaches optional `errorKind` alongside existing `{ error }`.

## Decisions Considered

1. **Rename `invalid` to `invalid_response` (rejected):** Would create unnecessary breaking churn in `vokai_agent_execution.outcome` and callers; `invalid` stays canonical and documented.
2. **Return HTTP `401` when the external provider session expires (rejected):** Risks confusing frontend auth handlers and learners into thinking their Vokai login expired.
3. **Blindly retry `busy`, `quota`, and `session` (rejected):** Contends with the single-slot pilot, burns quota, and delays surfacing actionable recovery messages.
4. **Add nullable `vokai_deck.error_kind` column (`db/025_error_kind.sql`, selected — `D58`):** Minimal additive migration keeping full compatibility with historical rows (`error_kind IS NULL`) and allowing structured diagnostics without parsing Spanish error strings.

## Verification

- Verified in [`tests/error-taxonomy.test.ts`](../../tests/error-taxonomy.test.ts): HTTP `429` quota, `409` busy (`PilotBusyError`), `401` provider session (no Vokai `401` leak), HTML `502` (`bad_gateway` preserving `SyntaxError` cause without HTML leakage), default client `timeout`, `network` (`TypeError`), `cancelled` (`AbortError` tracked as `"interrupted"`), invalid `ZodError`, a valid short reading + non-swallowed `quota`/`session`/`busy`, pilot server HTTP `504`/`503`, and PGlite `001..024 -> 025` upgrade + `pauseLeasedJob`/`retryDeck`/`finishJob`.

## Limitations

- PGlite covers the upgrade with existing rows. The [native integration check](release-replay.md) applies migrations 001–026 to an empty cluster.
- No live Antigravity HTTP failure responses were triggered in this phase (`0/12` live pilot requests consumed). Live pilot validation and the ablation study remain pending.
