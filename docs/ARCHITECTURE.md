# Architecture

```mermaid
flowchart LR
  UI[Next.js Spanish UI] --> API[Session-scoped API]
  API --> DB[(PostgreSQL UTF-8)]
  DB --> W[Single leased worker]
  W --> RT[Agent runtime]
  RT --> LLM[Approved provider]
  W --> PH[CMUdict + Phonemizer IPA]
  W --> KO[Kokoro CPU + Spliced Phonemes]
  W --> IMG[Commons + Wikipedia + Openverse]
  W --> FS[(Durable media volume)]
  API --> FS
  Panel[deska/spike paused] -. Preserved outside critical path .-> W
```

Next.js validates requests and reports progressive job state. PostgreSQL locks a job and issues a lease. The worker checks the lease every five seconds and stores the selected passage and candidates as a generation plan. Valid linguistic cards become visible before images and audio. Each media queue persists its own completion marker. Clean shutdown returns leased work to the queue. Pausing revokes the lease and keeps checkpoints.

The founder's existing Oracle Cloud VPS and Dokploy are the deployment target. The Compose configuration separates web, worker, migrations and UTF-8 PostgreSQL and shares durable media storage. Keep a staging environment and run the VPS benchmark before public exposure. Connected accounts require the additional runtime isolation described separately. [Deployment](DOKPLOY_DEPLOYMENT.md) · [Agent security](AGENT_SECURITY.md)
## Source and media boundaries

URL creation first enqueues a session-scoped job in `vokai_document_analysis`. Migration `005_document_analysis.sql` supplies a recoverable lease and one active analysis per workspace. The same single worker handles extraction, document classification and vocabulary analysis. Confirmation references the analysis ID, uses a stable generation ID and reuses the selected excerpt and candidates. The analysis and confirmed generation share the workspace owner. The UI only submits candidate identifiers and settings at confirmation.

The extractor uses LinkeDOM for structural cleanup and Mozilla Readability when paragraph structure is sparse. The public fetcher validates HTTPS and DNS, connects using only the approved IP addresses for each hop while retaining TLS hostname verification, caps bytes and time, and enforces an optional allowlist on every hop. The document model receives bounded plain text blocks and can return only IDs and categories. JavaScript rendering would require an isolated, credential-free renderer with equivalent network controls for subresources. The current server reports that JavaScript is needed and offers paste.

The URL path (`src/workflow/source.ts` + `src/http/public-fetch.ts`) enforces SSRF-safe public HTTPS resolution (blocking `localhost`, RFC1918 private networks, loopback, link-local metadata `169.254.169.254`, non-443 ports, and disallowed redirects with DNS/IP validation) and parses bounded readable article text and title. Setting `VOKAI_STRICT_ARTICLE_HOSTS=1` restricts URLs strictly to `VOKAI_ARTICLE_HOSTS`; setting `VOKAI_DISABLE_URLS=1` restricts creation to pasted text. Imported passages and model output are untrusted data validated via Zod and exact UTF-16 slice alignment. Media downloads (`src/storage/media.ts`) enforce public HTTPS + magic-byte validation (`JPEG`/`PNG`/`WebP`, max 2 MB) for both retrieved thumbnails and user uploads.

## Reasoning and study in Phase 4.2

The worker receives a verified workspace-scoped connected agent for document analysis and generation. Card field regeneration resolves the same account, while phonetic regeneration remains deterministic. Previously configured text adapters and their settings endpoint are retired. Existing decks, cards, progress, media and review events retain their storage formats. Connected visual generation uses the independent capability boundary. The current pilot exposes text, while verified reusable image search and manual uploads remain available.
