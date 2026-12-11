# Cost and infrastructure

Phase 4's subscription experiments use each consenting account's own allowance. Any path that can use additional paid credits requires a separate decision. Connected accounts do not share credentials, quotas or entitlement across workspaces. [Plan eligibility](AGENT_AUTHENTICATION.md)

Maximum additional API spend remains USD 0. Phase 2 and Phase 3 use local Qwen inference (`llama.cpp`), founder-approved local Kokoro synthesis, public Wikimedia Commons / Wikipedia / Openverse search, and local UTF-8 PostgreSQL. The existing Oracle Cloud VPS with Dokploy remains the confirmed destination, pending VPS benchmarks. No new cloud services or paid billing were activated.

The downloaded Qwen Q4 model occupied approximately 2.50 GB, and `llama-server` showed about 5.14 GiB of working set on Windows with an 8,192-token context and one slot. Kokoro used about 92 MB of model cache and generated about 6.1 MB for 30 WAV files. Local CPU and RAM usage are recorded in [the benchmark](MULTIMEDIA.md). Mount media independently of deploys and limit the worker to one process initially. Provision persistent UTF-8 PostgreSQL storage through Dokploy and keep model calls and media private.

Current reasoning uses the connected account’s authorized allowance. Antigravity’s pilot disables use of additional Google AI credits. Kokoro and licensed image search remain independent.
