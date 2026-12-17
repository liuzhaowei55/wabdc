// 服务端数据库迁移（容器启动 / pnpm db:migrate 自动执行，幂等）：
// 1) 升级前自动快照（已有表且版本落后时）→ data/backups/pre-migrate-*.db
// 2) 业务表：Drizzle 迁移（drizzle/ + src/lib/migrations.ts，支持 A→D 跨版本直跳）
// 3) better-auth 表：getMigrations(auth.options) 自动对齐到当前依赖所需结构
import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { appliedMigrationCount, migrationCount, runMigrations } from "../src/lib/migrations";

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "app.db");

// 免配置启动：缺少 BETTER_AUTH_SECRET（或仍是占位符）时自动生成并持久化到 data/.env，
// 之后重启沿用同一密钥，会话不失效；已有配置不覆盖。
const SECRET_PLACEHOLDER = "replace-with-random-64-hex";
function ensureAuthSecret() {
  const cur = process.env.BETTER_AUTH_SECRET?.trim();
  if (cur && cur !== SECRET_PLACEHOLDER) return;
  const secret = crypto.randomBytes(32).toString("hex");
  const envFile = path.join(dataDir, ".env");
  fs.mkdirSync(dataDir, { recursive: true });
  let text = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
  if (/^BETTER_AUTH_SECRET=.*$/m.test(text)) {
    text = text.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${secret}`);
  } else {
    text += `${text && !text.endsWith("\n") ? "\n" : ""}BETTER_AUTH_SECRET=${secret}\n`;
  }
  fs.writeFileSync(envFile, text, { mode: 0o600 });
  try {
    fs.chmodSync(envFile, 0o600);
  } catch {}
  process.env.BETTER_AUTH_SECRET = secret;
  console.log("generated BETTER_AUTH_SECRET → data/.env");
}
ensureAuthSecret();

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const totalMigrations = migrationCount();
// 升级前自动备份：只有「库已存在、有业务表、迁移落后或 auth 表缺失」才做，全新空库跳过
if (fs.existsSync(dbPath)) {
  const pre = new Database(dbPath);
  const preDb = drizzle(pre);
  try {
    const applied = appliedMigrationCount(preDb);
    const tables = preDb.all<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`
    );
    const authMissing = !tables.some((t) => t.name === "user");
    if (tables.length > 0 && (applied < totalMigrations || authMissing)) {
      const backupDir = path.join(dataDir, "backups");
      fs.mkdirSync(backupDir, { recursive: true });
      const dest = path.join(
        backupDir,
        `pre-migrate-v${applied}-to-v${totalMigrations}-${stamp()}.db`
      );
      await pre.backup(dest);
      console.log(`pre-migrate backup → ${path.relative(process.cwd(), dest)}`);
    }
  } finally {
    pre.close();
  }
}

// 动态导入：确保上面的快照在 server-db 打开连接并自动迁移之前完成
const { auth } = await import("../src/lib/auth");
const { db, sqlite } = await import("../src/lib/server-db");
// 幂等兜底：导入 server-db 时已跑过一次 Drizzle 迁移
db.run(sql`PRAGMA busy_timeout = 5000`);
runMigrations(sqlite);
console.log(
  `app tables migrated → data/app.db (drizzle migrations ${appliedMigrationCount(db)}/${migrationCount()})`
);

const { getMigrations } = await import("better-auth/db/migration");
const { runMigrations: runAuthMigrations } = await getMigrations(auth.options);
await runAuthMigrations();
console.log("auth tables migrated → data/app.db");
