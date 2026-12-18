FROM node:24-bookworm-slim

# Official OpenAI Codex CLI, pinned to the version whose flags Vokai verified.
ARG CODEX_VERSION=0.177.3
RUN apt-get update \
    && apt-get install --no-install-recommends -y ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-fund --no-audit "@openai/codex@${CODEX_VERSION}" \
    && npm cache clean --force \
    && install -d -m 0700 -o node -g node /home/node/.codex /workspace
COPY --chown=node:node deploy/codex/codex.mjs deploy/codex/server.mjs deploy/shared/learning-prompt.mjs /pilot/
COPY --chown=node:node prompts /pilot/prompts

WORKDIR /workspace
USER node
ENTRYPOINT ["node", "/pilot/server.mjs"]
