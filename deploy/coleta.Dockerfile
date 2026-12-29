# syntax=docker/dockerfile:1.7
# Importador da agenda (workers/coleta) para rodar como CronJob no cluster:
#   docker build -f deploy/coleta.Dockerfile -t farol-coleta:local .
#   docker run --rm -e SUPABASE_URL=… -e SUPABASE_SECRET_KEY=… farol-coleta:local mapas-tec-br
# Contexto = raiz do monorepo. O argumento é o slug da instância no catálogo.
# SUPABASE_URL e SUPABASE_SECRET_KEY só em tempo de execução: nada de segredo
# nesta imagem, nem como build arg.

FROM node:26.10.0-bookworm-slim AS deps
WORKDIR /repo
RUN npm install --global pnpm@12.18.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/tsconfig/package.json packages/tsconfig/package.json
COPY workers/coleta/package.json workers/coleta/package.json
RUN pnpm install --frozen-lockfile --strict-peer-dependencies --prod --filter @farol/coleta

FROM node:26.10.0-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /repo/workers/coleta
# workers/coleta/node_modules são links para a store virtual em /repo/node_modules.
COPY --from=deps /repo/node_modules /repo/node_modules
COPY --from=deps /repo/workers/coleta/node_modules ./node_modules
COPY workers/coleta/package.json ./
COPY workers/coleta/src ./src
USER node
ENTRYPOINT ["node", "src/importar.ts"]
