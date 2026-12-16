import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const g = globalThis as unknown as { __oxfordSqlite?: Database.Database };

function open(): Database.Database {
  const dbPath = path.join(process.cwd(), "data", "app.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS reviews (
      userId TEXT NOT NULL,
      word TEXT NOT NULL,
      ease REAL NOT NULL,
      interval INTEGER NOT NULL,
      due INTEGER NOT NULL,
      reps INTEGER NOT NULL,
      lapses INTEGER NOT NULL,
      last INTEGER NOT NULL,
      PRIMARY KEY (userId, word)
    );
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
    );
    CREATE INDEX IF NOT EXISTS idx_events_user_ts ON review_events(userId, ts);
    CREATE INDEX IF NOT EXISTS idx_reviews_due ON reviews(userId, due);
    CREATE TABLE IF NOT EXISTS daily_stats (
      userId TEXT NOT NULL,
      date TEXT NOT NULL,
      deviceId TEXT NOT NULL,
      reviewed INTEGER NOT NULL,
      learned INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL,
      PRIMARY KEY (userId, date, deviceId)
    );
  `);
  // local-first 迁移：reviews 增加 device 列（LWW tie-break）
  const cols = db.prepare("PRAGMA table_info(reviews)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "device")) {
    db.exec("ALTER TABLE reviews ADD COLUMN device TEXT NOT NULL DEFAULT ''");
  }
  return db;
}

export const sqlite = g.__oxfordSqlite ?? (g.__oxfordSqlite = open());
