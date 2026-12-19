# 牛津背单词（Oxford 3000–5000）

移动端优先的背单词应用：闪卡 + 拼写 + SM-2 间隔重复，黑白极简风格。含账号服务与 SQLite 后端，学习进度云端同步。

## 功能

- **账号**：邮箱密码注册/登录（better-auth），30 天会话；配置 `ADMIN_EMAIL` 时仅该邮箱为管理员，未配置时首个注册用户为管理员；**登录可选**——游客可完整离线学习
- **local-first**：IndexedDB 是本机真值，UI 永不等待网络；服务端仅为同步中继 + 统计汇聚。冲突按统一 LWW 规则收敛（last 新者胜，同时间戳比 deviceId）；review_events 追加幂等；每日统计按设备计数跨设备求和
- **离线**：Service Worker 离线壳 + 词库缓存，冷启动离线可用；打分入 outbox，联网自动补传（指数退避）；游客数据首登自动归属账号
- **今日任务**：到期复习 + 每日新词（5–50 可调），连续打卡统计
- **闪卡学习**：认识 / 模糊 / 不认识三档打分，不认识的词会话内重排
- **拼写测试**：听发音 + 看中文释义拼单词，自动纠错
- **词库浏览**：4957 词，按 CEFR（A1–C1）筛选，支持英文/中文搜索，词条详情含英美音标、真人发音、英文释义、例句、中文释义
- **统计**：已学/掌握/学习中、近 14 天复习量（跨设备聚合）、各级别进度

## 后端

- Next.js API Routes + better-sqlite3，数据库 `data/app.db`（WAL）
- 表：`user/session/account/verification`（better-auth）+ `reviews`（每用户每词记忆状态，含 device）+ `review_events`（每次打分明细：单词/评分/模式/是否新词/时间戳，统计原料）+ `daily_stats`（按设备每日计数）
- 接口：
  - `POST /api/sync` 推送 `{events, reviews, days}`（events clientId 幂等；reviews 统一 LWW：last 新者胜、同时间戳比 deviceId；days 按设备取 max）
  - `GET /api/sync` 拉取当前用户全部 reviews + days，客户端同规则合并
  - `GET /api/admin/stats` 管理员统计：用户数/总复习次数/活跃天数/近 14 天明细/高频错词 Top50/分用户汇总
- 原始数据可直接 SQL 查询 `data/app.db`

## 配置与数据目录

所有本地可变的文件都集中在 `data/`。**备份/迁移只需带上运行时数据（`.env`、`app.db`、`backups/`、`logs/`）**；抓词缓存体积大且可重新生成，不需要备份：

| 路径                                    | 内容                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `data/.env`                             | 配置（由 `data/.env.example` 复制而来；`.env.example` 入库，`.env` 不入库） |
| `data/app.db`（+ `-wal`/`-shm`）        | SQLite 数据库（账号 + 学习进度 + 统计）                                     |
| `data/backups/`                         | `pnpm db:backup` 生成的数据库快照                                           |
| `data/logs/`                            | 运行日志                                                                    |
| `data/cache/`、`data/ecdict-sqlite/` 等 | 仅数据抓取脚本用到的可重建缓存/源词典（约 1GB），运行时不依赖，无需备份     |

```
# data/.env
BETTER_AUTH_SECRET=...                   # openssl rand -hex 32
BETTER_AUTH_URL=http://localhost:3000    # 部署时改为实际访问地址（如 https://vocab.example.com 或 http://192.168.x.x:3000）
ADMIN_EMAIL=                             # 留空则首个注册用户为管理员
TRUSTED_ORIGINS=                         # 额外可信来源（逗号分隔），手机走局域网 IP 时把 http://<IP>:3000 填进来
```

## 本地运行

```bash
pnpm install
cp data/.env.example data/.env   # 首次：填好 BETTER_AUTH_SECRET 等
pnpm db:migrate                  # 初始化 auth 表（自定义表随服务启动自动建；重复执行安全）
pnpm dev                         # http://localhost:3000
pnpm build && pnpm start         # 生产模式（服务端运行时自动加载 data/.env）
pnpm db:backup                   # 运行中也能热备份 → data/backups/app-<时间戳>.db
```

## Docker 部署（推荐用于迁移/备份）

```bash
# 1. 构建并启动（免配置：不需要提前创建 data/.env；首次启动自动生成密钥写入 data/.env，自动建表/迁移，幂等）
docker compose up -d --build
# 2. 查看状态 / 日志
docker compose ps
docker compose logs -f app

# 备份（在线一致性快照）
docker compose exec app node scripts/backup.mjs   # → data/backups/app-<时间戳>.db
# 或直接拷贝 data/backups/ 下最新文件

# 恢复
docker compose stop app
cp data/backups/app-<时间戳>.db data/app.db && rm -f data/app.db-wal data/app.db-shm
docker compose start app

# 迁移到另一台机器：带上运行时 data/（.env、app.db、backups、logs）、docker-compose.yml / 代码，执行
docker compose up -d --build   # 或把已构建镜像 docker save wabdc:latest | gzip > wabdc.tar.gz 传过去 docker load
```

- 镜像内 `/app/data` 为唯一数据卷（`VOLUME /app/data`），代码在镜像里只读使用；升级只换镜像，数据不动。
- **免配置**：`docker compose up -d` 或 `docker run -v <目录>:/app/data` 即可。首次启动若未设置 `BETTER_AUTH_SECRET`，`migrate.mjs` 自动生成随机密钥并写入 `data/.env`（权限 600），之后重启沿用同一密钥；已有 `data/.env` 会被加载但不被覆盖。
- 端口 3000；默认 `BETTER_AUTH_URL=http://localhost:3000`，本机与私有局域网（`localhost`、`127.0.0.1`、`10.*`、`172.16-31.*`、`192.168.*` 任意端口）默认作为可信来源，同一 WiFi 手机访问无需配置。对外域名部署时再通过环境变量或 `data/.env` 设置 `BETTER_AUTH_URL` 和 `TRUSTED_ORIGINS`（环境变量优先级高于 `data/.env`）。
- 基础镜像 `node:26-trixie-slim`：Node.js 26 LTS + Debian 13；容器内 `TZ=Asia/Shanghai`，健康检查为 `GET /`。
- 镜像按 Next.js 官方 with-docker 示例构建：`next.config.ts` 开启 `output: "standalone"`，runner 只复制 `.next/standalone`、`.next/static`、`public`、`drizzle/` 迁移文件和迁移脚本（不再是全量 `node_modules`）；原生模块 `better-sqlite3` 通过 `outputFileTracingIncludes` 显式包含，且只保留 Linux 预编译二进制。
- 容器以非 root 的 `node` 用户运行：入口脚本 `scripts/docker-entrypoint.sh` 先以 root 修正 `/app/data` 权限再降权，迁移完成后 `exec` 启动 `server.js`，SIGTERM 可直达 Next 进程。
- **架构**：`pnpm docker:push` 默认构建 `linux/amd64`（云服务器架构，在 Apple Silicon 上自动走模拟构建），可用 `IMAGE_PLATFORM` 覆盖（如 `linux/arm64`）；如本机 `docker` 缺少 compose 插件（如 Kiri 的 docker），可直接用二进制：`docker build --platform linux/amd64 -t wabdc:local .`，`docker run -d --name wabdc -p 3000:3000 -v "$PWD/data:/app/data" --restart unless-stopped wabdc:local`。

### 镜像发布（版本号规则）

- 镜像只按 `package.json` 的 `version` 打 tag 推送，**不推 `latest`**；仓库地址 `registry.cn-hongkong.aliyuncs.com/liuzhaowei55/wabdc`。
- 每次需要推送前检查并提升 `package.json` 的 `version`（语义化：修 bug 升 patch、加功能升 minor、破坏性升级 major），例如 `0.0.1 → 0.0.2`。
- 执行 `pnpm docker:push`：自动构建 `wabdc:<version>`（默认 `linux/amd64` 并校验镜像架构）、检查远端同名 tag（已存在则拒绝，强制先升版本）、推送到 `<仓库>:<version>`。可用 `IMAGE_REPO` / `IMAGE_PLATFORM` 覆盖。
- 线上更新：`docker pull <仓库>:<version>`，停旧容器、用同一个 `data/` 卷启动新版本镜像。

## Schema 升级（迁移）

**服务端 SQLite（`data/app.db`）** 分两类表，各自版本化、幂等：

- 业务表（`reviews` / `review_events` / `daily_stats`）：使用 Drizzle 迁移，schema 在 `src/db/app-schema.ts`，迁移文件在 `drizzle/`（`drizzle-kit generate` 生成，`__drizzle_migrations` 记录已应用版本）；`runMigrations()` 调 Drizzle migrator，在 `server-db.ts` 打开连接时自动跑——无论旧库落后多少个版本都一次补齐（A→B→C→D 直接切 D 镜像即可，无需起中间版本），失败整体回滚；基线迁移使用 `IF NOT EXISTS`，旧库（无 `__drizzle_migrations`）无损接入，更老的缺 `device` 列库会自动补列。
  - 新增变更：修改 `src/db/app-schema.ts` 后执行 `pnpm exec drizzle-kit generate`，**不修改已发布的迁移**；风格上只做加法（`CREATE TABLE/INDEX`、`ALTER TABLE ADD COLUMN` 带默认值），删改走「先加新 → 回填 → 下版本清理」。
  - 每次变更在 `scripts/verify-migrations.mts` 补断言：`pnpm verify:migrate`（全新库 / 旧库接入 / 旧库补列 / 幂等 / A→D 跨多版本直跳 / 失败回滚）。
- better-auth 表（`user` / `session` / `account` / `verification`）：仍由 `scripts/migrate.mts` 调 `getMigrations(auth.options)` 按当前实际表结构自动补齐差异（同样支持跳版本）；`pnpm db:migrate` 或 Docker 容器启动时执行（`node migrate.mjs`），且 `migrate.mjs && next start` 保证迁移成功前不对外服务。
- 升级前自动快照：`migrate.mjs` 发现库已有表且迁移落后（或缺少 auth 表）时，先用 SQLite 在线 backup 写 `data/backups/pre-migrate-v<旧>-to-v<新>-<时间戳>.db`，再做迁移；全新空库跳过。

**客户端 IndexedDB（Dexie，本地真值）**：`src/lib/db.ts` 里升 `this.version(n)`：

- 新增表/索引直接加；**不能改已有表的主键**（会抛 `UpgradeError` 并关库），需删旧表 + 建新表 + 在 `.upgrade(tx)` 里拷贝（参考 v3/v5 的 `days → dayLogs`）。
- 数据回填写在 `.upgrade()`，容错给默认值；Service Worker 缓存版本取自 `package.json` 的 `version`，发布升版本号时会自动清旧缓存。
- `/api/sync` 协议保持向后兼容（新字段可选、给默认值），兼容长期不更新的旧客户端；`scripts/verify.mjs` 含旧库升级用例。

**升级流程（任意旧镜像 → 最新镜像，无需中间版本/人工步骤）**：停旧镜像 → 用同一个 `data/` 卷启动新镜像（启动日志自动完成 `pre-migrate backup`、自定义表逐版本迁移、better-auth 表对齐）→ 看 `docker logs` 确认版本行 → 出问题用旧镜像 + 自动快照恢复 `data/app.db`（同时删除 `data/app.db-wal`、`data/app.db-shm`）。镜像建议打版本 tag 便于回滚；也可在升级前额外执行 `pnpm db:backup` 手动留档。

## 数据来源

| 内容                                   | 来源                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 单词 / 词性 / CEFR 等级 / 英美发音 mp3 | [Oxford 3000 & 5000 官方词表](https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000) |
| 英美音标 / 英文释义 / 例句             | Oxford Learner's Dictionaries 词条详情页                                                            |
| 中文释义                               | [ECDICT](https://github.com/skywind3000/ECDICT)（开源，MIT）                                        |

发音为牛津官网音频直链，离线或加载失败时回退浏览器 TTS。词库版权归牛津大学出版社所有，本项目仅供个人学习使用。

## 开发

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm build && pnpm start
```

## 数据更新（构建期）

```bash
# 1. 抓取牛津词表 + 详情页（约 10 分钟，限流 5 并发，支持断点续传，缓存在 data/cache/）
pnpm tsx scripts/fetch-oxford.ts

# 2. 合并 ECDICT 中文释义（首次需下载完整词典，约 207MB）
curl -L -o data/ecdict-sqlite-28.zip \
  https://github.com/skywind3000/ECDICT/releases/download/1.0.28/ecdict-sqlite-28.zip
unzip -o data/ecdict-sqlite-28.zip -d data/ecdict-sqlite
node scripts/merge-zh.mjs

# 3. PWA 图标
node scripts/gen-icons.mjs
```

产物：`public/data/oxford-vocab.json`（完整词库源文件）；抓词/合并脚本会自动生成 `public/data/oxford-vocab-index.json`（首屏、统计、列表、搜索使用的轻量索引）和 `public/data/vocab/<level>.json`（按 CEFR 级别拆分的词条详情，闪卡与详情按需加载并由 Service Worker 预缓存）。手动重建可执行 `pnpm vocab:split`。

## 验证

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm fmt:check
pnpm verify:migrate
pnpm build
pnpm start &
node scripts/verify.mjs   # Playwright iPhone 视口跑核心流程，截图存 data/shots/
```

GitHub Actions 会在 push / PR 时自动执行前四项检查（`.github/workflows/ci.yml`）。

## 技术栈

Next.js 16（App Router，全静态路由）· shadcn/ui（base-ui · rhea）· Tailwind CSS 4 · Dexie（IndexedDB）· Inter · Docker 镜像 Node.js 26 LTS（Debian 13）
