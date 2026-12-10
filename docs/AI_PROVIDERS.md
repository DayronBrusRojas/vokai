# Authorized AI providers

Vokai runs a local llama.cpp HTTP server through its [OpenAI-compatible web server API](https://github.com/ggml-org/llama.cpp/tree/master/tools/server). The adapter submits structured JSON Schema for vocabulary mining, English contextual enrichment, and a distinct Spanish translation pass, validates the result with Zod, and keeps provider selection separate from deck logic. The browser can check the active connection, model and capabilities. The deployment operator configures the endpoint and model alias. Additional provider connection and credential management can be added here once providers are enabled. The local route has no API key and makes no metered calls.

| Candidate | Decision |
| --- | --- |
| llama.cpp | Phase 2 integration. Qwen3-4B-Instruct-2507 Q4_K_M is accessed through an operator-controlled endpoint. Keep it private and bounded to one initial worker. |
| [Gemini Developer API](https://ai.google.dev/gemini-api/docs/pricing) | Possible developer-key adapter on a project with an eligible free model and confirmed quotas. The Gemini consumer subscription does not establish API eligibility. |
| [OpenRouter free models](https://openrouter.ai/collections/free-models/) | Possible when a particular route is expressly free and can stop at quota. |
| [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) | Possible with confirmed model and account eligibility. No Cloudflare service was configured. |
| [OpenAI Codex authentication](https://developers.openai.com/codex/auth/) | Separate official product surface. Existing plan usage requires applicable eligibility and explicit grants. Ordinary API billing remains separate. |
| [Deska agent tasks](DESKA_INTEGRATION.md) | Complementary desktop integration. A user can authorize a deck request to an existing task through the panel. This does not give the web app access to those credentials. |

Operator variables are `VOKAI_PROVIDER=llama.cpp`, `VOKAI_LLM_URL`, and `VOKAI_LLM_MODEL`. The endpoint must match the installed model alias. Configure a free remote adapter only after verifying official access, account eligibility and current data-use terms. The application does not scrape chat UIs or read agent credential stores.
