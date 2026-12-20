<div align="center"><img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-cover.png" width="1200" alt="Vokai: source-checked AI vocabulary cards, audio and spaced review"></div>

<div align="center">
  <h1>Vokai</h1>
  <p><strong>From English passages to vocabulary cards you can trace back to the source.</strong></p>
  <p>Aprende inglés leyendo lo que te interesa. Cada tarjeta conserva su cita original.</p>
  <p><a href="#pipeline-de-vokai">Pipeline</a> · <a href="#agentes-y-proveedores">Agentes</a> · <a href="#ejecutar-localmente">Ejecutar</a> · <a href="#evaluación-y-resultados">Resultados</a> · <a href="#limitaciones">Limitaciones</a></p>
</div>

**Prueba la demo sin conexión:** `npm ci` y después `npm run demo` desde la raíz del repositorio. [Instalación, salida esperada y evidencia](docs/engineering/release-replay.md).

| Fuentes | Verificación local | Ejecución real documentada |
| :---: | :---: | :---: |
| **Texto · URL · EPUB · PDF · DOCX · TXT** | **188 pruebas** con proveedores controlados y PGlite, más PostgreSQL aislado | **96/96 citas** en un capítulo real y **48/48 entradas estructuralmente válidas** en tres modos |

## Qué resuelve

Preparar una tarjeta de vocabulario a partir de una novela exige identificar el sentido exacto, conservar la oración, traducirla, escribir ejemplos y añadir pronunciación. En un capítulo eso puede repetirse cien veces. Vokai prepara ese mazo a partir de la lectura que eliges. Conserva la evidencia y distingue sentidos diferentes de la misma forma. La interfaz está en español y el MVP se dirige a estudiantes de inglés de nivel A2 a B2.

## Pipeline de Vokai

> [!TIP]
> **El agente elige qué estudiar. El código construye la cita.** El modelo devuelve el lema, la forma y el identificador de la oración. Vokai extrae la cita del pasaje y valida los índices antes de guardar la tarjeta.

```mermaid
flowchart TD
    Input[Texto, archivo o URL] --> Segment[Extracción y segmentación con offsets]
    Segment --> Agent[Agente conectado: lema, forma y oración]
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
| **Citas con procedencia** | El código fija los offsets UTF-16 sobre el pasaje normalizado y verifica la cita con un corte exacto del texto. La edición conserva la referencia original. [Extracción](src/domain/study-evidence.ts) · [Validación](src/domain/contracts.ts) |
| **Generación progresiva** | Un worker genera por lotes y guarda checkpoints. El mazo puede estudiarse mientras se prepara la multimedia. Kokoro sintetiza la voz en CPU por separado. |
| **Instrucciones versionadas** | Todos los agentes reciben las mismas instrucciones desde [un registro](prompts/registry.mjs). Cada respuesta debe devolver el hash de las instrucciones que Vokai calculó para ese esquema. [Trazabilidad](docs/engineering/prompt-traceability.md) |

### Ejemplo · Dos sentidos, una misma forma

<p align="center"><img src="https://raw.githubusercontent.com/DayronBrusRojas/DayronBrusRojas/a54d66d62c0d508da7cc26dc1edab2e31d12b62a/vokai-source-evidence.png" width="1100" alt="Dos citas de ejemplo subrayan la misma forma drew y la asocian con dibujar o desenvainar según el contexto."><br><em>Pasaje ficticio anotado para mostrar dos sentidos de la misma forma.</em></p>

> Mara **drew** a quick map of the harbor before dawn. When the guards appeared, she **drew** her sword and stepped onto the dock.

| Selección del agente | Qué comprueba Vokai |
| --- | --- |
| `draw` · `drew` · primera oración, glosa ilustrativa **dibujar** | La forma aparece en esa oración y la cita apunta a la fuente. |
| `draw` · `drew` · segunda oración, glosa ilustrativa **desenvainar** | La misma forma puede generar otra tarjeta con su propio sentido y cita. |
| `unsheathed` · segunda oración | Se descarta porque la forma propuesta no aparece en la oración. |

La comprobación es textual. La glosa sigue siendo una interpretación del agente y puede editarse.

## Aprender con Vokai

- **Crear un mazo.** Pega un enlace público HTTPS o texto, o sube un TXT, DOCX, EPUB o PDF con texto. Elige tu nivel y hasta 100 tarjetas. Puedes estudiar en cuanto aparece la primera tarjeta.
- **Leer y guardar palabras.** Importa un capítulo y toca una expresión. Vokai resuelve su sentido en la oración con el diccionario local, la IA local o el agente conectado. Traduce por ventanas, recuerda tu posición y conserva subrayados y notas. Crea el mazo desde **Mi vocabulario**. [Guía del lector](docs/READER.md)
- **Repasar.** Escucha, revela el significado y califica con **Otra vez**, **Difícil**, **Bien** o **Fácil**. La actividad y el calendario se guardan en PostgreSQL.

## Ajustes compartidos

La voz, la narración, el motor de contexto y las preferencias de estudio se guardan por propietario en PostgreSQL. Cada valor se resuelve en este orden: excepción explícita de la lectura o del mazo, preferencia global y valor predeterminado. Elegir Emma en Ajustes cambia la voz del lector. Una lectura puede usar George y volver a Ajustes con **Usar Ajustes**. Cada cambio guarda solo el campo editado, así que una pestaña antigua no borra lo que otra cambió. Los audios ya generados se conservan y los trabajos en curso mantienen sus valores de síntesis. [Evidencia](docs/engineering/shared-preferences.md)

## Agentes y proveedores

```mermaid
flowchart LR
    subgraph App[Vokai]
      Manager[Ajustes · Tus agentes]
      Router[Ruta por tarea, principal y orden]
      Jobs[(Trabajo con conexión fijada)]
    end
    Manager --> Router
    Router --> Jobs
    Jobs -->|/learn con hash de instrucciones| Handler[Manejador compartido]
    Handler --> AG[Antigravity ACP<br/>perfil aislado]
    Handler --> CX[Codex CLI<br/>perfil aislado]
    Handler --> CC[Claude Code CLI<br/>perfil aislado, opcional]
```

| Proveedor | Inicio de sesión | Estado |
| --- | --- | --- |
| Google · Antigravity | Página de Google y código de un solo uso | **Verificado** con inferencia real (piloto y comparación del 20 de diciembre) |
| OpenAI · Codex | Código de dispositivo de OpenAI | **Verificado** con inferencia real: seis lotes de evaluación con traza exacta y dos mazos de prueba en el navegador |
| Anthropic · Claude Code | El operador ejecuta `claude auth login` en el servidor. Vokai no ofrece acceso a Claude | Implementado, probado con respuestas simuladas y con la CLI real sin sesión en ARM64. **Desactivado** por defecto y sin sesión verificada |

**Tus agentes** muestra cada conexión con su alias, proveedor, perfil, estado de sesión, modo, modelo, última comprobación y cuota. Puedes comprobarla, reconectarla, desactivarla en Vokai, hacerla principal, reordenarla o desconectarla. **Por tarea** permite elegir otra conexión y otro modo para los mazos, las consultas del lector y la traducción literaria. La cuota y su renovación aparecen solo cuando el proveedor las informa. Si no, se muestra «No disponible». [Conexiones](docs/engineering/agent-connections.md) · [Claude Code](docs/engineering/claude-code-adapter.md)

- **Modelos y razonamiento.** Los modos Rápido, Equilibrado y Avanzado se convierten en el esfuerzo que admite cada CLI. Claude Code acepta los alias `sonnet`, `opus` y `fable`. Antigravity solicita esfuerzo bajo en Rápido y prefiere Flash si está disponible. En el piloto informó Gemini Helium. Codex usa el modelo predeterminado de la cuenta porque no informa del modelo efectivo.
- **Sin rotación de cuentas.** Solo se eligen conexiones autorizadas que funcionan con un plan existente. Una cuota agotada pausa el trabajo. Vokai no cambia de cuenta para seguir.
- **Recuperación de trabajos.** Al encolar un mazo, Vokai guarda la conexión, el modo, el modelo y el motivo de la elección. Una reanudación usa esa misma configuración mientras siga disponible. Si la conexión desaparece, el trabajo se pausa; al reanudarlo manualmente, Vokai elige de nuevo y registra el motivo. Las tarjetas validadas y la multimedia guardada se conservan. [Recuperación multimedia](docs/engineering/partial-media-recovery.md)
- **Historial.** Cada ejecución registra conexión, modo y modelo solicitados, esfuerzo informado, versión del harness, hashes de instrucciones y los tokens que el proveedor comunicó. [Telemetría](docs/AGENT_USAGE.md)

## Ejecutar localmente

1. Instala Node.js 24 y ejecuta `npm ci`. Copia `.env.example` a `.env.local`.
2. Configura `DATABASE_URL` hacia una base PostgreSQL **UTF-8** y ejecuta `npm run migrate`.
3. [Configura el propietario](docs/DOKPLOY_DEPLOYMENT.md#cuenta-privada). Activa el [piloto privado](docs/AGENT_AUTHENTICATION.md#piloto-web-privado) y conecta un agente en **Ajustes → Tus agentes**. Sin agente puedes leer con el diccionario local, crear mazos manuales y estudiar.
4. Ejecuta `npm run worker` y `npm run dev` en terminales separadas y abre `http://localhost:3000`. Kokoro descarga su modelo la primera vez.

Para desplegar en Oracle Cloud con Dokploy, sigue la [guía de despliegue](docs/DOKPLOY_DEPLOYMENT.md). Claude Code se activa aparte con el perfil de Compose `claude`.

Comprobaciones: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` y `npm run test:postgres` (PostgreSQL nativo aislado con `PG_BIN`).

## Evaluación y resultados

| Medición | Tipo | Resultado |
| --- | --- | --- |
| Capítulo con Antigravity, 100 tarjetas pedidas | Real, una ejecución | 96 publicadas. 96/96 citas coinciden con su posición. No se midió la precisión semántica. [Detalle](docs/PERFORMANCE.md) |
| Vokai Evals `pilot-v1`, 40 casos (20 dev, 20 reserva) | Sintética | 4/40 y 3/40 sin publicar. Mide el evaluador, **no** un modelo. [Informe](docs/engineering/semantic-evaluation.md) |
| Comparación Antigravity · Codex, 8 casos dev | Real, exploratoria | 8/8 aceptadas por el evaluador en ambos, con estructura e identidad válidas en todas. Lote de 4: ~7 s Antigravity, ~14–15 s Codex. Sentido pendiente de revisión humana ciega. Claude Code sin sesión. [Resultados](docs/engineering/provider-comparison.md) |
| Rápido, Equilibrado y Avanzado | Real, exploratoria | 12 solicitudes en total, 48 entradas. Avanzado tardó más que Equilibrado sin mejorar las coincidencias de sentido. [Tres modos](docs/engineering/effort-comparison.md) |
| Apariciones repetidas, H03 | Real y reproducción offline | Con Gemini Helium en nivel bajo, indicar la aparición cambió el triaje de 1/3 a 3/3. Dos lotes en orden fijo. [Método y límites](docs/engineering/occurrence-ablation.md) |
| Navegador autenticado y worker | Real, datos de prueba | 7 de 8 tarjetas solicitadas, primera a los 60,805 s. Repaso persistido y tarjeta del lector recuperada tras pausa. [Validación](docs/engineering/functional-validation.md) |
| Ablación offline de validadores | Sobre capturas reales | Los validadores estructurales no rechazaron ninguna de las 16 entradas: los errores encontrados fueron semánticos |

Reproducir:

```bash
npm run eval:validate      # corpus y hash
npm run eval:offline       # réplica sintética
npm run eval:live          # plan de la comparación, sin inferencia
# Las ejecuciones reales requieren autorización y el registro compartido del VPS.
npm run eval:score         # puntuación offline y hoja de revisión ciega
```

El ejecutor real lee solo los casos de desarrollo, conserva el formato histórico de cada experimento, comprueba el hash exacto de las instrucciones, guarda cada intento antes del siguiente y comparte un límite global de 52 solicitudes. Hay 31 intentos observados y 37 plazas contabilizadas de 52 al conservar las reservas de la aplicación. [Desglose](docs/engineering/functional-validation.md#ledger-reconciliation)

## Limitaciones

- La comparación usó ocho casos por brazo: es exploratoria y no permite afirmar superioridad. Los sentidos en español esperan revisión humana ciega.
- La generación local ya indica qué aparición se seleccionó. El borrador de minería `vocabulary@v3` solo se evaluó con índices controlados. Falta una medición real de ese borrador.
- La comparación usó los perfiles de producción en reposo, no perfiles nuevos aislados, porque estos no llegaron a iniciar sesión.
- Claude Code no se ha verificado con una sesión real.
- Codex y Claude Code no informan de la cuota restante. Antigravity no informa de tokens.
- El navegador usó Codex real con datos de prueba. Los cambios de prioridad y rutas por tarea se verificaron con servicios simulados en un entorno aislado.
- La generación de imágenes con la cuenta del piloto no está verificada. Vokai usa búsqueda visual con licencias.
- La instalación es personal y de un solo propietario. El acceso alojado para otros usuarios requiere autorización de cada proveedor.

## Engineering Evidence

Informes reproducibles en inglés. [Índice](docs/engineering/README.md)

- [Authenticated application, recovery and budget](docs/engineering/functional-validation.md)
- [Three reasoning modes](docs/engineering/effort-comparison.md) · [Occurrence identity and semantic failures](docs/engineering/occurrence-ablation.md)
- [Live provider comparison and effort ablation](docs/engineering/provider-comparison.md)
- [Release and deployment of the agent connections](docs/engineering/release-deployment.md)

- [Agent connections, routing and job snapshots](docs/engineering/agent-connections.md)
- [Claude Code adapter](docs/engineering/claude-code-adapter.md)
- [Live evaluation guard and provider comparison](docs/engineering/live-evaluation.md)
- [Shared preferences](docs/engineering/shared-preferences.md)
- [Prompt Traceability (H04)](docs/engineering/prompt-traceability.md) · [Atomic Candidate Association (H01)](docs/engineering/atomic-candidate-association.md) · [Contextual Occurrence Identity (H02)](docs/engineering/contextual-occurrence-identity.md)
- [Semantic Evaluation](docs/engineering/semantic-evaluation.md) · [Partial Media Recovery (H05)](docs/engineering/partial-media-recovery.md) · [Typed Errors (H06)](docs/engineering/error-propagation-and-retries.md)

Pruebas: [tests/](tests) · Decisiones: [D62 a D65](docs/DECISIONS.md)

## Documentación

- [Contexto](CONTEXT.md), [contribución](AGENTS.md) y [decisiones](docs/DECISIONS.md)
- [Arquitectura](docs/ARCHITECTURE.md), [Dokploy](docs/DOKPLOY_DEPLOYMENT.md), [workflow](docs/WORKFLOW.md) y [datos](docs/DATA_MODEL.md)
- [Runtime de agentes](docs/AGENT_RUNTIME.md), [autenticación](docs/AGENT_AUTHENTICATION.md), [seguridad](docs/AGENT_SECURITY.md) y [telemetría](docs/AGENT_USAGE.md)
- [Proveedores](docs/AI_PROVIDERS.md), [audio e imágenes](docs/MULTIMEDIA.md), [rendimiento](docs/PERFORMANCE.md) y [Deska](docs/DESKA_INTEGRATION.md)
- [Requisitos](docs/REQUIREMENTS.md), [hoja de ruta](docs/ROADMAP.md) y [Deskathon](docs/HACKATHON.md)
