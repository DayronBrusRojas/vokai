# Vokai

**Read. Learn. Remember.**

**Convierte lo que lees en lo que aprendes.**

Vokai es una aplicación web de Deskathon para hispanohablantes que aprenden inglés. Convierte un fragmento o URL pública HTTPS en un mazo editable con significado contextual, citas exactas, ejemplos, fonética IPA (`CMUdict` para `en-US` y estimación diferenciada para `en-GB`), voz local aprobada (`Kokoro` en cuatro voces US/UK) e imágenes conceptuales híbridas (`Wikimedia Commons`, `Wikipedia` y `Openverse` o subida propia).

## Ejecutar localmente

1. Instala Node.js 24 y ejecuta `npm ci`. Copia `.env.example` a `.env.local`.
2. Configura `DATABASE_URL` hacia una base PostgreSQL con codificación **UTF-8** (`ENCODING 'UTF8'`, necesaria para persistir símbolos IPA) y ejecuta `npm run migrate`.
3. Descarga [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) y [Qwen3-4B-Instruct-2507 Q4_K_M GGUF](https://huggingface.co/bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF). Ejecuta `llama-server -m ruta-al-modelo.gguf --alias qwen3-4b-q4 --host 127.0.0.1 --port 8081 -c 8192 -np 1`. Como alternativa gratuita externa con clave propia, **Ajustes** permite configurar **Gemini Developer API** (cuota gratuita sin facturación) u **OpenRouter** (`openrouter/free` / modelos `:free`) sin guardar secretos en Git.
4. En terminales separadas ejecuta `npm run worker` y `npm run dev`. Abre `localhost:3000`. Kokoro descarga su modelo la primera vez y conserva el caché en `APP_DATA_DIR/kokoro`.

La creación parte de texto pegado o URL HTTPS pública validada contra SSRF (con `VOKAI_STRICT_ARTICLE_HOSTS=1` para restringir dominios si el operador lo requiere). Admite de 1 a 12 tarjetas por solicitud con publicación progresiva, editor completo por campo y estudio tipo flashcards con atajos de teclado (`Espacio` o `Enter`, `1`–`4`, `R`, `E`, `Esc`).

Desde **Mazos** puedes crear una colección vacía, añadir tarjetas a mano o generar material para un mazo nuevo o existente. El calendario y las rachas usan los repasos guardados en PostgreSQL. Aplica las migraciones antes de abrir la versión nueva.

Para comprobar el repositorio ejecuta `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`. `/api/health` comprueba el proceso web. Scripts de verificación: `scripts/smoke-live.ts`, `scripts/probe-visuals.ts`, `scripts/probe-chapter.ts` y `scripts/benchmark-kokoro.ts`.

## Documentación

- [Contexto](CONTEXT.md), [contribución](AGENTS.md) y [decisiones](docs/DECISIONS.md)
- [Arquitectura y Dokku](docs/ARCHITECTURE.md), [workflow](docs/WORKFLOW.md) y [datos](docs/DATA_MODEL.md)
- [Proveedores](docs/AI_PROVIDERS.md), [audio e imágenes](docs/MULTIMEDIA.md) y [Deska](docs/DESKA_INTEGRATION.md)
- [Requisitos](docs/REQUIREMENTS.md), [hoja de ruta](docs/ROADMAP.md) y [Deskathon](docs/HACKATHON.md)
