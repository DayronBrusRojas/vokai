# Cost and infrastructure

Maximum additional API spend remains USD 0. Phase 2 used local Qwen inference, local Kokoro synthesis, public Wikimedia search, and local PostgreSQL. The existing Oracle Cloud VPS with Dokku is the confirmed destination. Keep the hosted app, worker and database on that platform. Reserve placement of the model and TTS until the VPS measurements are available. No new cloud services or paid billing were activated.

The downloaded Qwen Q4 model occupied approximately 2.50 GB, and llama-server showed about 5.14 GiB of working set on Windows with an 8,192-token context and one slot. That observation is separate from the Kokoro process measurement and does not yet establish VPS fitness. Kokoro used about 92 MB of model cache and generated about 6.1 MB for 30 WAV files. Local CPU and RAM usage are recorded in [the benchmark](MULTIMEDIA.md). Mount media independently of deploys and limit the worker to one process initially. Provision persistent PostgreSQL storage through Dokku and keep model calls and media private.

External free-tier APIs remain potential adapters. Verify billing mode, model-specific eligibility, provider terms and quotas before enabling any. The app currently selects the local provider without a metered fallback.
