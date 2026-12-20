FROM node:24-bookworm-slim

ARG TARGETARCH
# Google updater manifest, linux_amd64 1.5.28.
ARG AGY_ARCHIVE=https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.28-5974023193100288/linux-x64/cli_linux_x64.tar.gz
ARG AGY_SHA512=011437903a2f6ecd91e7ad84730a8601429ae143efdbd3ffe1878147674bd5d083a692d6af5324dd85bb81806d7e78deacf0b97b2cb24e5a75711699597ebc11
# Google's linux_arm64 updater manifest for CLI 1.6.0.
ARG AGY_ARM_ARCHIVE=https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.0-6289397793030144/linux-arm/cli_linux_arm64.tar.gz
ARG AGY_ARM_SHA512=ca6f71b519e4d00c010dc15895c49eddf51cd7701cd2a8c2629b2fa29d5e5f383600988d18f240531cf4318561315e2f133e51cb92d6e7b28043a152de8a4564
RUN case "$TARGETARCH" in arm64) export AGY_ARCHIVE="$AGY_ARM_ARCHIVE" AGY_SHA512="$AGY_ARM_SHA512" ;; amd64) : ;; *) exit 1 ;; esac \
    && apt-get update \
    && apt-get install --no-install-recommends -y ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && node --input-type=module -e 'import { createHash } from "node:crypto"; import { writeFileSync } from "node:fs"; const response = await fetch(process.env.AGY_ARCHIVE, { signal: AbortSignal.timeout(90000) }); if (!response.ok) process.exit(1); const bytes = Buffer.from(await response.arrayBuffer()); if (createHash("sha512").update(bytes).digest("hex") !== process.env.AGY_SHA512) process.exit(1); writeFileSync("/tmp/agy.tar.gz", bytes);' \
    && tar -xzf /tmp/agy.tar.gz -C /tmp antigravity \
    && install -m 0755 /tmp/antigravity /usr/local/bin/agy \
    && rm /tmp/agy.tar.gz /tmp/antigravity \
    && install -d -m 0700 -o node -g node /home/node/.gemini/antigravity-cli /workspace
COPY --chown=node:node deploy/antigravity/settings.json /home/node/.gemini/antigravity-cli/settings.json
COPY --chown=node:node deploy/antigravity/settings.json /pilot/settings.json
COPY --chown=node:node deploy/antigravity/acp.mjs deploy/antigravity/server.mjs /pilot/deploy/antigravity/
COPY --chown=node:node deploy/shared/pilot-handler.mjs deploy/shared/catalog.mjs /pilot/deploy/shared/
COPY --chown=node:node prompts /pilot/prompts

WORKDIR /workspace
USER node
ENTRYPOINT ["agy"]
