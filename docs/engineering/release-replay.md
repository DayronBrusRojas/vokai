# Reproduce a passage-to-review session

Run from the repository root with Node 24 and npm. The release check used Node 24.11.1, npm 11.6.2 and a fresh lockfile install on Windows. Install development dependencies. No environment file or account is required.

```sh
npm ci
npm run demo
```

The Spanish CLI imports an original one-sentence passage, mines a candidate through the fixture provider, validates the combined reference response, checks the exact quote and UTF-16 target position, and stores the card. It reopens the deck, reveals the answer, resolves the selection with the bundled contextual dictionary, records a scripted **good** review and reopens the deck to verify the change. Expect **lantern → linterna**, dictionary gloss **farol, candelero**, and a **one-day** interval. IDs and review timestamps are generated per run.

The standalone command creates a fresh in-memory PGlite database, applies the repository migrations and uses the product’s generation, storage and scheduling functions. The database lives for the duration of the command. The replay uses the existing language-model interface with a fixed reference answer. Audio and image searches are disabled. Network fetches during generation are blocked. The CLI has no route, sign-in, usage logger or production activation switch and rejects `NODE_ENV=production`. Its output demonstrates data flow and storage behavior. Linguistic accuracy needs independently reviewed live results.

## Run the checks

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run eval:validate
npm run eval:offline
npm run eval:report
```

The [production packaging check](../../.github/workflows/prompt-packaging.yml) compiles the application routes that import the prompt registry. Run `npm run build` to exercise this regression locally. The default test suite runs `tests/*.test.ts`. The separate [historical reproductions](../../tests/repro/baseline-h01-h06.test.ts) assert symptoms observed on the original baseline.

The default eval commands write fresh synthetic results under ignored `evals/results/local/`. The reviewed examples are under [results/synthetic](../../evals/results/synthetic). The baseline fixture exercises 40 cases and leaves four candidates unpublished. The corpus labels include 31 AI-proposed, six source-verified and three pending review. Those are dataset properties. H03 and the real vocabulary prompt ablation remain open.

### Optional native PostgreSQL check

Install PostgreSQL server binaries and expose `initdb` and `pg_ctl` on PATH, or set `PG_BIN` to their directory. Use an OS account allowed to initialize a cluster (on Unix, a non-root user).

```sh
npm run test:postgres
```

The script creates a temporary UTF-8 cluster, generates a one-use SCRAM password, binds a random loopback port, verifies the server data directory and applies migrations 001–026. [`tests/migration-order.test.ts`](../../tests/migration-order.test.ts) checks that the production order, where `026_codex_agent.sql` ran before 024 and 025, yields the same schema. Two pool connections compete for work while another transaction locks the oldest job. Assertions check the skipped row, unique claim, expired lease takeover, saved plan, stale checkpoint rejection, preserved translation, and delayed append publication. The script stops its cluster and removes its own directory. Verified with PostgreSQL 17.9 on Windows. A running database service and Docker are unnecessary.

### Full application

The web app and worker use a UTF-8 PostgreSQL database, application authentication and the environment settings in [.env.example](../../.env.example). For an independently configured instance, `npm run migrate` applies outstanding migrations and seeds the [attributed dictionary](../../data/dictionary/ATTRIBUTION.md). The replay reads the bundled gzip through the dictionary store's file fallback. Docker is optional for host development. The Docker image uses FFmpeg to prepare the landing audio. Generated story clips are ignored in Git. Kokoro speech and local audiobook translation require their respective model assets for those features. The CLI replay needs none of those downloads. Deployment and real agent setup have separate [instructions](../DOKPLOY_DEPLOYMENT.md).

## Evidence matrix

| Engineering skill | Evidence | Path | Reproduction | Limit |
| --- | --- | --- | --- | --- |
| Domain and provider boundaries | A fixture adapter drives the product passage-to-review path | [Architecture](../ARCHITECTURE.md), [replay](../../scripts/demo/run.ts) | `npm run demo` | Scripted review in one process |
| Structured output validation (H01) | Conflicting IDs cannot cross-associate fields | [Association tests](../../tests/combined-association.test.ts) | `node --test tests/combined-association.test.ts` | Structural association |
| Grounded extraction (H02) | UTF-16 spans distinguish repeated forms | [Occurrence tests](../../tests/occurrence-identity.test.ts) | `node --test tests/occurrence-identity.test.ts` | Exact evidence cannot prove sense accuracy |
| Prompt provenance (H04) | Per-attempt hashes and service contract | [Trace tests](../../tests/prompt-traceability.test.ts) | `node --test tests/prompt-traceability.test.ts` | Simulated service |
| Bounded recovery (H05) | Only missing clips are retried, with a deadline and attempt cap | [Media tests](../../tests/media-recovery.test.ts) | `node --test tests/media-recovery.test.ts` | Mock media providers |
| Failure policy (H06) | Typed failures, pause, lease fencing and resume | [Error tests](../../tests/error-taxonomy.test.ts), [native check](../../scripts/test-postgres.ts) | `npm test`, `npm run test:postgres` | Process interruption modeled by lease expiry |
| Semantic evaluation (H03 open) | Corpus validation, rejection reasons and synthetic reports | [Vokai Evals](../../evals/README.md) | `npm run eval:validate`, `npm run eval:offline`, `npm run eval:report` | Live ablation pending |

## Operational boundaries

- Completed standalone decks with dated recoverable media become claimable when due. One active generation per owner takes precedence. New append jobs with pending media retain a checkpoint and wait for the earliest retry before publishing to the destination. Legacy partial decks can use **Reintentar multimedia pendiente**. Historical append jobs already copied to a destination have no automatic backfill.
- Busy, quota, external agent session and transient storage failures pause a deck. Release the busy agent, restore quota, reconnect the agent or restore database connectivity, then select **Reanudar**. The owner-scoped deck PATCH action `retry` requeues it. If storage is offline even the pause write may fail. Restart the worker after restoring storage so expired leases can be reclaimed.
- A terminal media checkpoint can mean available, intentionally omitted, permanently failed or exhausted. Consult the asset status to determine what the learner can play or see.
- Short classified passages use the same 20-character floor as pasted text. Unmarked web pages still undergo access, language and minimum-content heuristics. Native locking tests do not measure production throughput, external media latency or crashes between a media file write and its database checkpoint.

## Publication scope

The eval corpus records original CC0 provenance per item. Synthetic responses and the lantern replay are authored fixtures. Retain the bundled dictionary attribution and its CC BY-SA 4.0 terms. Keep private run outputs, ledgers, environment files, profiles, local databases, passages and generated audio out of the release. The evidence here covers the working-tree candidate. Recheck the same commands on the approved commit before tagging it.
