# Architecture

```mermaid
flowchart LR
  UI[Next.js Spanish UI] --> API[Session-scoped API]
  API --> DB[(PostgreSQL UTF-8)]
  DB --> W[Single leased worker]
  W --> LLM[llama.cpp / Gemini / OpenRouter]
  W --> PH[CMUdict + Phonemizer IPA]
  W --> KO[Kokoro CPU + Spliced Phonemes]
  W --> IMG[Commons + Wikipedia + Openverse]
  W --> FS[(Durable media volume)]
  API --> FS
  Panel[deska/spike paused] -. Preserved outside critical path .-> W
```

Next.js validates requests and reports progressive job state. One worker claims queued jobs through PostgreSQL row locking and a lease, renews the lease every 25 s, updates real stage metrics (`extracting`, `mining`, `enriching`, `translating`, `phonetics`, `images`, `audio`), and publishes cards progressively in small batches starting at 2 cards to reduce time to first card (TTFC). Failed or interrupted jobs retain already validated cards on `retry`. Session-scoped reads, card reordering/deletion, image uploads, field regeneration, and idempotent review events use PostgreSQL. Local PostgreSQL must run with UTF-8 encoding (`vokai` DB) to persist Unicode IPA glyphs.

The initial deployment remains the founder's existing Oracle Cloud VPS and Dokku. Keep web and worker on the same host, use an independently installed UTF-8 PostgreSQL service, keep `APP_DATA_DIR` durable for Kokoro weights, media assets and `provider-config.json`, and run the VPS benchmark before public exposure. Deska integration (`deska/spike`) is preserved but paused from the Phase 3 critical path.

## Dokku preparation

The [Procfile](../Procfile) declares web and worker processes. [app.json](../app.json) runs idempotent SQL migrations at predeploy (verifying UTF-8 encoding). The VPS operator links PostgreSQL so both processes receive `DATABASE_URL`, mounts a durable writable directory for `APP_DATA_DIR`, configures provider variables (`VOKAI_PROVIDER`, `VOKAI_LLM_URL`, `VOKAI_LLM_MODEL`, or free-tier keys), and scales web and worker to one each. Set `VOKAI_SECURE_COOKIE=1` behind TLS. Add `VOKAI_LOCK_PROVIDER_CONFIG=1` if browser provider changes should be disabled on a shared deployment.

## Source and media boundaries

URL creation first enqueues a session-scoped job in `vokai_document_analysis`. Migration `005_document_analysis.sql` supplies a recoverable lease and one active analysis per workspace. The same single worker handles extraction, document classification and vocabulary analysis. Confirmation references the analysis ID, uses a stable generation ID and reuses the selected excerpt and candidates. The analysis and confirmed generation share the workspace owner. The UI only submits candidate identifiers and settings at confirmation.

The extractor uses LinkeDOM for structural cleanup and Mozilla Readability when paragraph structure is sparse. The public fetcher validates HTTPS and DNS, connects using only the approved IP addresses for each hop while retaining TLS hostname verification, caps bytes and time, and enforces an optional allowlist on every hop. The document model receives bounded plain text blocks and can return only IDs and categories. JavaScript rendering would require an isolated, credential-free renderer with equivalent network controls for subresources. The current server reports that JavaScript is needed and offers paste.

The URL path (`src/workflow/source.ts` + `src/http/public-fetch.ts`) enforces SSRF-safe public HTTPS resolution (blocking `localhost`, RFC1918 private networks, loopback, link-local metadata `169.254.169.254`, non-443 ports, and disallowed redirects with DNS/IP validation) and parses bounded readable article text and title. Setting `VOKAI_STRICT_ARTICLE_HOSTS=1` restricts URLs strictly to `VOKAI_ARTICLE_HOSTS`; setting `VOKAI_DISABLE_URLS=1` restricts creation to pasted text. Imported passages and model output are untrusted data validated via Zod and exact UTF-16 slice alignment. Media downloads (`src/storage/media.ts`) enforce public HTTPS + magic-byte validation (`JPEG`/`PNG`/`WebP`, max 2 MB) for both retrieved thumbnails and user uploads.
