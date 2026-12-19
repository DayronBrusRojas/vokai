# Deploying through Dokploy

The approved destination is the founder's existing Oracle Cloud VPS with Dokploy. `compose.yaml` defines web, a single generation worker, one migration command and a private UTF-8 PostgreSQL service. The Docker image runs web, worker and migrations as a nonroot user. Both web and worker use the same persistent media volume, which also holds Kokoro weights.

1. In Dokploy create a test Compose service for this repository and choose `compose.yaml`. Keep it isolated from existing projects. Set a generated URL-safe `POSTGRES_PASSWORD` through Dokploy's configuration. The app's connection string is constructed inside the project network.
2. Set CPU and memory for web and worker based on VPS headroom. Test on access-controlled endpoints until account authentication and request limits are ready.
3. Attach the staging domain to service `web`, port 3000, using Dokploy with TLS. The worker and database have no published ports. Readiness of PostgreSQL gates migrations. A successful migration gates web and worker. Web exposes `/api/health`; the worker container probes its heartbeat.
4. Check logs and health, then verify manual decks, saved reviews and Kokoro media in a private test deployment. Run measurements on the same CPU architecture as the target Oracle instance before changing any limits.
5. Configure PostgreSQL and volume backups to an approved destination. Rehearse restoration into an isolated project. Retain media and PostgreSQL volumes across application rollback. Do not deploy an old worker alongside a new checkpoint-aware worker.

The private deployment requires an owner. Agent linking is optional. See the instructions below.

Apply migration `011_reader.sql` through `021_personal_access.sql` automatically via the existing `migrate` service. On first boot, `migrate` also seeds the bundled English–Spanish dictionary (`data/dictionary/eng-spa.json.gz`, 62,409 headwords) into `vokai_dictionary_entry` inside PostgreSQL so contextual lookups work immediately without requiring an external AI agent. Include the reading, dictionary, and personal vocabulary tables in PostgreSQL backups along with the existing media volume.

## Uso personal en Oracle Cloud + Dokploy

Para desplegar Vokai como instancia personal (con la app y PostgreSQL dentro del mismo Oracle Cloud VPS en Dokploy):

1. En Dokploy crea un servicio **Docker Compose** apuntando a este repositorio (`main`), archivo `compose.yaml`.
2. Configura las variables de entorno en Dokploy:
   - `POSTGRES_PASSWORD`: contraseña segura URL-safe (solo letras y números, sin `@`, `/`, `#`, `%`).
   - `VOKAI_PERSONAL_WORKSPACE_ID`: un UUID fijo (por ejemplo generado con `uuidgen` o `node -e "console.log(crypto.randomUUID())"`) para compartir tus lecturas, capítulos, progreso y vocabulario entre computadora y celular.
   - `VOKAI_SECURE_COOKIE=1` (cuando uses HTTPS con dominio en Dokploy; usa `0` solo para pruebas temporales por HTTP).
   - Opcional según la RAM de tu VPS Oracle (por ejemplo instancia ARM Ampere A1 con 6–24 GB RAM): `VOKAI_WEB_MEMORY=1g`, `VOKAI_WORKER_MEMORY=2g`, `VOKAI_MEDIA_PARALLEL=1`.
3. En **Domains** de Dokploy, vincula tu dominio HTTPS al servicio `web`, puerto `3000`. Activa protección de acceso (BasicAuth en Dokploy/Traefik, Cloudflare Access o Tailscale) si configuras `VOKAI_PERSONAL_WORKSPACE_ID`.
4. Pulsa **Deploy**: Dokploy levantará `db` (PostgreSQL 16 UTF-8 en Oracle), ejecutará `migrate` (creando tablas + cargando el diccionario inglés–español), y arrancará `web` + `worker` (audio Kokoro + tarjetas).
5. Comprueba `https://tu-dominio/api/health` y configura la cuenta antes de abrir `/aprender`.

- [Dokploy Compose services](https://docs.dokploy.com/docs/core/docker-compose)
- [Dokploy backups](https://docs.dokploy.com/docs/core/backups)

## Cuenta privada

Ejecuta las migraciones. Configura `VOKAI_PERSONAL_WORKSPACE_ID` con el UUID del espacio que ya contiene las lecturas. Genera uno nuevo solo para una biblioteca vacía. El identificador por sí solo no concede acceso. Configura `VOKAI_SECURE_COOKIE=1` en HTTPS. El modo HTTP admite el inicio de sesión únicamente en loopback.

El comando de operador recibe un objeto JSON con los campos `email` y `password` por entrada estándar. Usa un gestor de secretos con una tubería privada, sin argumentos con credenciales. Para Compose, ejecuta `docker compose exec -T web node scripts/owner.ts`. En desarrollo local usa `node --env-file=.env.local scripts/owner.ts`. La contraseña debe tener de 10 a 256 caracteres. Repetir el comando con el mismo correo y espacio cambia la contraseña e invalida las sesiones. La base guarda un verificador scrypt y resúmenes de las sesiones. Respáldala como información privada. La sesión dura siete días. **Ajustes → Cerrar sesión** revoca la del dispositivo.

Verifica que sin sesión las rutas de la aplicación redirigen a `/login` y las API de datos devuelven 401. El proceso publica un estado mínimo en `/api/health`. Evita almacenar cabeceras, solicitudes, cookies o consultas en los registros del proxy. No restaures una versión sin autenticación en un dominio accesible.

### Agente opcional de una instancia personal

En Dokploy, configura fuera del repositorio `/etc/dokploy/vokai-private/pilot.env` (propietario root y permisos 0600) para esta única instalación. Define `VOKAI_AGENT_PILOT_ORIGIN` como el origen HTTPS exacto sin barra final, `VOKAI_AGENT_PILOT_URL=http://antigravity:3812` y un secreto aleatorio exclusivo de servicio de 32 bytes o más en `VOKAI_AGENT_PILOT_TOKEN`. Vuelve a desplegar. Sin ese archivo, el servicio termina y el piloto queda deshabilitado. No publiques puertos ni montes el perfil en la web o el worker. La imagen verifica el SHA-512 del paquete oficial de la arquitectura antes de instalarlo.

En **Ajustes → Tus agentes → Antigravity**, inicia una autorización nueva de Google para el volumen del VPS. Conserva las credenciales en el agente oficial. El mismo `pilot.env` habilita el servicio `codex` en `http://codex:3813`; en **OpenAI Codex**, conecta tu cuenta con el [código de dispositivo](AGENT_AUTHENTICATION.md#piloto-privado-de-codex). El flujo de ChatGPT alojado para terceros sigue pendiente de autorización.

El servicio `claude` es opcional y está detrás del perfil de Compose `claude`. Arráncalo con `docker compose --profile claude up -d claude`, inicia sesión como operador con `docker compose exec -it claude claude auth login` y añade `VOKAI_CLAUDE_PILOT_URL=http://claude:3814` a `pilot.env`. Sin esa variable, Claude Code queda deshabilitado. [Claude Code](AGENT_AUTHENTICATION.md#piloto-privado-de-claude-code)

La migración `028_agent_connections.sql` asigna un identificador a cada conexión sin mover sesiones ni volúmenes. Para añadir otro perfil aislado del mismo proveedor, crea otro servicio con su propio volumen y declara `VOKAI_AGENT_PROFILES=nombre=proveedor@http://servicio:puerto` en la web y el worker. Cada perfil pertenece a un solo propietario. [Conexiones](engineering/agent-connections.md)
