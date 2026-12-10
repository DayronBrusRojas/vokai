# Architecture

```mermaid
flowchart LR
  UI[Next.js Spanish UI] --> API[Session-scoped API]
  API --> DB[(PostgreSQL)]
  DB --> W[Single leased worker]
  W --> LL[llama.cpp structured generation]
  W --> KO[Kokoro CPU]
  W --> WC[Wikimedia Commons]
  W --> FS[(Durable media volume)]
  API --> FS
  Panel[Optional Deska panel] -. Independent task handoff .-> Agent[Authorized Deska task]
```

Next.js validates requests and reports job state. One worker claims queued jobs through PostgreSQL row locking and a lease. It renews the lease, updates actual stages, and publishes the final card array atomically. A lost worker can replay generation after lease expiry. Audio and thumbnails reuse files by cache keys. Session-scoped reads, revision-checked edits, and idempotent review events use PostgreSQL. Review writes lock the deck and update the event and due state in one transaction.

The initial deployment is the founder's existing Oracle Cloud VPS and Dokku. Keep web and worker on the same host, and use an independently installed PostgreSQL service. Oracle Database is a separate engine. Use a private endpoint for llama.cpp and benchmark Kokoro on the actual VPS before choosing production placement.

## Dokku preparation

The [Procfile](../Procfile) declares web and worker processes. [app.json](../app.json) runs idempotent SQL migrations at predeploy. The VPS operator links PostgreSQL so both processes receive `DATABASE_URL`, mounts a durable writable directory for `APP_DATA_DIR`, configures `VOKAI_LLM_URL` and `VOKAI_LLM_MODEL`, and scales web and worker to one each. Set `VOKAI_SECURE_COOKIE=1` behind TLS. Keep the model endpoint private and the study app access-restricted for a demo. The anonymous workspace cookie scopes deck access without a login UI. Provisioning, resource placement and multi-user operating limits should be verified before public deployment. No VPS commands were run in Phase 2. [Dokku deployment](https://dokku.com/docs/deployment/application-deployment/)

## Source and media boundaries

The URL path accepts operator-approved public HTTPS hostnames, no redirects, with bounded download and extraction. Keep the list to vetted hosts and do not add internal or user-controlled domains. Imported passages and model output are data. The worker computes evidence from source slices before accepting cards. Wikimedia asset downloads are restricted to Wikimedia thumbnail/upload hosts and expected media types. Media reads require a reference in an owned deck. Require the vocabulary noun in the proposed query and in the candidate title, along with matching query terms. This catches unrelated subjects but cannot establish visual or sense accuracy from pixels. A failed match leaves the card without an image.
