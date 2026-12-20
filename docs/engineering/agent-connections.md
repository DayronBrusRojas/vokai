# Agent connections, routing and job snapshots

2026-12-19 · Merged in `7846bd4` (PR #2) · Commits `d6f6ec7`, `155b648`, `d377a90` · Migration [`028_agent_connections.sql`](../../db/028_agent_connections.sql)

**Verified with PGlite, isolated PostgreSQL 17 and Chromium against simulated agent services. No real provider session, quota or inference was used.**

## Original reproduction

The [connection audit](reader-audit/connections.md) reproduced the following against `69a9c57`:

| Symptom | Cause |
| --- | --- |
| A second Codex row failed with `23505`, both for the same owner and for another owner | `vokai_agent_pilot` used `PRIMARY KEY (provider)`, so the provider was the identity |
| Two rows could both be primary | Only `CHECK (NOT primary_agent OR attached)` existed |
| A resumed deck job could run on another account | [`activePilotService`](../../src/agents/pilot.ts) chose again on every claim |
| History stored `account_id = 'isolated-profile'` | No connection identity existed to record |
| Settings showed one mode, while several reader tasks forced `fast` | Fixed earlier in `c1e503c`. Per-task routing remained missing |
| A Codex status failure appeared as a disabled service, and an Antigravity failure failed the whole GET | The route combined both services in one `Promise.all` |
| `GET /login` returning `null` raised `bad_gateway` | `pilotCall` rejected any non-object JSON body. Found while writing the manager tests |

## Architecture

```mermaid
flowchart LR
  UI[Agent Manager<br/>src/modules/agent-connections/components] -->|/api/agents| API[route.ts]
  API --> M[management.service.ts]
  Worker[scripts/worker.ts] --> P[pilotLanguageModel]
  Routes[Reader and deck routes] --> P
  P --> R[routing.service.ts<br/>resolveRoute]
  M --> Repo[(vokai_agent_pilot<br/>vokai_agent_task_route<br/>vokai_deck snapshot)]
  R --> Repo
  R --> Pol[policy.ts<br/>chooseRoute]
  P -->|Bearer token, /learn| H[Shared handler<br/>deploy/shared/pilot-handler.mjs]
  H --> A[Antigravity ACP]
  H --> C[Codex CLI]
  H --> CC[Claude Code CLI]
```

- **Identity.** Each connection has a UUID and an opaque `profile_ref`. The reference is unique across owners because a profile is one credential volume. Built-in references equal the provider (`antigravity`, `codex`, `claude`). An operator can declare more isolated services in `VOKAI_AGENT_PROFILES=ref=provider@http://service:port`. Each declared profile needs its own container and volume. Users never supply endpoints, paths or tokens.
- **Routing.** [`chooseRoute`](../../src/modules/agent-connections/policy.ts) is pure. It considers only *ready* connections: attached, verified, enabled in Vokai and served by this installation. The order is job snapshot, then task route, then primary, then `priority`. Operations map to three tasks: `generation` (decks, analysis, imports), `reader` (lookups, fragments, preparation, prefetch) and `translation` (chapter and paragraph).
- **Snapshot.** Deck routes pin the route when they queue a job. Otherwise the first worker claim pins it. The snapshot is written once (`agent_connection_id IS NULL` guard). A resumed job uses the pinned connection, mode and model. If that connection is no longer ready, the job pauses as `session`; a reading job with a prepared plan continues without the agent. It never moves to another account. A manual resume is the explicit change. [`refreshPinOnResume`](../../src/modules/agent-connections/services/routing.service.ts) keeps a ready pin and releases one that is gone.
- **No quota rotation.** Every candidate runs on an existing plan (`billingMode: "existing-plan"`). A quota failure pauses the work as before. Vokai does not pick another connection to continue that attempt.
- **Execution history.** `vokai_agent_execution.account_id` now stores the connection UUID. New columns hold `requested_mode`, `requested_model`, `route_reason`, `reported_effort` and `harness_version`. Token columns are filled only when the service reports counters. `token_source` becomes `provider` in that case and stays `unavailable` otherwise.

## Migration and compatibility

`028` adds columns and changes keys in place:

1. Backfill `profile_ref = provider`. Existing sessions and volumes keep working. No credential moves.
2. Replace the provider primary key with `id`. Add `UNIQUE (profile_ref)` and `UNIQUE (id, owner_id)`.
3. Set `priority` to 10 for Antigravity and 20 for the others, matching the previous fallback order.
4. Clear duplicate primaries, keeping the one the previous selector preferred (Antigravity first), then create `vokai_agent_pilot_one_primary`.
5. Add `vokai_agent_task_route` with a composite foreign key `(connection_id, owner_id)`. A route cannot point at another owner's connection.
6. Add nullable snapshot columns to `vokai_deck`. Jobs queued before the migration are pinned on their next claim.

Setting the primary connection now takes two statements. A single swapping `UPDATE` can trip the non-deferrable unique index row by row. The functions `getPilotAccount`, `claimPilot`, `checkPilot`, `choosePrimaryPilot`, `activePilotService` and `pilotLanguageModel` keep their signatures and delegate to the module.

## Alternatives considered

| Option | Decision |
| --- | --- |
| Add rows per provider without a profile reference | Rejected. Two rows would address the same process and session |
| Rotate to another connection after `quota` | Rejected. That works around provider limits |
| Re-resolve on every claim, as before | Rejected. A resume could change account, model or mode silently |
| Replace `primary_agent` with order only | Deferred. The flag is still meaningful to the owner, so primary ranks above order |
| Introduce an ORM for the new tables | Rejected. The repository uses `pg` and numbered SQL. An ORM would not improve isolation |

## Tests

| Test | Covers |
| --- | --- |
| [agent-connections.test.ts](../../tests/agent-connections.test.ts) | Migrating a pre-028 database with two primaries and existing sessions. Profile ownership across owners. Extra isolated profile. Order, primary, task route and foreign key. Pin on queue, resume after primary change, disabled pin pausing, release on resume. Pure policy |
| [agent-manager.test.ts](../../tests/agent-manager.test.ts) | Codex device connection, Claude refused until the operator signs in, owner isolation of actions and routes, model validation, quota unsupported, disable and disconnect, unreachable service isolated to its connection |
| [claude-agent.test.ts](../../tests/claude-agent.test.ts) | Route, effort, harness version and tokens persisted on an execution row |
| [multi-provider-selection.test.ts](../../tests/multi-provider-selection.test.ts) | The previous end-to-end selection test, updated for `profile_ref` |
| [migration-order.test.ts](../../tests/migration-order.test.ts) | Production order still yields the fresh-install schema with 028 |

**Browser check.** The isolated run used PostgreSQL 17 (`28` migrations), `next dev`, a test owner and three simulated agent services, all from a scratch directory outside the repository. In Chromium:

1. Codex device flow showed the simulated code and attached itself on confirmation.
2. Claude was refused with the operator command, then accepted after the simulated operator sign-in.
3. The Antigravity one-time-code flow attached the connection.
4. Reorder, primary, the Claude model (`Opus`), the reader route (`Antigravity`, advanced) and disabling Claude each updated the routing summary and *Sentido en contexto*.
5. Simulated Antigravity quota showed `62 % restante` with a reset date, and «No disponible» for the weekly window. Codex and Claude showed «Uso restante y renovación · No disponible».
6. After a reload the order, primary flag, model, disabled state and task route persisted.
7. At 390 CSS px nothing overflowed. Card headers rearranged and task routes stacked.

Deska does not type into password or one-time-code fields. The session cookie came from Vokai's own `signIn`, and the simulated code was submitted through the form.

## Limitations

- No real Antigravity, Codex or Claude session was exercised by these tests.
- Extra profiles require operator work: an additional container, volume and `VOKAI_AGENT_PROFILES` entry. The bundled Compose file declares one profile per provider.
- Codex and Claude Code expose no remaining-quota interface through their CLIs. The manager shows «No disponible» instead of inferring one.
- Analyses, lookups and prefetch are not pinned; they are short and routed per call. Deck jobs, including those created from a reading, are pinned.

## Explicit model selection (20 December 2026)

In Settings, use **Consultar modelos** on a verified connection. This performs an authenticated metadata lookup only on demand. Saving an explicit choice rechecks the same owner-bound profile. Empty, stale or malformed selections cannot become new overrides. Clearing a saved override remains possible during an outage.

Codex uses app-server model/list, omits hidden models and limits the picker to models advertising all three Vokai efforts. The runner passes --model to exec. The JSONL result does not independently confirm the backend model or effort. Antigravity uses the ACP model option on a new session, sets the model before effort and requires both current values to match an explicit choice before sending text. Claude Code has an interactive /model picker. Set VOKAI_CLAUDE_MODELS in the private pilot.env to a comma-separated subset verified with that profile, for example opus,sonnet after checking access. An empty list leaves the account default. Refresh this operator list on account changes. The CLI reports modelUsage, not effective effort. Older CLI effort fields reflected requested flags. Previously saved overrides and deck pins remain intact.
