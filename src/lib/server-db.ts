import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { runMigrations } from "./migrations";

const g = globalThis as unknown as { __oxfordSqlite?: Database.Database };

function open(): Database.Database {
  const dbPath = path.join(process.cwd(), "data", "app.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  // 自定义表随连接打开自动升级（版本化迁移，见 src/lib/migrations.ts）；
  // better-auth 的表由 scripts/migrate.mts（pnpm db:migrate / 容器启动）负责。
  runMigrations(db);
  return db;
}

export const sqlite = g.__oxfordSqlite ?? (g.__oxfordSqlite = open());
export { LATEST_VERSION } from "./migrations";
