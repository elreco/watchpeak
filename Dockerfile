FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html offline.html tsconfig.json vite.config.ts ./
COPY public public
COPY src src
COPY server server
COPY shared shared
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
# Keep the native image pipeline's allocator small on shared Linux machines.
ENV NODE_ENV=production MALLOC_ARENA_MAX=2
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY --from=build /app/dist-ssr dist-ssr
COPY --from=build /app/shared shared
COPY --from=build /app/server server
COPY scripts/imdb-sync.ts scripts/imdb-sync.ts
USER node
EXPOSE 8080
CMD ["node","server/index.ts","--production"]
