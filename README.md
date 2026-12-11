# Vokai

**Read. Discover. Remember.**

**Convierte lo que lees en lo que aprendes.**

Vokai es una aplicación web de Deskathon para hispanohablantes que aprenden inglés. Convierte un fragmento o URL pública HTTPS en un mazo editable con significado contextual, citas exactas, ejemplos, fonética IPA (`CMUdict` para `en-US` y estimación diferenciada para `en-GB`), voz local aprobada (`Kokoro` en cuatro voces US/UK) e imágenes conceptuales híbridas (`Wikimedia Commons`, `Wikipedia` y `Openverse` o subida propia).

## Ejecutar localmente

1. Instala Node.js 24 y ejecuta `npm ci`. Copia `.env.example` a `.env.local`.
2. Configura `DATABASE_URL` hacia una base PostgreSQL con codificación **UTF-8** (`ENCODING 'UTF8'`, necesaria para persistir símbolos IPA) y ejecuta `npm run migrate`.
3. Activa el [piloto web privado](docs/AGENT_AUTHENTICATION.md#piloto-web-privado) y conecta Antigravity en **Ajustes → Tus agentes** para analizar textos y generar tarjetas. Puedes crear mazos manuales y estudiar los guardados desde cualquier instalación.
4. Abre `localhost:3000`. Si desarrollas con Next.js en el host y el agente en su contenedor, ejecuta `npm run worker` y `npm run dev` en terminales separadas. Kokoro descarga su modelo la primera vez y conserva el caché en `APP_DATA_DIR/kokoro`.

La creación parte de texto pegado o URL HTTPS pública. Puedes solicitar hasta 100 tarjetas desde texto pegado o elegir hasta 12 candidatos del análisis por URL. Las tarjetas se publican antes de completar sus recursos. Los mazos nuevos admiten estudio durante la generación y los trabajos se pueden pausar y reanudar desde el progreso guardado.

Desde **Mazos** puedes crear una colección vacía, añadir tarjetas a mano o generar material para un mazo nuevo o existente. El calendario y las rachas usan los repasos guardados en PostgreSQL. Aplica las migraciones antes de abrir la versión nueva.

Desde **Lecturas** puedes importar una página pública, texto pegado, EPUB, PDF con texto, DOCX o TXT. Consulta palabras y expresiones en contexto, guarda los sentidos que quieras estudiar y prepara un mazo con tu selección. El lector conserva la posición y separa las estadísticas de lectura de las de repaso. [Guía del lector](docs/READER.md)

Para comprobar el repositorio ejecuta `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`. `/api/health` comprueba el proceso web. Scripts de verificación: `scripts/smoke-live.ts`, `scripts/probe-visuals.ts`, `scripts/probe-chapter.ts` y `scripts/benchmark-kokoro.ts`.

## Documentación

- [Contexto](CONTEXT.md), [contribución](AGENTS.md) y [decisiones](docs/DECISIONS.md)
- [Arquitectura](docs/ARCHITECTURE.md), [Dokploy](docs/DOKPLOY_DEPLOYMENT.md), [workflow](docs/WORKFLOW.md) y [datos](docs/DATA_MODEL.md)
- [Runtime de agentes](docs/AGENT_RUNTIME.md), [autenticación](docs/AGENT_AUTHENTICATION.md), [seguridad](docs/AGENT_SECURITY.md) y [rendimiento](docs/PERFORMANCE.md)
- [Proveedores](docs/AI_PROVIDERS.md), [audio e imágenes](docs/MULTIMEDIA.md) y [Deska](docs/DESKA_INTEGRATION.md)
- [Requisitos](docs/REQUIREMENTS.md), [hoja de ruta](docs/ROADMAP.md) y [Deskathon](docs/HACKATHON.md)
