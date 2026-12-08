# Image backend dan migrator (docs/02_arsitektur/DEPLOYMENT.md §3.2). Bangun dari akar repo:
#   docker build -f deploy/docker/backend.Dockerfile --target backend  -t siakad-backend .
#   docker build -f deploy/docker/backend.Dockerfile --target migrator -t siakad-migrator .
# Node 20 sudah melewati masa dukungan (April 2026); versinya cukup diubah di ARG NODE_VERSION bersama CLAUDE.md §1.
ARG NODE_VERSION=20
FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@10.23.0
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --frozen-lockfile --offline
RUN pnpm prisma generate --schema database/prisma/yayasan/schema.prisma \
 && pnpm prisma generate --schema database/prisma/jenjang/schema.prisma
RUN pnpm --filter '@siakad/backend...' build
# --legacy wajib di pnpm 10. test -f menggagalkan build jika output nest berpindah ke dist/src/.
RUN pnpm --filter @siakad/backend deploy --legacy --prod /out \
 && test -f /out/dist/main.js && test -d /out/dist/generated/jenjang && test -f /out/assets/logo-bintar-biru.png

# Migrator menyimpan devDependencies karena butuh Prisma CLI dan database/.
FROM build AS migrator
CMD ["pnpm", "db:deploy"]

FROM base AS backend
RUN npm install -g pm2@7.1.1
COPY --from=build /out ./
COPY apps/backend/ecosystem.config.js ./
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["pm2-runtime", "ecosystem.config.js"]
