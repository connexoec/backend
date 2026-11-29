# syntax=docker/dockerfile:1.7
ARG NODE_VERSION=24-alpine

# ── deps: dependencias completas para compilar ───────────────────────
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
COPY prisma.*.config.ts ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# ── build: compila TypeScript y deja solo dependencias de producción ─
FROM deps AS build
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod --ignore-scripts

# ── runtime: imagen mínima, usuario sin privilegios ──────────────────
FROM node:${NODE_VERSION} AS runtime
ENV NODE_ENV=production
# Zona horaria de negocio: las métricas cortan por mes calendario en Ecuador.
ENV TZ=America/Guayaquil
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/health/live" || exit 1
CMD ["node", "dist/main.js"]
