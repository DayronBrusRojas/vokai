# Project context

The founder learned English from Korean web novels translated into English. Preparing a study card for each unfamiliar expression required identifying its exact sense, preserving the source sentence, translating it, writing examples, finding visuals and pronunciation, and assembling the card. A chapter could involve repeating this work one hundred times.

Vokai prepares a contextual multimedia deck from reading a learner chooses. The MVP serves Spanish-speaking English learners, initially A2–B2. The interface is in Spanish. Study preserves evidence and distinguishes different senses, estimated labels and missing lexical data. The founder approved Vokai in Phase 2.

## Confirmed architecture

Vokai is a standalone Next.js and TypeScript web app with UTF-8 PostgreSQL, a background generation worker, founder-approved Kokoro local speech (`en-US` and `en-GB`), CMUdict + IPA phonetics, hybrid conceptual image retrieval (Wikimedia Commons, Wikipedia PageImages, Openverse and user uploads), and a four-rating study scheduler. The founder's existing Oracle Cloud VPS with Dokku remains the deployment destination, pending a VPS resource benchmark. Deska integration (`deska/spike`) is paused from the critical path in Phase 3 without deleting the prototype. Additional API spend is USD 0.

The app supports local `llama.cpp` (`Qwen3-4B-Instruct-2507`), Gemini Developer API (free tier without billing, including optional visual suitability verification), and OpenRouter strictly scoped to `:free` / `openrouter/free` models. URL extraction enforces SSRF-safe public HTTPS boundaries with optional strict host allowlists.

- [Architecture](docs/ARCHITECTURE.md), [thread-safe workflow](docs/WORKFLOW.md) and [decisions](docs/DECISIONS.md)
- [Requirements](docs/REQUIREMENTS.md), [roadmap](docs/ROADMAP.md) and [Deskathon](docs/HACKATHON.md)
- [AI providers](docs/AI_PROVIDERS.md), [multimedia](docs/MULTIMEDIA.md), and [Deska](docs/DESKA_INTEGRATION.md)
