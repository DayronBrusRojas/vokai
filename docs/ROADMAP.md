# Roadmap

| Phase | Outcome |
| --- | --- |
| 0 | Repository, initial product context, and public documentation. |
| 1 | Validate technology with agent JSON, Kokoro WAVs, licensed visual retrieval, an isolated Deska protocol and a PostgreSQL disk round trip. Set up Next.js, contracts, migrations, prompts and tests. |
| 2 | Wire pasted text → authorized language provider → validated card → persisted PostgreSQL lookup. Bring up a native test server and verify the `pg` adapter. |
| 3 | Add bounded public URL extraction, language/sense QA, permission and retry handling. |
| 4 | Wire local speech and visual retrieval. Verify contextual pronunciations by listening, cache assets and support manual replacement. |
| 5 | Assemble editable decks, add organization, and preserve manual overrides. |
| 6 | Connect the Spanish review loop with the simple scheduler. |
| 7 | Validate the installed Deska panel as early as the host allows. Add Anki export only after the main loop is stable. |
| 8 | Rehearse, record and deliver the demo. Keep PDF, EPUB and extended analytics out of the critical path. |

Critical path: Phase 2 vertical slice → URL ingestion → audio and imagery QA → edit and reopen → review → rehearse and publish. Retain the December 12 noon Peru internal cutoff and a 60-minute delivery buffer. See [Deskathon](HACKATHON.md).
