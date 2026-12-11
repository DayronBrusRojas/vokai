# Deploying through Dokploy

The approved destination is the founder's existing Oracle Cloud VPS with Dokploy. `compose.yaml` defines web, a single generation worker, one migration command and a private UTF-8 PostgreSQL service. The Docker image runs web, worker and migrations as a nonroot user. Both web and worker use the same persistent media volume, which also holds Kokoro weights.

1. In Dokploy create a test Compose service for this repository and choose `compose.yaml`. Keep it isolated from existing projects. Set a generated URL-safe `POSTGRES_PASSWORD` through Dokploy's configuration. The app's connection string is constructed inside the project network.
2. Set CPU and memory for web and worker based on VPS headroom. Test on access-controlled endpoints until account authentication and request limits are ready.
3. Attach the staging domain to service `web`, port 3000, using Dokploy with TLS. The worker and database have no published ports. Readiness of PostgreSQL gates migrations. A successful migration gates web and worker. Web exposes `/api/health`; the worker container probes its heartbeat.
4. Check logs and health, then verify manual decks, saved reviews and Kokoro media in a private test deployment. Run measurements on the same CPU architecture as the target Oracle instance before changing any limits.
5. Configure PostgreSQL and volume backups to an approved destination. Rehearse restoration into an isolated project. Retain media and PostgreSQL volumes across application rollback. Do not deploy an old worker alongside a new checkpoint-aware worker.

The base Compose definition is staging material. Keep the Antigravity pilot variables empty in Dokploy. The separate [single-user pilot](AGENT_AUTHENTICATION.md#piloto-web-privado) is an AMD64 Docker option for a loopback-only instance and keeps the provider session in its original host volume. No changes have been made to the Oracle VPS.

Apply migration `011_reader.sql` through the existing migration job before enabling the reader. Include the reading and personal vocabulary tables in PostgreSQL backups along with the existing media volume. Smoke-test selectable-text PDF and EPUB uploads, private reader WAV delivery and restoration of reading position on the target platform. Record the CPU and memory footprint of the worker and the web process during Kokoro synthesis. Keep staging private while the workspace uses a browser cookie as its local identity.

- [Dokploy Compose services](https://docs.dokploy.com/docs/core/docker-compose)
- [Dokploy backups](https://docs.dokploy.com/docs/core/backups)
