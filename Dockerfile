# syntax=docker/dockerfile:1
# 我爱背单词 · 生产镜像（Next.js + better-sqlite3），所有可变数据都在 /app/data

FROM node:26-trixie-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.29.0
WORKDIR /app

# 全量依赖：用于构建；构建期不需要 data/.env
FROM base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build \
 && pnpm exec esbuild scripts/migrate.mts --bundle --platform=node --format=esm --external:better-sqlite3 --outfile=/app/migrate.mjs

# 运行时依赖：只要生产依赖（含 better-sqlite3 原生模块）
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:26-trixie-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=Asia/Shanghai \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/migrate.mjs ./migrate.mjs
COPY scripts/backup.mjs ./scripts/backup.mjs

RUN mkdir -p /app/data/logs
VOLUME ["/app/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# 启动时自动建表（幂等），再起 Next 服务
CMD ["sh", "-c", "node migrate.mjs && node node_modules/next/dist/bin/next start -H 0.0.0.0 -p 3000"]