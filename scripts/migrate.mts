// 服务端数据库迁移（容器启动 / pnpm db:migrate 自动执行，幂等）：
// 1) 升级前自动快照（已有表且版本落后时）→ data/backups/pre-migrate-*.db
// 2) 自定义表：src/lib/migrations.ts，按 PRAGMA user_version 逐版本补齐（支持 A→D 跨版本直跳）
// 3) better-auth 表：getMigrations(auth.options) 自动对齐到当前依赖所需结构
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { LATEST_VERSION } from "../src/lib/migrations";

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "app.db");

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// 升级前自动备份：只有「库已存在、有业务表、版本落后」才做，全新空库跳过
if (fs.existsSync(dbPath)) {
  const pre = new Database(dbPath);
  try {
    const cur = Number(pre.pragma("user_version", { simple: true }) ?? 0);
    const tables = pre
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all();
    const authMissing = !tables.some((t) => (t as { name: string }).name === "user");
    if (tables.length > 0 && (cur < LATEST_VERSION || authMissing)) {
      const backupDir = path.join(dataDir, "backups");
      fs.mkdirSync(backupDir, { recursive: true });
      const dest = path.join(backupDir, `pre-migrate-v${cur}-to-v${LATEST_VERSION}-${stamp()}.db`);
      await pre.backup(dest);
      console.log(`pre-migrate backup → ${path.relative(process.cwd(), dest)}`);
    }
  } finally {
    pre.close();
  }
}

// 动态导入：确保上面的快照在 server-db 打开连接并自动迁移之前完成
const { auth } = await import("../src/lib/auth");
const { sqlite } = await import("../src/lib/server-db");
// 幂等兜底：导入 server-db 时已跑过一次自定义表迁移
sqlite.pragma("busy_timeout = 5000");
const v = (await import("../src/lib/migrations")).runMigrations(sqlite);
console.log(`app tables migrated → data/app.db (schema v${v}, latest v${LATEST_VERSION})`);

const { getMigrations } = await import("better-auth/db/migration");
const { runMigrations: runAuthMigrations } = await getMigrations(auth.options);
await runAuthMigrations();
console.log("auth tables migrated → data/app.db");
