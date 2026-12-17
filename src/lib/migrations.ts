import type { Database } from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";

/** 默认的 Drizzle 迁移目录（本地为项目根；容器内为 /app/drizzle） */
export function migrationsFolder(): string {
  return path.join(process.cwd(), "drizzle");
}

/** 迁移目录中最新一条迁移的时间戳（ms），用于判断是否有待执行迁移 */
export function latestMigrationMillis(folder = migrationsFolder()): number {
  const journalPath = path.join(folder, "meta", "_journal.json");
  if (!fs.existsSync(journalPath)) return 0;
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries?: { when: number }[];
  };
  return journal.entries?.reduce((max, entry) => Math.max(max, entry.when), 0) ?? 0;
}

/** 迁移目录中的迁移总数 */
export function migrationCount(folder = migrationsFolder()): number {
  const journalPath = path.join(folder, "meta", "_journal.json");
  if (!fs.existsSync(journalPath)) return 0;
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as { entries?: unknown[] };
  return journal.entries?.length ?? 0;
}

/** 数据库已应用的最新迁移时间戳（未应用任何 Drizzle 迁移时为 0） */
export function latestAppliedMillis<TSchema extends Record<string, unknown>>(
  db: BetterSQLite3Database<TSchema>
): number {
  const table = db.get<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'`
  );
  if (!table) return 0;
  const row = db.get<{ created_at: number | null }>(
    sql`SELECT created_at FROM "__drizzle_migrations" ORDER BY created_at DESC LIMIT 1`
  );
  return Number(row?.created_at ?? 0);
}

/** 数据库已应用的 Drizzle 迁移数 */
export function appliedMigrationCount<TSchema extends Record<string, unknown>>(
  db: BetterSQLite3Database<TSchema>
): number {
  const table = db.get<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'`
  );
  if (!table) return 0;
  const row = db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM "__drizzle_migrations"`);
  return Number(row?.c ?? 0);
}

/** 旧库（local-first 之前建的 reviews 没有 device 列）：补列并给默认值 */
function ensureLegacyCompat(db: BetterSQLite3Database): void {
  const exists = db.get<{ name: string }>(
    sql`SELECT name FROM sqlite_master WHERE type='table' AND name='reviews'`
  );
  if (!exists) return;
  const cols = db.all<{ name: string }>(sql`PRAGMA table_info(reviews)`);
  if (!cols.some((c) => c.name === "device")) {
    db.run(sql`ALTER TABLE reviews ADD COLUMN device TEXT NOT NULL DEFAULT ''`);
  }
}

/**
 * 执行 Drizzle 迁移（幂等，支持跨任意多个版本一次补齐，如 A→D）。
 * - 全新库：按 drizzle/ 中迁移顺序建表并登记到 __drizzle_migrations。
 * - 已有旧库（无 __drizzle_migrations）：基线迁移使用 IF NOT EXISTS 幂等接入，不丢数据。
 * - 失败时 Drizzle migrator 整体回滚，不留下半迁移状态。
 */
export function runMigrations(sqlite: Database, folder = migrationsFolder()): void {
  const db = drizzle(sqlite);
  ensureLegacyCompat(db);
  migrate(db, { migrationsFolder: folder });
}
