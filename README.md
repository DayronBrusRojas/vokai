<div align="center"><img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-cover.png" width="1200" alt="Vokai: source-checked AI vocabulary cards, audio and spaced review"></div>

<div align="center">
  <h1>Vokai</h1>
  <p><strong>From English passages to vocabulary cards you can trace back to the source.</strong></p>
  <p>Aprende inglés leyendo lo que te interesa. Cada tarjeta conserva su cita original.</p>
  <p><a href="#pipeline-de-vokai">Pipeline</a> · <a href="#ejemplo--dos-sentidos-una-misma-forma">Ejemplo</a> · <a href="#ejecutar-localmente">Ejecutar localmente</a></p>
</div>

**Run the offline demo:** `npm ci`, then `npm run demo` from the repository root. [Installation, expected output and engineering evidence](docs/engineering/release-replay.md).

| Source formats | Local verification | Documented pilot run |
| :---: | :---: | :---: |
| **Text · URL · EPUB · PDF · DOCX · TXT** | **145 passing tests** with controlled providers and in-memory PGlite | **96/96 published quotes** matched their source offsets in one run |

## Pipeline de Vokai

> [!TIP]
> **El agente elige qué estudiar. El código construye la cita.** El modelo devuelve el lema, la forma y el identificador de la oración. Vokai extrae la cita del pasaje y valida los índices antes de guardar la tarjeta.

```mermaid
flowchart TD
    Input[Texto, archivo o URL] --> Segment[Extracción y segmentación con offsets]
    Segment --> Agent[Agente: lema, forma y oración]
    Agent --> Evidence{Forma y cita exactas}
    Evidence -->|Coinciden| Deck[(Tarjeta en PostgreSQL)]
    Evidence -->|Hay diferencias| Skip[Descartar o reintentar]
    Deck --> Voice[Kokoro: palabra, cita y ejemplo]
    Deck --> Review[Edición y repaso espaciado]
    classDef ingest fill:#e8e6df,stroke:#52616b,color:#232824
    classDef reason fill:#efe4d7,stroke:#8c674d,color:#30251d
    classDef study fill:#e5ebdf,stroke:#536951,color:#222b23
    class Input,Segment ingest
    class Agent,Evidence,Skip reason
    class Deck,Voice,Review study
```

| Decisión | Implementación |
| --- | --- |
| **Citas con procedencia** | El código fija los offsets sobre el pasaje normalizado y verifica la cita mediante un corte exacto del texto. La edición conserva la referencia original. [Extracción](src/domain/study-evidence.ts) · [Validación](src/domain/contracts.ts) |
| **Generación progresiva** | Un worker genera por lotes y guarda checkpoints. El mazo puede empezar a usarse mientras se prepara la multimedia. Kokoro sintetiza la voz en CPU por separado. |
| **Dos caminos para estudiar** | La generación automática usa el piloto privado de Antigravity por ACP. El lector permite guardar sentidos y crear tarjetas con un diccionario local. [Piloto](docs/AGENT_AUTHENTICATION.md) · [Lector](docs/READER.md) |

### Ejemplo · Dos sentidos, una misma forma

<p align="center"><img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-source-evidence.png" width="1100" alt="Dos citas de ejemplo subrayan la misma forma drew y la asocian con dibujar o desenvainar según el contexto."><br><em>Pasaje ficticio anotado para mostrar dos sentidos de la misma forma.</em></p>

> Mara **drew** a quick map of the harbor before dawn. When the guards appeared, she **drew** her sword and stepped onto the dock.

| Selección del agente | Qué comprueba Vokai |
| --- | --- |
| `draw` · `drew` · primera oración, glosa ilustrativa **dibujar** | La forma aparece en esa oración y la cita apunta a la fuente. |
| `draw` · `drew` · segunda oración, glosa ilustrativa **desenvainar** | La misma forma puede generar otra tarjeta con su propio sentido y cita. |
| `unsheathed` · segunda oración | Se descarta porque la forma propuesta no aparece en la oración. |

La comprobación es textual. La glosa sigue siendo una interpretación del agente y puede editarse. [Mediciones y contexto del piloto](docs/PERFORMANCE.md).

## Cómo se usa Vokai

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
3. [Configura el propietario](docs/DOKPLOY_DEPLOYMENT.md#cuenta-privada) mediante el comando de administración. Activa el [piloto web privado](docs/AGENT_AUTHENTICATION.md#piloto-web-privado) y conecta Antigravity en **Ajustes → Tus agentes** para analizar textos y generar tarjetas. Puedes crear mazos manuales y estudiar los guardados desde cualquier instalación.
4. Si ejecutas Next.js en el host y el agente en su contenedor, corre `npm run worker` y `npm run dev` en terminales separadas. Abre `http://localhost:3000`, entra en el espacio de estudio y comprueba la conexión en Ajustes. Kokoro descarga su modelo la primera vez y conserva el caché en `APP_DATA_DIR/kokoro`.

## Qué prepara el agente

Antigravity selecciona vocabulario relevante, resuelve el significado según el pasaje y propone ejemplos. Vokai valida citas y formatos antes de publicar. Kokoro sintetiza las pronunciaciones localmente y la búsqueda visual guarda imágenes pertinentes con sus licencias. Los sentidos sin imagen validada quedan pendientes y se pueden ilustrar desde el editor. La generación visual con la cuenta ACP del piloto sigue pendiente de verificación. [Multimedia](docs/MULTIMEDIA.md)

La autorización del agente requiere el piloto privado de un solo usuario descrito arriba. La demostración y los resultados de validación se documentan en el repositorio. [Deskathon](docs/HACKATHON.md) · [Rendimiento](docs/PERFORMANCE.md)

Para comprobar el repositorio ejecuta `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` y `npm run build`. `/api/health` comprueba el proceso web. Scripts de verificación: `scripts/smoke-live.ts`, `scripts/probe-visuals.ts`, `scripts/probe-chapter.ts` y `scripts/benchmark-kokoro.ts`.

## Engineering Evidence

Reproducible engineering reports (written in English) document verified fixes, offline evaluation tooling, and pending live experiments starting from commit `3ee1ccc`:

- [Engineering Evidence Index](docs/engineering/README.md)
- [Prompt Traceability (H04)](docs/engineering/prompt-traceability.md) — shared versioned registry, SHA-256 template/assembled hashes, and per-attempt concurrency isolation
- [Atomic Candidate Association (H01)](docs/engineering/atomic-candidate-association.md) — duplicate/unknown ID rejection and cache-vs-fresh isolation
- [Contextual Occurrence Identity (H02)](docs/engineering/contextual-occurrence-identity.md) — UTF-16 occurrence coordinates, Unicode/emoji/apostrophe handling, and sibling-masked heteronym disambiguation
- [Semantic Evaluation (Vokai Evals)](docs/engineering/semantic-evaluation.md) — offline-first TypeScript eval harness, 40-case `pilot-v1` corpus, and synthetic fixture verification (not live model scores)
- [Partial Media Recovery (H05)](docs/engineering/partial-media-recovery.md) — clip-only audio resume, bounded backoff, optional/no-match visual distinction, and PGlite lease/edit safety
- [Typed Error Propagation and Retry Policies (H06)](docs/engineering/error-propagation-and-retries.md) — 11-category taxonomy, HTML 502 vs invalid JSON, timeout vs cancel, `db/025_error_kind.sql`, and provider/app HTTP boundary
- [Experimental Pilot & Repair Analysis](docs/engineering/experimental-pilot.md) — budget-capped capture harness (`12/52` cap, real `combinedOutputSchema`, persistent ledger), `vocabulary@v2` vs `v3` draft design, and current live-run blocker status

## Documentación

- [Contexto](CONTEXT.md), [contribución](AGENTS.md) y [decisiones](docs/DECISIONS.md)
- [Arquitectura](docs/ARCHITECTURE.md), [Dokploy](docs/DOKPLOY_DEPLOYMENT.md), [workflow](docs/WORKFLOW.md) y [datos](docs/DATA_MODEL.md)
- [Runtime de agentes](docs/AGENT_RUNTIME.md), [autenticación](docs/AGENT_AUTHENTICATION.md), [seguridad](docs/AGENT_SECURITY.md) y [rendimiento](docs/PERFORMANCE.md)
- [Proveedores](docs/AI_PROVIDERS.md), [audio e imágenes](docs/MULTIMEDIA.md) y [Deska](docs/DESKA_INTEGRATION.md)
- [Requisitos](docs/REQUIREMENTS.md), [hoja de ruta](docs/ROADMAP.md) y [Deskathon](docs/HACKATHON.md)
