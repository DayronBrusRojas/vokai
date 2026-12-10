# Project context

The founder learned English from Korean web novels translated into English. Preparing a study card for each unfamiliar expression required identifying its exact sense, preserving the source sentence, translating it, writing examples, finding visuals and pronunciation, and assembling the card. A chapter could involve repeating this work one hundred times.

Vokai prepares a contextual multimedia deck from reading a learner chooses. The MVP serves Spanish-speaking English learners, initially A2–B2. The interface is in Spanish. Study preserves evidence and distinguishes different senses, estimated labels and missing lexical data. The founder approved Vokai in Phase 2.

## Confirmed architecture

Vokai is a standalone Next.js and TypeScript web app with PostgreSQL, a generation worker, Kokoro as the first speech option, Wikimedia retrieval, and a simple four-rating scheduler. The founder's existing Oracle Cloud VPS with Dokku is the deployment destination, subject to a resource benchmark. Deska is complementary. Additional API spend is USD 0.

The implemented provider is local llama.cpp using a replaceable adapter. URL extraction is scoped to configured public HTTPS hosts. Later work covers general URL extraction, media regeneration, additional providers, imports and Anki export.

- [Architecture](docs/ARCHITECTURE.md), [thread-safe workflow](docs/WORKFLOW.md) and [decisions](docs/DECISIONS.md)
- [Requirements](docs/REQUIREMENTS.md), [roadmap](docs/ROADMAP.md) and [Deskathon](docs/HACKATHON.md)
- [AI providers](docs/AI_PROVIDERS.md), [multimedia](docs/MULTIMEDIA.md), and [Deska](docs/DESKA_INTEGRATION.md)
