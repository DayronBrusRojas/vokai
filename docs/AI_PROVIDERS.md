# Authorized AI providers

Vokai uses a server-side provider registry (`src/providers/registry.ts` + `src/storage/settings.ts`) decoupled from domain logic. Supported routes operate within USD 0 additional API budget, never use unofficial web scraping or browser session cookies, and never activate paid billing automatically. Settings persist locally in `APP_DATA_DIR/provider-config.json` (gitignored), returning only masked API key hints to the browser (`VOKAI_LOCK_PROVIDER_CONFIG=1` disables runtime edits from **Ajustes**).

| Provider | Role & Capabilities | Free-tier / Local Guarantee |
| --- | --- | --- |
| `llama.cpp` (Local) | Structured JSON Schema via OpenAI-compatible `/v1/chat/completions`. Default local model: `Qwen3-4B-Instruct-2507-Q4_K_M` (`qwen3-4b-q4`). | 100% local, zero API key, private passages. |
| Gemini Developer API (`gemini`) | Official Google AI Studio REST API with JSON Schema output (`responseJsonSchema`, stripping unsupported `$schema`) + multimodal `VisionProvider` check (`assess` thumbnails for conceptual fit). Tested adapter logic; **live remote test pending user API key**. | Free-tier quota without billing attached (`gemini-2.5-flash`, `gemini-2.5-flash-lite`). Explains quota/429 and key errors clearly. |
| OpenRouter (`openrouter`) | Official OpenRouter OpenAI-compatible API strictly restricted by `isGuaranteedFreeOpenRouterModel`: accepts only `openrouter/free` or `:free` models and refreshes `:free` models live. **Live remote test pending user API key**. | Rejects any paid/non-`:free` model ID before sending a request. |
| Independent visual generators (`src/providers/image-gen.ts`) | Separate `ImageGenerationProvider` supporting `local-http` (SD WebUI / OpenAI-images local server via `VOKAI_IMAGE_GEN_URL`), `cloudflare-workers-ai` (`CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` free daily quota), and `huggingface-free` (`HUGGINGFACE_API_KEY`). Disabled (`none`) by default. | Strictly decoupled from LLM text plans; zero implicit billing; stops cleanly at 402/429 quota limits. |
| Optional stock image search (`src/providers/pexels.ts`, `pixabay.ts`) | Licensed `SEARCH` extensions for concrete objects/illustrations (`PEXELS_API_KEY`, `PIXABAY_API_KEY`), paired with keyless `Wikimedia Commons`, `Wikipedia`, and `Openverse`. | Optional keys without payment; keyless sources always enabled. |
| [Deska agent tasks](DESKA_INTEGRATION.md) | Paused from Phase 3 critical path (`deska/spike` preserved). | — |

## Obtaining and configuring free API keys (no secrets in Git)

- **Local `llama.cpp` (no key required)**:
  1. Run `llama-server -m data/local/llm/Qwen_Qwen3-4B-Instruct-2507-Q4_K_M.gguf --host 127.0.0.1 --port 8081 --alias qwen3-4b-q4 -c 8192 -np 1`.
  2. Set `VOKAI_LLM_URL` and `VOKAI_LLM_MODEL` in `.env.local` (or confirm directly in **Ajustes** -> **Probar conexión**; verified locally at 24 ms).
- **Gemini Developer API (free tier)**:
  1. Open [Google AI Studio](https://aistudio.google.com/apikey), sign in with your Google account, and generate an API key on a project **without paid billing linked**.
  2. Paste the key in **Ajustes -> Gemini Developer API -> Clave API**, click **Activar proveedor y comprobar**, OR set `GEMINI_API_KEY` + `GEMINI_MODEL=gemini-2.5-flash` in `.env.local` (never commit `.env.local`).
- **OpenRouter (`:free` strict)**:
  1. Open [OpenRouter Keys](https://openrouter.ai/keys), sign in, and create a free API key (zero credit card needed for `:free` models).
  2. Paste the key in **Ajustes -> OpenRouter (:free) -> Clave API**, pick `openrouter/free` or any `:free` model, and click **Activar proveedor y comprobar**, OR set `OPENROUTER_API_KEY` + `OPENROUTER_MODEL=openrouter/free` in `.env.local`.

## Honest status note

`llama.cpp` (`qwen3-4b-q4`) is live-verified end-to-end (Ajustes health check + chapter generation). Gemini and OpenRouter request builders, `:free` guardrails, schema sanitization, quota/auth error mapping, and `VisionProvider` parsing are implemented and unit-tested (`tests/phase3.test.ts`), while live remote HTTP calls remain **pending** a user-supplied `GEMINI_API_KEY` or `OPENROUTER_API_KEY`.
