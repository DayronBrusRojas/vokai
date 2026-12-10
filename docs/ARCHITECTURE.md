# Architecture

```mermaid
flowchart LR
  Intake[Standalone Next.js · Spanish UI] --> Contracts[Shared TypeScript contracts]
  Intake --> DB[(PostgreSQL)]
  DB --> Worker[Bounded worker · planned]
  Worker --> Contracts
  Worker --> AI[Authorized provider adapter]
  Worker --> Media[Local audio and licensed images]
  Panel[Deska-native panel] -->|User confirms Send to task| Task[Authorized task]
  Task -->|Structured MCP write| Panel
  Panel --> Local[(Deska storage and files)]
  Task -. same contract .-> Contracts
```

## Standalone mode

One Next.js App Router application and one eventual worker process, with domain contracts independent of both. A route validates input and creates a job. A long-lived worker on the same host as the demo claims a PostgreSQL job using transactional row locking, a lease and a checkpoint version. Keep provider requests bounded, resume after transient failure, and publish decks transactionally. Use an owner scope on job, card and asset access. No durable queue provider is required for the MVP.

The initial migration and `pg` adapter persist a card with JSONB and scalar identity fields. PGlite exercises the actual PostgreSQL engine locally, including close and reopen on disk. A standalone PostgreSQL server connection, migration runner, queue, URL ingestion and session handling remain to be integrated. Consider [local Windows PostgreSQL](https://www.postgresql.org/download/windows/) first. Docker is an option on a host where it is installed and available. Both were absent in the observed shell. [PGlite](https://pglite.dev/docs/) is an embedded development and test option. PostgreSQL is a different database engine from Oracle Database.

Store media in a private durable directory for the first local demo. A deployment needs persistent storage across restarts, an audio worker with enough RAM and disk, and a TLS PostgreSQL connection. Managed PostgreSQL and object storage are options once eligibility is verified. A free request-based Next.js host may run the UI, while long jobs still need a durable worker and storage.

## Deska-native mode

The desktop panel offers a typed request and waits for the user to approve the task handoff. The agent can use authorized tools inside the task, then deliver normalized vocab fields with a panel action. The panel uses SDK storage and bundled code. Its no-network sandbox cannot mount Next.js or connect to a database. Domain IDs and validation policy travel through the message, while UI and storage adapters remain separate. The prototype accepts paste and uses a narrower action schema. See [integration](DESKA_INTEGRATION.md).

## Trust boundaries and cost

Only the orchestrator can choose a provider, budget or tool. Separate model instructions from passage data. URL ingestion must pin validated destinations, refuse private or reserved networks and enforce redirect, size and time limits. Require a rights-cleared input before public demonstrations. Escape text at render time, scope access, preserve provenance, and log timing and error codes without excerpts. See [providers](AI_PROVIDERS.md), [multimedia](MULTIMEDIA.md), and [costs](COST_MODEL.md).
