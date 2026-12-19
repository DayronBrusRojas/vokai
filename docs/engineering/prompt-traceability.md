# Prompt Traceability (H04)

- **Baseline snapshot:** `3ee1ccc` (`refactor/skill-directives`)
- **Decision record:** `D53` and Phase 2 review update in `D55` ([`docs/DECISIONS.md`](../DECISIONS.md))
- **Status:** Implemented and verified by automated regression tests (live `agy` binary not invoked)

## Original Problem

Changes to prompt files or caller-supplied `instructions` strings did not affect what the private Antigravity service sent to the model. Neither requests nor execution logs carried a prompt version or fingerprint.

## Reproduction Evidence

Preserved unmodified in [`tests/repro/baseline-h01-h06.test.ts`](../../tests/repro/baseline-h01-h06.test.ts) (`H04`):

- Passing two contradictory `instructions` strings into `runStructured()` over `pilotLanguageModel()` produced byte-identical `POST /learn` JSON payloads with no `instructions`, `promptVersion`, or `templateHash`.
- Before the fix, `tests/repro/baseline-h01-h06.test.ts` passed (`H04` reproduced). After the fix, the same assertion fails with `AgentFailure("invalid"): Prompt execution trace mismatch for meanings`.

## Root Cause

- [`src/agents/pilot.ts`](../../src/agents/pilot.ts) destructured `generate({ outputSchema, data })`, dropping `instructions`.
- [`deploy/antigravity/server.mjs`](../../deploy/antigravity/server.mjs) maintained its own separate `taskPolicies` dictionary (leaving `combined`, `readerSentences`, `readerFragment`, and `readerLookup` with `prompts: []`).
- [`src/workflow/generate.ts`](../../src/workflow/generate.ts) eagerly loaded `prompts/*/v2.md` even when `provider.combinedLearning` skipped them.
- `accountProvider()` stored `attemptPrompt` and `attemptModel` in shared closure variables, creating a concurrency race if two overlapping calls shared one provider instance (discovered during Phase 2 review).

## Alternatives Considered

1. **Forward arbitrary `instructions` from the web app to `server.mjs`:** rejected because it expands prompt-injection surface and breaks the service trust boundary.
2. **Hash the full prompt including `Input data`:** rejected to avoid storing hashes of private learner passages in telemetry and to keep `assembledHash` stable across passages using the same configuration.
3. **Accept missing `prompt` confirmation on the client:** rejected because it allows silent downgrade to an outdated pilot container.

## Implemented Fix

- Created a single authoritative ESM registry: [`prompts/registry.mjs`](../../prompts/registry.mjs) (shared by app, worker, and Dockerized `/pilot/prompts/registry.mjs` via [`deploy/antigravity/Dockerfile`](../../deploy/antigravity/Dockerfile)).
- Separated two SHA-256 digests:
  - `templateHash`: task ID, version, `schemaKey`, wrapper lines, template files, and `systemLines`.
  - `assembledHash`: assembled instruction block plus serialized `outputSchema`, strictly excluding untrusted `Input data`.
- Updated [`deploy/antigravity/server.mjs`](../../deploy/antigravity/server.mjs) to export `createPilotHandler` (entrypoint guarded for offline HTTP testing), reject unknown tasks/versions/template hashes/schemas with HTTP `400` before calling `agy`, ignore caller `instructions`, and return `{ ...data, prompt: trace }`.
- Updated [`src/agents/pilot.ts`](../../src/agents/pilot.ts) to send `promptVersion`/`templateHash`, locally recompute and cross-verify `assembledHash`, and report per-attempt trace metadata through `onTrace` in [`src/domain/providers.ts`](../../src/domain/providers.ts) and [`src/agents/runtime.ts`](../../src/agents/runtime.ts) (fixing the concurrency race).
- Added additive nullable migration [`db/024_prompt_traceability.sql`](../../db/024_prompt_traceability.sql) for `vokai_agent_execution` (`prompt_task`, `prompt_version`, `prompt_template_hash`, `prompt_assembled_hash`), persisted via [`src/storage/agent-usage.ts`](../../src/storage/agent-usage.ts).
- Switched [`src/workflow/generate.ts`](../../src/workflow/generate.ts) to lazy prompt loading.

## Regression Tests

- [`tests/prompt-traceability.test.ts`](../../tests/prompt-traceability.test.ts) (6 tests): offline stubbed server route, version/template change produces new hashes, client discrepancy/missing rejection, simulated provider compatibility + lazy loading, `001..023 -> 024` upgrade preserving `NULL` historical rows, concurrent overlapping call isolation, and `assembledHash` mismatch rejection.
- [`tests/chapter-translation.test.ts`](../../tests/chapter-translation.test.ts) updated to assert against `PROMPT_TASKS` instead of source regexes.

## Limitations

- Local cross-verification of `assembledHash` guarantees agreement with the shared registry and schema; it is **not** hardware attestation of what the proprietary `agy` binary executes internally.
- Web/worker and the `antigravity` container must be deployed together so both carry `prompts/registry.mjs`.
- Token counters remain `unavailable` in the installed ACP transport.

## Reproduction Commands

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning --test tests/prompt-traceability.test.ts
```

## Multi-provider integration (D61)

The private Codex pilot from `main` initially carried a second copy of the task policies in `deploy/shared/learning-prompt.mjs`. The integration removed that copy. Both services now serve the route from [`deploy/shared/pilot-handler.mjs`](../../deploy/shared/pilot-handler.mjs), which assembles the prompt from [`prompts/registry.mjs`](../../prompts/registry.mjs), validates version and template hash, and returns the same `{ taskId, version, templateHash, assembledHash }` trace. [`src/agents/pilot.ts`](../../src/agents/pilot.ts) verifies that trace for either provider. [`tests/multi-provider.test.ts`](../../tests/multi-provider.test.ts) checks that both services send byte-identical prompts for the same request, and [`tests/multi-provider-selection.test.ts`](../../tests/multi-provider-selection.test.ts) checks provider selection, independent settings and per-attempt traces.
