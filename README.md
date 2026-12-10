# Lemavela

**De la lectura a tarjetas listas para estudiar.**

**From reading to study-ready decks.**

Lemavela es un proyecto de Deskathon para aprender inglés a partir de textos que ya te interesa leer. El producto tomará un fragmento o una URL pública y preparará tarjetas editables en español con el significado contextual, la oración original, ejemplos, audio y una imagen cuando ayude a recordar la acepción.

## Estado

La Fase 1 incorpora una base Next.js, contratos validados, un prototipo local de panel Deska y pruebas técnicas con contenido propio. El formulario, el procesamiento automático y la experiencia de estudio se integrarán en la siguiente fase. Lemavela es el nombre vigente mientras se revisan las propuestas.

## Ejecutar la base

Requiere Node.js 24 y npm. La página de estado y las pruebas locales funcionan sin credenciales.

```bash
npm ci
npm run dev
npm test
npm run lint
npm run format:check
npm run typecheck
npm run build
```

Abre `localhost:3000`. `/api/health` comprueba el proceso de Next.js. La prueba PostgreSQL local utiliza un motor embebido con persistencia en disco. Consulta la arquitectura para la conexión a un servidor PostgreSQL y el documento multimedia para reproducir los spikes.

## Documentación

- [Context](CONTEXT.md) y [contribución](AGENTS.md)
- [Product](docs/PRODUCT.md), [requirements](docs/REQUIREMENTS.md) y [naming](docs/DESIGN.md)
- [Architecture](docs/ARCHITECTURE.md), [workflow](docs/WORKFLOW.md) y [data model](docs/DATA_MODEL.md)
- [Deska](docs/DESKA_INTEGRATION.md), [AI providers](docs/AI_PROVIDERS.md), [multimedia](docs/MULTIMEDIA.md) y [costs](docs/COST_MODEL.md)
- [Research](docs/RESEARCH.md), [roadmap](docs/ROADMAP.md), [decisions](docs/DECISIONS.md) y [Deskathon](docs/HACKATHON.md)
