// 自定义表迁移校验：全新库 / 旧库（缺 device 列）/ 幂等 / 多版本顺序
// 运行: pnpm verify:migrate
import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MIGRATIONS, runMigrations } from "../src/lib/migrations";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wabdc-migrate-"));
const userVersion = (sqlite: Database.Database) =>
  Number(
    drizzle(sqlite).get<{ user_version: number }>(sql`PRAGMA user_version`)?.user_version ?? 0
  );
const tables = (sqlite: Database.Database) =>
  drizzle(sqlite)
    .all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type='table'`)
    .map((r) => r.name);
const columns = (sqlite: Database.Database, table: string) =>
  drizzle(sqlite)
    .all<{ name: string }>(sql.raw(`PRAGMA table_info(${table})`))
    .map((c) => c.name);
const execFixture = (sqlite: Database.Database, statements: string[]) => {
  const d = drizzle(sqlite);
  for (const statement of statements) d.run(sql.raw(statement));
};

let failed = 0;
function check(name: string, cond: boolean) {
  if (cond) console.log(`✓ ${name}`);
  else {
    failed++;
    console.error(`✗ ${name}`);
  }
}

const LEGACY_SCHEMA = [
  `CREATE TABLE reviews (
    userId TEXT NOT NULL, word TEXT NOT NULL, ease REAL NOT NULL, interval INTEGER NOT NULL,
    due INTEGER NOT NULL, reps INTEGER NOT NULL, lapses INTEGER NOT NULL, last INTEGER NOT NULL,
    PRIMARY KEY (userId, word)
  )`,
  `CREATE TABLE review_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, userId TEXT NOT NULL, clientId TEXT NOT NULL,
    word TEXT NOT NULL, quality INTEGER NOT NULL, mode TEXT NOT NULL, isNew INTEGER NOT NULL, ts INTEGER NOT NULL,
    UNIQUE(userId, clientId)
  )`,
  `CREATE TABLE daily_stats (
    userId TEXT NOT NULL, date TEXT NOT NULL, deviceId TEXT NOT NULL,
    reviewed INTEGER NOT NULL, learned INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
    PRIMARY KEY (userId, date, deviceId)
  )`,
];

try {
  // 1. 全新库：baseline 建表 + 版本号写入
  {
    const db = new Database(path.join(dir, "fresh.db"));
    const v = runMigrations(db);
    check("全新库迁移到最新版本", v === MIGRATIONS[MIGRATIONS.length - 1].version);
    const t = tables(db);
    check(
      "全新库三张表齐全（reviews/review_events/daily_stats）",
      ["reviews", "review_events", "daily_stats"].every((n) => t.includes(n))
    );
    check("全新库 reviews 自带 device 列", columns(db, "reviews").includes("device"));
    check("全新库 user_version 已记录", userVersion(db) === v);
    db.close();
  }

  // 2. 旧库：local-first 之前的 reviews 没有 device 列，user_version=0
  {
    const db = new Database(path.join(dir, "legacy.db"));
    execFixture(db, LEGACY_SCHEMA);
    const d = drizzle(db);
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last) VALUES('u1','apple',2.5,1,999,1,0,111)`
    );
    const v = runMigrations(db);
    check("旧库升级到最新版本", v === MIGRATIONS[MIGRATIONS.length - 1].version);
    check("旧库补上 device 列且默认值为空串", columns(db, "reviews").includes("device"));
    const row = d.get<{ word: string; device: string }>(sql`SELECT word, device FROM reviews`);
    check("旧库已有数据保留（apple → device=''）", row?.word === "apple" && row?.device === "");
    db.close();
  }

  // 3. 幂等：对已是最新版本的库重复执行无副作用
  {
    const db = new Database(path.join(dir, "fresh.db"));
    const before = userVersion(db);
    const v = runMigrations(db);
    check("重复执行幂等（版本号不变、无报错）", v === before && userVersion(db) === before);
    db.close();
  }

  // 4. 多版本顺序：追加一个临时 v(N+1) 迁移，只执行一次且版本号前进
  {
    let runs = 0;
    const next = {
      version: MIGRATIONS[MIGRATIONS.length - 1].version + 1,
      name: "test: temp table",
      up: (d: Parameters<(typeof MIGRATIONS)[number]["up"]>[0]) => {
        runs++;
        d.run(sql`CREATE TABLE IF NOT EXISTS _tmp_mig_test (id INTEGER PRIMARY KEY)`);
      },
    };
    MIGRATIONS.push(next);
    const db = new Database(path.join(dir, "fresh.db"));
    const v1 = runMigrations(db);
    const v2 = runMigrations(db);
    check(
      "新增迁移按版本顺序执行且只跑一次",
      v1 === next.version &&
        v2 === next.version &&
        runs === 1 &&
        tables(db).includes("_tmp_mig_test")
    );
    db.close();
    MIGRATIONS.pop();
  }

  // 5. A→D 跨版本直跳：模拟镜像 A 的旧库，一次补齐 v(N+1..N+3) 三个前后依赖的迁移
  {
    const db = new Database(path.join(dir, "legacy-A.db"));
    execFixture(db, LEGACY_SCHEMA);
    const d = drizzle(db);
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last) VALUES('u1','apple',2.5,1,999,1,0,111)`
    );
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last) VALUES('u1','book',2.5,1,999,3,5,111)`
    );
    const base = MIGRATIONS[MIGRATIONS.length - 1].version;
    const trace: number[] = [];
    MIGRATIONS.push(
      {
        version: base + 1,
        name: "test: add leech",
        up: (tx) => {
          trace.push(base + 1);
          tx.run(sql`ALTER TABLE reviews ADD COLUMN leech INTEGER NOT NULL DEFAULT 0`);
        },
      },
      {
        version: base + 2,
        name: "test: backfill leech",
        up: (tx) => {
          trace.push(base + 2);
          tx.run(sql`UPDATE reviews SET leech = 1 WHERE lapses >= 2`);
        },
      },
      {
        version: base + 3,
        name: "test: leech index + summary",
        up: (tx) => {
          trace.push(base + 3);
          tx.run(sql`CREATE INDEX idx_reviews_leech ON reviews(leech)`);
          tx.run(
            sql`CREATE TABLE _tmp_leech_summary AS SELECT COUNT(*) AS total FROM reviews WHERE leech = 1`
          );
        },
      }
    );
    try {
      const v = runMigrations(db);
      check("A→D：旧库一次直跳到最新版本", v === base + 3 && userVersion(db) === base + 3);
      check(
        "A→D：三个迁移按序各执行一次",
        trace.join(",") === `${base + 1},${base + 2},${base + 3}`
      );
      const rows = d.all<{ word: string; leech: number }>(
        sql`SELECT word, leech FROM reviews ORDER BY word`
      );
      check(
        "A→D：依赖前序迁移的结果正确（book leech=1, apple leech=0）",
        rows.length === 2 &&
          rows[0].word === "apple" &&
          rows[0].leech === 0 &&
          rows[1].word === "book" &&
          rows[1].leech === 1
      );
      const sum = d.get<{ total: number }>(sql`SELECT total FROM _tmp_leech_summary`);
      check("A→D：后续迁移能读到前序迁移写入的数据（leech 计数=1）", sum?.total === 1);
      check(
        "A→D：旧数据保留且补齐 device 列",
        (() => {
          const r = d.get<{ device: string }>(sql`SELECT device FROM reviews WHERE word='apple'`);
          return r?.device === "";
        })()
      );
      check(
        "A→D：已达最新版本后再次执行无副作用",
        (() => {
          trace.length = 0;
          return runMigrations(db) === base + 3 && trace.length === 0;
        })()
      );
    } finally {
      MIGRATIONS.pop();
      MIGRATIONS.pop();
      MIGRATIONS.pop();
    }
    db.close();
  }

  // 6. 失败回滚：新增迁移抛错时，版本号不变，同一批次已做的改动一并回滚
  {
    const db = new Database(path.join(dir, "fresh2.db"));
    runMigrations(db);
    const before = userVersion(db);
    MIGRATIONS.push(
      {
        version: before + 1,
        name: "test: partial change",
        up: (tx) => tx.run(sql`CREATE TABLE _tmp_should_rollback (id INTEGER PRIMARY KEY)`),
      },
      {
        version: before + 2,
        name: "test: failing",
        up: () => {
          throw new Error("boom");
        },
      }
    );
    let threw = false;
    try {
      runMigrations(db);
    } catch {
      threw = true;
    } finally {
      MIGRATIONS.pop();
      MIGRATIONS.pop();
    }
    check(
      "失败回滚：抛错、版本号不变、半途改动已回滚",
      threw && userVersion(db) === before && !tables(db).includes("_tmp_should_rollback")
    );
    db.close();
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`\n${failed} 项失败 ❌`);
  process.exit(1);
}
console.log("\n迁移校验全部通过 ✅");
