# Vokai

**Lee lo que amas. Aprende lo que aún no sabes.**

Vokai convierte novelas, artículos y documentos en material para aprender inglés. Cada tarjeta conserva la frase original y su significado en español, con fonética, audio y un ejemplo de uso. Los repasos se programan según cómo te vaya.

En la portada puedes probar el recorrido con **El pasaje inundado**. Toca una palabra, guárdala, escucha la pronunciación y programa un repaso de ejemplo. La demo funciona durante la visita sin una cuenta conectada. [Dirección editorial y créditos](docs/DESIGN.md#phase-61--biblioteca-de-mundos)

## Aprender con Vokai

- **Crear un mazo.** Pega un enlace público HTTPS o texto, o sube un TXT, DOCX, EPUB o PDF con texto. Elige tu nivel y hasta 100 tarjetas. Vokai selecciona vocabulario, comprueba las citas y prepara el mazo. Puedes empezar a estudiar en cuanto aparece la primera tarjeta. La revisión manual de candidatos sigue disponible para páginas web.
- **Leer y guardar palabras.** Importa un capítulo, toca una expresión y guarda el sentido que quieres aprender. Vokai traduce por ventanas, recuerda tu posición y puede preparar la pronunciación mientras lees. Crea el mazo desde **Mi vocabulario**. [Guía del lector](docs/READER.md)
- **Repasar.** Escucha, revela el significado y califica el recuerdo con **Otra vez**, **Difícil**, **Bien** o **Fácil**. Tu actividad, el calendario y las rachas se guardan en PostgreSQL.

## Ejecutar localmente

1. Instala Node.js 24 y ejecuta `npm ci`. Copia `.env.example` a `.env.local`.
2. Configura `DATABASE_URL` hacia una base PostgreSQL con codificación **UTF-8** (`ENCODING 'UTF8'`, necesaria para persistir símbolos IPA) y ejecuta `npm run migrate`.
3. Activa el [piloto web privado](docs/AGENT_AUTHENTICATION.md#piloto-web-privado) y conecta Antigravity en **Ajustes → Tus agentes** para analizar textos y generar tarjetas. Puedes crear mazos manuales y estudiar los guardados desde cualquier instalación.
4. Si ejecutas Next.js en el host y el agente en su contenedor, corre `npm run worker` y `npm run dev` en terminales separadas. Abre `http://localhost:3000`, entra en el espacio de estudio y comprueba la conexión en Ajustes. Kokoro descarga su modelo la primera vez y conserva el caché en `APP_DATA_DIR/kokoro`.

## Qué prepara el agente

Antigravity selecciona vocabulario relevante, resuelve el significado según el pasaje y propone ejemplos. Vokai valida citas y formatos antes de publicar. Kokoro sintetiza las pronunciaciones localmente y la búsqueda visual guarda imágenes pertinentes con sus licencias. Los sentidos sin imagen validada quedan pendientes y se pueden ilustrar desde el editor. La generación visual con la cuenta ACP del piloto sigue pendiente de verificación. [Multimedia](docs/MULTIMEDIA.md)

La autorización del agente requiere el piloto privado de un solo usuario descrito arriba. La demostración y los resultados de validación se documentan en el repositorio. [Deskathon](docs/HACKATHON.md) · [Rendimiento](docs/PERFORMANCE.md)

Para comprobar el repositorio ejecuta `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`. `/api/health` comprueba el proceso web. Scripts de verificación: `scripts/smoke-live.ts`, `scripts/probe-visuals.ts`, `scripts/probe-chapter.ts` y `scripts/benchmark-kokoro.ts`.

## Documentación

- [Contexto](CONTEXT.md), [contribución](AGENTS.md) y [decisiones](docs/DECISIONS.md)
- [Arquitectura](docs/ARCHITECTURE.md), [Dokploy](docs/DOKPLOY_DEPLOYMENT.md), [workflow](docs/WORKFLOW.md) y [datos](docs/DATA_MODEL.md)
- [Runtime de agentes](docs/AGENT_RUNTIME.md), [autenticación](docs/AGENT_AUTHENTICATION.md), [seguridad](docs/AGENT_SECURITY.md) y [rendimiento](docs/PERFORMANCE.md)
- [Proveedores](docs/AI_PROVIDERS.md), [audio e imágenes](docs/MULTIMEDIA.md) y [Deska](docs/DESKA_INTEGRATION.md)
- [Requisitos](docs/REQUIREMENTS.md), [hoja de ruta](docs/ROADMAP.md) y [Deskathon](docs/HACKATHON.md)
