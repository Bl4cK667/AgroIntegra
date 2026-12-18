# Build multi-stage da API NestJS (monorepo npm workspaces).
# Contexto de build esperado: raiz do repositório (`docker build -f apps/api/Dockerfile .`).

# ---------------------------------------------------------------------------
# Stage 1: build TypeScript (NestJS) + Prisma Client
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS builder

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY apps/desktop/package.json ./apps/desktop/
COPY packages/map-styles/package.json ./packages/map-styles/

RUN npm ci --workspace=apps/api --include-workspace-root=false

COPY packages ./packages
COPY apps/api ./apps/api

RUN npm run -w apps/api db:generate \
  && npm run -w apps/api build

# ---------------------------------------------------------------------------
# Stage 2: somente dependências de produção + CLI isolada do Prisma (migrate deploy)
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS prod-deps

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY apps/desktop/package.json ./apps/desktop/
COPY packages/map-styles/package.json ./packages/map-styles/

RUN npm ci --workspace=apps/api --include-workspace-root=false --omit=dev \
  && mkdir -p /app/apps/api/node_modules /opt/prisma-cli \
  && npm --prefix /opt/prisma-cli install --no-audit --no-fund prisma@6.19.3

# ---------------------------------------------------------------------------
# Stage 3: imagem final enxuta de runtime
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

WORKDIR /app

COPY --chown=node:node package.json ./
COPY --chown=node:node apps/api/package.json ./apps/api/
COPY --chown=node:node packages ./packages
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod-deps --chown=node:node /opt/prisma-cli /opt/prisma-cli
COPY --from=builder --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
# map-styles compilado no builder (prebuild da API): a API usa no KML.
COPY --from=builder --chown=node:node /app/packages/map-styles/dist ./packages/map-styles/dist
COPY --from=builder --chown=node:node /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=node:node /app/apps/api/assets ./apps/api/assets

USER node
WORKDIR /app/apps/api

# A API lê process.env.PORT (padrão 3001; plataformas como Render injetam PORT automaticamente).
EXPOSE 3001

CMD ["sh", "-c", "/opt/prisma-cli/node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
