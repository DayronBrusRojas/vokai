# Release and deployment of the agent connections

2026-12-19 · Merge commit `7846bd4` (PR #2) · Previous production commit `69a9c57` · Branch build commit `8596ec2`

**Deployed to production without data loss. Migrations 027 and 028 were rehearsed on a restored copy of real data and on real ARM64 containers, then applied by an automatic Dokploy redeploy. No inference was triggered. Docker images were never built on the Windows development machine.**

## Environment

| Item | Value |
| --- | --- |
| Host | Oracle Cloud VPS, aarch64, 4 CPU, 23 GB RAM |
| Runtime | Docker 28.5.0, Dokploy Compose deployment |
| Local machine | Windows, no Docker engine. Nothing was built or run there |

## State before the merge

| Check | Result |
| --- | --- |
| Production commit | `69a9c57` |
| Applied migrations | 26 |
| Deck jobs not completed, errored, paused or cancelled | 0 |
| Running analyses, pending media recoveries | 0, 0 |
| Data | 1 owner, 3 sessions, 2 readings, 0 decks, 2015 agent executions, 62,409 dictionary entries |
| Connections | Antigravity attached and verified, not primary. Codex attached, verified and primary. Both in `fast` mode |

The merge window was safe because no job was in flight.

## Backup and restore (verified with a real container)

- A consistent `pg_dump` in custom format, 3.6 MB, was written on the host with `0600` permissions, outside the repository.
- It was restored into a throwaway `postgres:16-bookworm` container started with `--network none`.

| Table | Rows in the restored copy |
| --- | --- |
| `vokai_migration` | 26 |
| `vokai_owner` | 1 |
| `vokai_session` | 3 |
| `vokai_agent_pilot` | 2 |
| `vokai_reading` | 2 |
| `vokai_deck` | 0 |
| `vokai_agent_execution` | 2015 |
| `vokai_dictionary_entry` | 62409 |

All counts matched production.

## Migration compatibility (verified on the restored copy)

Migrations `027_shared_preferences.sql` and `028_agent_connections.sql` were applied to the restored copy.

- Both connections stayed attached and verified. Codex stayed primary. Mode and name were kept.
- `profile_ref` equals the provider. Priority is 10 for Antigravity and 20 for Codex. `enabled` is true. Ids were assigned.
- Session rows were identical by md5 over digest, owner and expiry.
- All 2015 execution rows were kept.
- `vokai_deck` gained `agent_connection_id`, `agent_reasoning_mode`, `agent_model` and `agent_route_reason`.

## ARM64 builds (verified, native on the VPS)

Built from `8596ec2` in a separate clone with test tags. Running services were not affected.

| Image | Build time | Architecture |
| --- | --- | --- |
| app (web, worker and migrate share it) | 186 s | arm64 |
| antigravity | 17 s | arm64 |
| codex | 16 s | arm64 |
| claude | 14 s | arm64 |

## Container checks (verified, isolated network)

Run on an isolated internal Docker network with a temporary PostgreSQL 16.

| Area | Result |
| --- | --- |
| Migrate | Applied 027 and 028, seeded 62,409 dictionary entries, 28 migrations in total |
| Web | `/api/health` 200 |
| Worker | Heartbeat fresh (about 3 s) |
| Agent hardening | `cap_drop ALL`, `no-new-privileges`, read-only root, tmpfs `/tmp` and `~/.cache`, uid 1000 |
| CLI versions | Antigravity 1.6.0, Codex 0.177.3, Claude Code 2.1.318 |
| Prompt registry | Present under `/pilot/prompts`, 11 entries for Codex and Claude |
| Volumes | Profile volumes writable, root filesystem not writable |
| Secrets | No `ANTHROPIC_API_KEY` in the Claude container |
| Without a session | `/check` returns 401 `session` for all three. `/activity` returns 200. Claude `/login/start` returns 404 by design |

The real Claude CLI ran with Vokai's flags: `-p --output-format json --tools "" --strict-mcp-config --disable-slash-commands --safe-mode --no-session-persistence --permission-mode dontAsk --effort low`.

- It accepted every flag.
- It answered `type: result`, `subtype: success`, `is_error: true`, result «Not logged in · Please run /login», zero usage.
- The adapter classifies this as `session`. A regression test was added in `tests/claude-agent.test.ts`.

## Merge and production rollout

- GitHub Actions "Production prompt packaging" (npm ci, typecheck, build) passed on PR #2.
- PR #2 was merged as `7846bd4` with a merge commit.
- Dokploy redeployed automatically.

| Check after deploy | Result |
| --- | --- |
| `migrate` | Exited 0, applied 027 and 028 |
| `vokai_migration` | 28 rows |
| web, worker | Healthy, no errors in logs |
| Antigravity, Codex services | `/activity` 200 |
| Connections | Preserved. Codex still primary, priorities 10 and 20 |
| Data | 1 owner, 3 sessions, 2 readings, 2015 executions, 62,409 dictionary entries |
| Public smoke | `/api/health` 200. `/aprender` without session 303 to `/login`. `/api/agents` without session 401 |
| Owner's browser session | Agent Manager listed both connections with Codex primary. Routing summary showed decks and reader on Codex. Codex quota read «No disponible». «Sentido en contexto» named Codex in fast mode |

No inference was triggered in any of these checks.

## Claude Code service

It sits behind the Compose profile `claude`. `VOKAI_CLAUDE_PILOT_URL` defaults to empty. The merge did not start it in production.

## Recovery strategy

**Forward fix is preferred.**

A code rollback to `69a9c57` after 028 is only partly compatible:

- Reading existing connections works.
- Claiming a new connection fails, because `profile_ref` is `NOT NULL`.
- The old single-statement primary swap can trip the new unique primary index.

A full restore from the verified dump is destructive. It needs the founder's explicit authorization.

## Verified versus not verified

| Claim | Status |
| --- | --- |
| Backup restores with identical counts | Verified, real container |
| 027 and 028 keep real data | Verified, restored copy |
| ARM64 images build and run hardened | Verified, native on the VPS |
| Production rollout preserved data | Verified after deploy |
| Docker build on the Windows machine | Not verified, no engine there |
| Rollback to `69a9c57` | Analysed from the schema, not executed |
| Live inference, Claude login, Codex quota | Not exercised |
