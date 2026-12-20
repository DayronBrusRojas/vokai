FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --no-audit --no-fund
COPY . .
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && APP_DATA_DIR=/tmp/vokai-landing-audio npm run landing:audio \
    && rm -rf /tmp/vokai-landing-audio /var/lib/apt/lists/*
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production APP_DATA_DIR=/var/lib/vokai
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/lib/vokai && chown node:node /var/lib/vokai
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
