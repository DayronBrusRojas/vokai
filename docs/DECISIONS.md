# Decisions

| ID and date | Status | Context and decision | Alternatives and consequences |
| --- | --- | --- | --- |
| D01 · 2026-12-10 | Accepted | Use Lemavela and the `lemavela` repository slug. The name combines a term for a headword with a simple reading-related metaphor. | Shortlisted Lemafolio and Glosavela. The selected name is portable but needs a tagline to explain the product. Public checks are recorded in [Design](DESIGN.md). |
| D02 · 2026-12-10 | Accepted | Start with English for Spanish speakers, paste and supported public URLs, and a complete editable deck and study loop. | A four-format multilingual launch adds ingestion and QA work. PDF, EPUB and other language pairs have later slots. |
| D03 · 2026-12-10 | Accepted | Store contextual evidence and distinct senses. Label sourced and estimated fields individually. | A single dictionary entry per lemma is simpler but conflates meanings. This decision needs IDs, evidence and high-quality validation. |
| D04 · 2026-12-10 | Proposed | Use a TypeScript monolith, SQLite, one persistent worker and provider adapters. | Hosted DB and queues or a full-stack framework may suit hosting constraints. Validate the worker, durable writes and latency in Phase 1 before committing. |
| D05 · 2026-12-10 | Proposed | Use device speech for the demo and a simple versioned scheduler. | Generated speech files allow stable playback and media export. FSRS has a richer scheduling model. Check English voice availability before freezing the demo. |
| D06 · 2026-12-10 | Accepted | Keep noon Peru as an internal cutoff and use the official Mexico-time deadline for submission tracking. | Planning to the official cutoff leaves less time for publishing or upload incidents. See [Hackathon](HACKATHON.md). |
| D07 · 2026-12-10 | Accepted | Use only rights-cleared materials in the public demo and keep imported learner content out of the repo and logs. | Using a founder's original reading pages could recreate the story more literally but requires separate rights and access checks. |

## Pending

Framework and host, model and approved access, voice and speech fallback threshold, scheduler details, dataset licenses and versioning, exact cost and latency budget, demo fixture, Anki writer, publishing license and scope of Deska integration.
