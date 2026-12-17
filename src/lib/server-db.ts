import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "../db/schema";
import { loadEnv } from "./load-env";
import { runMigrations } from "./migrations";

loadEnv();

const g = globalThis as unknown as {
  __oxfordSqlite?: Database.Database;
  __oxfordDb?: BetterSQLite3Database<typeof schema>;
};

function open(): Database.Database {
  const dbPath = path.join(process.cwd(), "data", "app.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  // 自定义表随连接打开自动升级（版本化迁移，见 src/lib/migrations.ts）；
  // better-auth 的表由 scripts/migrate.mts（pnpm db:migrate / 容器启动）负责。
  runMigrations(sqlite);
  return sqlite;
}

export const sqlite = g.__oxfordSqlite ?? (g.__oxfordSqlite = open());
export const db =
  g.__oxfordDb ??
  (g.__oxfordDb = drizzle(sqlite, { schema }) as BetterSQLite3Database<typeof schema>);
export { LATEST_VERSION } from "./migrations";
