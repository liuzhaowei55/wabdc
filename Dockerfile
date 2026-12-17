# syntax=docker/dockerfile:1
# 我爱背单词 · 生产镜像（Next.js standalone + better-sqlite3），所有可变数据都在 /app/data
# 构建方式参考官方示例 vercel/next.js/examples/with-docker：deps → builder → runner，
# runner 只复制 .next/standalone 与 .next/static，镜像里不含全量 node_modules。

FROM node:26-trixie-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.29.0
WORKDIR /app

# 全量依赖：仅用于构建（含 devDependencies）
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# 构建：next build（output: standalone）+ 打包迁移脚本
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build \
 && pnpm exec esbuild scripts/migrate.mts --bundle --platform=node --format=esm --external:better-sqlite3 --outfile=/app/migrate.mjs \
 && rm -rf .next/cache .next/standalone/data \
 && find .next/standalone -path '*/better-sqlite3/prebuilds/*' -name '*.node' ! -name 'linux-*.node' -delete

# 运行时：基础镜像（不含 pnpm/build 工具链），只放 standalone 产物
FROM node:26-trixie-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=Asia/Shanghai \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=builder /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/migrate.mjs ./migrate.mjs
COPY --from=builder --chown=node:node /app/drizzle ./drizzle
COPY --from=builder --chown=node:node /app/scripts/backup.mjs ./scripts/backup.mjs
COPY --chown=node:node scripts/docker-entrypoint.sh ./docker-entrypoint.sh

# 确保没有本地残留数据，并给 node 用户准备数据目录（挂载 /app/data 时由入口脚本修正权限）
RUN chmod +x ./docker-entrypoint.sh \
 && rm -rf /app/data \
 && mkdir -p /app/data/logs /app/data/backups \
 && chown -R node:node /app/data

VOLUME ["/app/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# 入口脚本：root 修正 /app/data 权限 → 降权 node → migrate.mjs（含自动生成密钥/升级前备份）→ exec server.js
CMD ["/app/docker-entrypoint.sh"]