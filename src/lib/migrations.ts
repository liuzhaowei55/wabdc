import { sql } from "drizzle-orm";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { Database } from "better-sqlite3";

export interface Migration {
  version: number;
  name: string;
  up: (db: BetterSQLite3Database) => void;
}

/**
 * 自定义表（非 better-auth 管理）的版本化迁移列表。
 * 规则：
 * - 只追加新版本，不修改已发布的迁移（已升级的库不会再跑旧版本）。
 * - 用 PRAGMA user_version 记录已应用到的版本，runMigrations 幂等：重复执行无副作用。
 * - 尽量只做加法（ADD COLUMN / CREATE TABLE / CREATE INDEX），删改走「先加新→回填→下版本清理」。
 * - 新增迁移时在数组末尾追加 { version: N+1, ... }，并在 scripts/verify-migrations.mts 里补对应断言。
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "baseline: reviews / review_events / daily_stats",
    up(db) {
      db.run(sql`
        CREATE TABLE IF NOT EXISTS reviews (
          userId TEXT NOT NULL,
          word TEXT NOT NULL,
          ease REAL NOT NULL,
          interval INTEGER NOT NULL,
          due INTEGER NOT NULL,
          reps INTEGER NOT NULL,
          lapses INTEGER NOT NULL,
          last INTEGER NOT NULL,
          device TEXT NOT NULL DEFAULT '',
          PRIMARY KEY (userId, word)
        )
      `);
      db.run(sql`
        CREATE TABLE IF NOT EXISTS review_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          userId TEXT NOT NULL,
          clientId TEXT NOT NULL,
          word TEXT NOT NULL,
          quality INTEGER NOT NULL,
          mode TEXT NOT NULL,
          isNew INTEGER NOT NULL,
          ts INTEGER NOT NULL,
          UNIQUE(userId, clientId)
        )
      `);
      db.run(sql`CREATE INDEX IF NOT EXISTS idx_events_user_ts ON review_events(userId, ts)`);
      db.run(sql`CREATE INDEX IF NOT EXISTS idx_reviews_due ON reviews(userId, due)`);
      db.run(sql`
        CREATE TABLE IF NOT EXISTS daily_stats (
          userId TEXT NOT NULL,
          date TEXT NOT NULL,
          deviceId TEXT NOT NULL,
          reviewed INTEGER NOT NULL,
          learned INTEGER NOT NULL,
          updatedAt INTEGER NOT NULL,
          PRIMARY KEY (userId, date, deviceId)
        )
      `);
      // 旧库（local-first 之前建的 reviews 没有 device 列）：补列并给默认值
      const cols = db.all<{ name: string }>(sql`PRAGMA table_info(reviews)`);
      if (!cols.some((c) => c.name === "device")) {
        db.run(sql`ALTER TABLE reviews ADD COLUMN device TEXT NOT NULL DEFAULT ''`);
      }
    },
  },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

/**
 * 应用所有未执行的迁移（可跨任意多个版本一次补齐，如 A→D），返回最终版本号。
 * 版本号在单一写事务（BEGIN IMMEDIATE）内读取与推进：并发进程会串行等待，
 * 后到者看到已升级的版本后直接跳过；任一迁移失败则整体回滚、版本号不变。
 */
export function runMigrations(sqlite: Database): number {
  const db = drizzle(sqlite);
  let result = 0;
  sqlite
    .transaction(() => {
      const row = db.get<{ user_version: number }>(sql`PRAGMA user_version`);
      const current = Number(row?.user_version ?? 0);
      const pending = MIGRATIONS.filter((m) => m.version > current).sort(
        (a, b) => a.version - b.version
      );
      for (const m of pending) {
        m.up(db);
        db.run(sql.raw(`PRAGMA user_version = ${m.version}`));
      }
      result = pending.length > 0 ? pending[pending.length - 1].version : current;
    })
    .immediate();
  return result;
}
