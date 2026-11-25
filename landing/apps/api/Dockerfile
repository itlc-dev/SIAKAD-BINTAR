FROM node:20-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.23.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/cms-types/package.json packages/cms-types/tsconfig.json packages/cms-types/
COPY apps/api/package.json apps/api/tsconfig.json apps/api/

RUN pnpm install --frozen-lockfile || pnpm install
COPY database/prisma/ database/prisma/
COPY packages/cms-types/src/ packages/cms-types/src/
COPY apps/api/src/ apps/api/src/
COPY apps/api/scripts/ apps/api/scripts/
RUN pnpm --filter @bintar-cms/api build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/cms-types ./packages/cms-types
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/src/generated ./apps/api/dist/generated
COPY --from=builder /app/database ./database
COPY assets-bawaan ./assets-bawaan

EXPOSE 3100
CMD ["node", "apps/api/dist/main.js"]
