# Agent authentication and plan eligibility

## Codex and ChatGPT

Codex CLI and app-server support browser sign-in and device-code sign-in for accounts where the administrator or user enables it. App-server can read connection state, refresh its managed session, cancel a pending login, sign out and interrupt a turn. Codex SDK embeds a local Codex CLI process and supports structured and streamed routes. These mechanisms support trusted local and remote client use. The public guide for a hosted third-party website is a separate registration.

- [Codex sign-in and headless authentication](https://learn.chatgpt.com/docs/auth)
- [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk)
- [Codex app-server protocol](https://learn.chatgpt.com/docs/app-server)
- [Codex non-interactive execution](https://learn.chatgpt.com/docs/non-interactive-mode)

OpenAI documents **Sign in with ChatGPT** for participating applications. Eligible ChatGPT Plus and Pro users can authorize plan usage in approved apps. A successful identity sign-in alone does not authorize inference against that plan. The published open-source flow uses a loopback callback and a registration per user and workspace. Its self-hosted VM document applies to an account's own VM. A hosted Vokai client uses the partner path:

1. Submit the interest form linked from Request a client ID, requesting hosted web sign-in **and** ChatGPT plan usage for Vokai's learning workflow.
2. Once enabled, an OpenAI Platform organization owner or administrator with the OAuth apps permission registers staging and production clients and their exact callback URLs, then submits for review.
3. Test with accounts that belong to that Platform organization. The backend validates state, PKCE and OIDC claims, verifies the granted usage scope and tests an eligible request before setting Connected.
4. Publish the production client after approval. Keep refresh credentials server-side and support detaching a connection and revoking it through the provider.

Plan-use preview has restrictions for streamed Responses, and image generation is excluded from the documented preview. Usage counts against eligible plan allocations or available credits, so an eligible connection is not evidence of unlimited usage or zero marginal cost. Vokai requires a way to keep extra spend off before enabling a connection.

- [Partner client registration, review and publication](https://developers.openai.com/siwc/request-client-id)
- [Website OAuth and OIDC](https://developers.openai.com/siwc/website)
- [Plan eligibility and flows](https://developers.openai.com/siwc/quickstart)
- [Open-source flow and VM scope](https://developers.openai.com/siwc/token-sharing-open-source)
- [Codex app-server with authorized plan credentials](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server)
- [Preview restrictions](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)

### Piloto privado de Codex

El 18 de diciembre de 2026, el fundador pidió conectar su cuenta de ChatGPT en su instalación personal, igual que Antigravity. El piloto ejecuta la CLI oficial de Codex (`@openai/codex` 0.177.3) en el contenedor `codex` de la red privada `agents`, con el perfil en el volumen `codex-profile`. Es el caso de un cliente propio en la máquina de la cuenta, no el cliente alojado para terceros que sigue pendiente del proceso de registro de OpenAI.

**Ajustes → Tus agentes → OpenAI Codex → Conectar** inicia `codex login --device-auth`. Vokai muestra la página oficial `https://auth.openai.com/codex/device` y el código de un solo uso que imprime la CLI, válido 15 minutos. La persona inicia sesión en OpenAI con su cuenta e introduce el código; la CLI detecta la autorización sin que Vokai reciba contraseñas, tokens ni cookies. Las credenciales quedan en `auth.json` dentro del volumen y nunca llegan a PostgreSQL ni a los registros. Si OpenAI rechaza el código, la cuenta debe permitir el inicio con código de dispositivo para Codex en la configuración de seguridad de ChatGPT.

Cada tarea usa `codex exec --json --ephemeral` con las mismas tareas versionadas que Antigravity (`prompts/registry.mjs`), a través del manejador compartido `deploy/shared/pilot-handler.mjs`, que valida versión y hash y devuelve la traza del prompt. El perfil desactiva shell, búsqueda web, imágenes, navegador, aplicaciones, plugins, hooks y memoria; cualquier evento de herramienta termina el turno. El modo de razonamiento se traduce a `model_reasoning_effort` (rápido = low, equilibrado = medium, avanzado = high). El uso cuenta contra el plan de ChatGPT; Codex no expone aquí la cuota restante.

Con varias conexiones, la ruta por tarea, después la conexión principal y después el orden deciden quién prepara cada trabajo. Desde D63, conectar Codex ya no lo convierte en principal: el cambio de principal es siempre una acción explícita. **Desconectar de Vokai** retira la selección y conserva la sesión en el volumen; revócala desde la configuración de seguridad de ChatGPT o borrando el volumen.

Verificado: la imagen se construye, el contenedor endurecido (`read_only`, `cap_drop: ALL`) muestra la página oficial y el código, cancela el intento y responde `session` sin credenciales. Pendiente: completar la autorización con la cuenta del fundador y una tarea real de vocabulario.

## Google Antigravity

`agy -p` offers non-interactive JSON or newline-delimited JSON and uses an existing CLI login. `agy acp` exposes the unmodified harness to an editor or other ACP client. The documented SSH login has a browser authorization page and one-time code returned to the official runtime. Google documents remote Linux environments and separate Google-managed Remote Agents; Remote Agents are rolling out for eligible personal Google AI Pro and Ultra accounts.

Google's FAQ permits wrapping the unmodified harness on supported interfaces, including ACP and headless use. It prohibits making the harness a raw model proxy, moving its OAuth credentials outside that runtime, or pooling and reselling entitlements. The potential Vokai pilot is a named, bounded learning task per account inside the official harness, with fresh sign-in in an isolated runtime. Confirm the hosted product's exact arrangement with Google before broad rollout. The Google AI Ultra inference pilot in participating apps is a separate program; it does not automatically enroll Vokai. The Antigravity Python SDK uses Gemini API, ADC/Enterprise or local authentication. Its image targets do not establish an image entitlement for a personal CLI account.

- [Authentication and remote SSH](https://antigravity.google/docs/cli/install/)
- [Headless execution](https://antigravity.google/docs/cli/headless/)
- [Official ACP server](https://antigravity.google/docs/ide/extensions/acp/)
- [Google-managed Remote Agents](https://antigravity.google/docs/remote-agents/)
- [Terms guidance for wrappers and entitlements](https://antigravity.google/docs/faq/)
- [SDK authentication](https://antigravity.google/docs/sdk/authentication/)

### Piloto web privado

El 10 de diciembre de 2026, el fundador autorizó el perfil aislado en el piloto inicial y confirmó que Antigravity mostró el inicio de sesión exitoso. **Ajustes → Tus agentes** reutiliza ese perfil en el mismo host Docker. En un perfil nuevo, **Conectar** inicia `agy acp --login`. El servidor presenta el enlace oficial durante cinco minutos. **Abrir Google** abre el consentimiento en otra pestaña. **Confirmar conexión** entrega el código transitorio al proceso oficial por entrada estándar. El código, las credenciales y la URL efímera quedan fuera de PostgreSQL y de los registros de Vokai.

El operador puede iniciar el piloto de un solo usuario en Docker para Linux desde la raíz del repositorio. Define `POSTGRES_PASSWORD` y un secreto aleatorio de al menos 32 caracteres en `VOKAI_AGENT_PILOT_TOKEN` mediante el entorno privado del operador.

```sh
docker compose -f compose.yaml -f deploy/antigravity/compose.pilot.yaml up -d --build
```

Abre `http://localhost:3000` desde ese equipo. El servicio ACP queda en la red privada de Compose y el puerto web escucha en loopback. La primera vinculación del operador reserva el perfil para ese espacio. Para desarrollo con Next.js en el host, inicia el mismo contenedor con puerto publicado exclusivamente en loopback y configura `VOKAI_AGENT_PILOT_ORIGIN`, `VOKAI_AGENT_PILOT_URL` y el mismo secreto en la web y el worker. La imagen AMD64 instala las autoridades raíz de Debian para verificar TLS. El perfil Docker tiene sus propias credenciales y solo se monta en el contenedor del agente.

**Desconectar de Vokai** retira la selección y detiene la actividad del piloto. Google conserva la sesión oficial en el volumen para una reconexión autorizada. Revoca el acceso persistente mediante los controles de Google. El [despliegue personal](DOKPLOY_DEPLOYMENT.md#cuenta-privada) admite ahora un origen HTTPS exacto con autenticación obligatoria y un perfil propio en el servidor. El despliegue compartido por Dokploy requiere identidad de aplicación, autorización del proveedor para el caso alojado y aislamiento individual antes de habilitar conexiones. El perfil local del fundador pertenece al host donde se creó.

Google documenta generación visual en Antigravity App y en el SDK. La interfaz ACP comprobada aquí devuelve texto estructurado y sus sesiones de vocabulario rechazan herramientas. Las capacidades de esas otras superficies no acreditan generación de imágenes para esta sesión. Vokai sigue aplicando su propio motor híbrido. [Antigravity App](https://antigravity.google/docs/models/) · [Herramientas del SDK](https://antigravity.google/docs/sdk/tools/) · [Interfaz ACP](https://antigravity.google/docs/cli/acp/)

## Claude Code

### Piloto privado de Claude Code

La instalación personal puede ejecutar la CLI oficial de Claude Code (2.1.318) en el contenedor opcional `claude`. Anthropic no permite que una aplicación de terceros ofrezca el inicio de sesión de Claude ni gestione sus credenciales. Por eso Vokai no muestra ningún formulario de acceso: el operador inicia sesión directamente en el servidor, dentro del perfil aislado.

```bash
docker compose --profile claude up -d claude
docker compose exec -it claude claude auth login
```

Después, añade `VOKAI_CLAUDE_PILOT_URL=http://claude:3814` a `pilot.env` (junto al origen y el token del piloto que ya usan la web y el worker), vuelve a desplegar y pulsa **Comprobar sesión** en **Ajustes → Tus agentes → Claude Code**. Vokai solo lee `claude auth status --json` y acepta únicamente una suscripción de claude.ai. Una sesión de Console o una clave de API se tratan como sesión ausente para evitar facturación por uso. Revisa en tu cuenta de Claude que el uso adicional esté desactivado; Vokai no puede leer ese ajuste. Los turnos se ejecutan sin herramientas, sin servidores MCP, sin comandos y sin sesiones guardadas. [Detalles técnicos](engineering/claude-code-adapter.md)

**Estado.** Implementado, probado con respuestas simuladas y con la CLI real sin sesión en la imagen ARM64. Desactivado por defecto. Falta verificarlo con una sesión real autorizada.

## Other agents and Deska

Anthropic's Agent SDK documents API credentials and requires prior approval to offer claude.ai login or plan limits in a third-party product. The Claude Code pilot above follows that boundary: the operator signs in to the unmodified CLI. OpenCode documents its SDK and account-specific provider integrations, including ChatGPT plan usage and Google's Ultra pilot on its own surfaces. These examples do not establish enrollment or authorization for Vokai.

Deska publicly documents structured sessions on the computer owning the project, separate account directories where supported, and account-specific defaults and authorization. This informs the isolation design. Deska sessions are outside the Vokai integration.

- [Claude Agent SDK usage policy](https://code.claude.com/docs/en/agent-sdk/overview)
- [OpenCode provider integrations](https://opencode.ai/docs/providers/)
- [OpenCode SDK](https://opencode.ai/docs/sdk/)
- [Deska coding agents and sign-in](https://deska.dev/docs/coding-agents)
