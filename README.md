# Vokai

**Read. Learn. Remember.**

**Convierte lo que lees en lo que aprendes.**

Vokai es una aplicación web de Deskathon para hispanohablantes que aprenden inglés. Convierte un fragmento en un deck editable con significado contextual, citas del texto, ejemplos, voz y una imagen cuando hay una coincidencia útil.

## Ejecutar localmente

1. Instala Node.js 24 y ejecuta `npm ci`. Copia `.env.example` a `.env.local`.
2. Configura `DATABASE_URL` con una base PostgreSQL para el proyecto y ejecuta `npm run migrate`.
3. Descarga [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) y [Qwen3-4B-Instruct-2507 Q4_K_M GGUF](https://huggingface.co/bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF). Ejecuta `llama-server -m ruta-al-modelo.gguf --alias qwen3-4b-q4 --host 127.0.0.1 --port 8081 -c 8192 -np 1`. El proveedor local no requiere clave. Usa la pantalla **Ajustes** para confirmar la conexión.
4. En terminales separadas ejecuta `npm run worker` y `npm run dev`. Abre `localhost:3000`. Kokoro descarga su modelo la primera vez y conserva el caché en `APP_DATA_DIR/kokoro`.

La creación parte de texto pegado. El operador puede habilitar sitios HTTPS públicos concretos en `VOKAI_ARTICLE_HOSTS`. El primer flujo admite de una a doce tarjetas por solicitud. Si faltan audios, la interfaz distingue los archivos Kokoro de la voz local del dispositivo.

Para comprobar el repositorio ejecuta `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`. `/api/health` comprueba el proceso web. El benchmark de audio se ejecuta con `node --env-file-if-exists=.env.local scripts/benchmark-kokoro.ts`.

## Documentación

- [Contexto](CONTEXT.md), [contribución](AGENTS.md) y [decisiones](docs/DECISIONS.md)
- [Arquitectura y Dokku](docs/ARCHITECTURE.md), [workflow](docs/WORKFLOW.md) y [datos](docs/DATA_MODEL.md)
- [Proveedores](docs/AI_PROVIDERS.md), [audio e imágenes](docs/MULTIMEDIA.md) y [Deska](docs/DESKA_INTEGRATION.md)
- [Requisitos](docs/REQUIREMENTS.md), [hoja de ruta](docs/ROADMAP.md) y [Deskathon](docs/HACKATHON.md)
