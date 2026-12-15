# Deploying through Dokploy

The approved destination is the founder's existing Oracle Cloud VPS with Dokploy. `compose.yaml` defines web, a single generation worker, one migration command and a private UTF-8 PostgreSQL service. The Docker image runs web, worker and migrations as a nonroot user. Both web and worker use the same persistent media volume, which also holds Kokoro weights.

1. In Dokploy create a test Compose service for this repository and choose `compose.yaml`. Keep it isolated from existing projects. Set a generated URL-safe `POSTGRES_PASSWORD` through Dokploy's configuration. The app's connection string is constructed inside the project network.
2. Set CPU and memory for web and worker based on VPS headroom. Test on access-controlled endpoints until account authentication and request limits are ready.
3. Attach the staging domain to service `web`, port 3000, using Dokploy with TLS. The worker and database have no published ports. Readiness of PostgreSQL gates migrations. A successful migration gates web and worker. Web exposes `/api/health`; the worker container probes its heartbeat.
4. Check logs and health, then verify manual decks, saved reviews and Kokoro media in a private test deployment. Run measurements on the same CPU architecture as the target Oracle instance before changing any limits.
5. Configure PostgreSQL and volume backups to an approved destination. Rehearse restoration into an isolated project. Retain media and PostgreSQL volumes across application rollback. Do not deploy an old worker alongside a new checkpoint-aware worker.

The base Compose definition is staging material. Keep the Antigravity pilot variables empty in Dokploy. The separate [single-user pilot](AGENT_AUTHENTICATION.md#piloto-web-privado) is an AMD64 Docker option for a loopback-only instance and keeps the provider session in its original host volume. No changes have been made to the Oracle VPS.

Apply migration `011_reader.sql` through `018_english_dictionary.sql` automatically via the existing `migrate` service. On first boot, `migrate` also seeds the bundled English–Spanish dictionary (`data/dictionary/eng-spa.json.gz`, 62,409 headwords) into `vokai_dictionary_entry` inside PostgreSQL so contextual lookups work immediately without requiring an external AI agent. Include the reading, dictionary, and personal vocabulary tables in PostgreSQL backups along with the existing media volume.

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
5. Comprueba `https://tu-dominio/api/health` y abre `/aprender` para importar tu primera novela por enlace.

- [Dokploy Compose services](https://docs.dokploy.com/docs/core/docker-compose)
- [Dokploy backups](https://docs.dokploy.com/docs/core/backups)
