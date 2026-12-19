FROM node:24-bookworm-slim

# Official Anthropic Claude Code CLI, pinned to the version whose flags Vokai
# verified with `claude --help`. The operator signs in inside this container
# with `claude auth login`; Vokai never relays Claude credentials.
ARG CLAUDE_CODE_VERSION=2.1.318
RUN apt-get update \
    && apt-get install --no-install-recommends -y ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-fund --no-audit "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
    && npm cache clean --force \
    && install -d -m 0700 -o node -g node /home/node/.claude /workspace
COPY --chown=node:node deploy/claude/claude.mjs deploy/claude/server.mjs /pilot/deploy/claude/
COPY --chown=node:node deploy/shared/pilot-handler.mjs /pilot/deploy/shared/
COPY --chown=node:node prompts /pilot/prompts

ENV CLAUDE_CONFIG_DIR=/home/node/.claude
WORKDIR /workspace
USER node
ENTRYPOINT ["node", "/pilot/deploy/claude/server.mjs"]
