// Drizzle 版本迁移校验：全新库 / 旧库接入 / 缺 device 老库 / 幂等 / A→D 跨版本 / 失败回滚
// 运行: pnpm verify:migrate
import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  appliedMigrationCount,
  migrationCount,
  migrationsFolder,
  runMigrations,
} from "../src/lib/migrations";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wabdc-migrate-"));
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
const applied = (sqlite: Database.Database) => appliedMigrationCount(drizzle(sqlite));

function check(name: string, cond: boolean) {
  if (cond) console.log(`✓ ${name}`);
  else {
    failed++;
    console.error(`✗ ${name}`);
  }
}

let failed = 0;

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

// 当前线上 v1 结构：reviews 已有 device 列 + 索引 + user_version=1，但没有 __drizzle_migrations
const LEGACY_SCHEMA_V1 = [
  `CREATE TABLE reviews (
    userId TEXT NOT NULL, word TEXT NOT NULL, ease REAL NOT NULL, interval INTEGER NOT NULL,
    due INTEGER NOT NULL, reps INTEGER NOT NULL, lapses INTEGER NOT NULL, last INTEGER NOT NULL,
    device TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (userId, word)
  )`,
  `CREATE TABLE review_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, userId TEXT NOT NULL, clientId TEXT NOT NULL,
    word TEXT NOT NULL, quality INTEGER NOT NULL, mode TEXT NOT NULL, isNew INTEGER NOT NULL, ts INTEGER NOT NULL,
    UNIQUE(userId, clientId)
  )`,
  `CREATE INDEX idx_events_user_ts ON review_events(userId, ts)`,
  `CREATE INDEX idx_reviews_due ON reviews(userId, due)`,
  `CREATE TABLE daily_stats (
    userId TEXT NOT NULL, date TEXT NOT NULL, deviceId TEXT NOT NULL,
    reviewed INTEGER NOT NULL, learned INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
    PRIMARY KEY (userId, date, deviceId)
  )`,
  `PRAGMA user_version = 1`,
];

const BASE_JOURNAL = JSON.parse(
  fs.readFileSync(path.join(migrationsFolder(), "meta", "_journal.json"), "utf8")
) as {
  version: string;
  dialect: string;
  entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[];
};
const BASE_ENTRY = BASE_JOURNAL.entries[0];

function writeMigrationFolder(
  folder: string,
  extra: { tag: string; when: number; statements: string[] }[]
) {
  fs.mkdirSync(path.join(folder, "meta"), { recursive: true });
  fs.copyFileSync(
    path.join(migrationsFolder(), `${BASE_ENTRY.tag}.sql`),
    path.join(folder, `${BASE_ENTRY.tag}.sql`)
  );
  const entries = [BASE_ENTRY];
  extra.forEach((m, i) => {
    fs.writeFileSync(
      path.join(folder, `${m.tag}.sql`),
      m.statements.join("\n--> statement-breakpoint\n")
    );
    entries.push({
      idx: i + 1,
      version: "6",
      when: m.when,
      tag: m.tag,
      breakpoints: true,
    });
  });
  fs.writeFileSync(
    path.join(folder, "meta", "_journal.json"),
    JSON.stringify({ ...BASE_JOURNAL, entries }, null, 2)
  );
}

try {
  // 1. 全新库：Drizzle migrator 应用基线迁移
  {
    const db = new Database(path.join(dir, "fresh.db"));
    runMigrations(db);
    const t = tables(db);
    check("全新库迁移到最新版本", applied(db) === migrationCount());
    check(
      "全新库三张业务表齐全（reviews/review_events/daily_stats）",
      ["reviews", "review_events", "daily_stats"].every((n) => t.includes(n))
    );
    check("全新库 reviews 自带 device 列", columns(db, "reviews").includes("device"));
    check("全新库记录到 __drizzle_migrations", t.includes("__drizzle_migrations"));
    db.close();
  }

  // 2. 线上旧 v1 库（无 __drizzle_migrations）：基线幂等接入、不丢数据
  {
    const db = new Database(path.join(dir, "legacy-v1.db"));
    execFixture(db, LEGACY_SCHEMA_V1);
    const d = drizzle(db);
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last,device) VALUES('u1','apple',2.5,1,999,1,0,111,'devA')`
    );
    runMigrations(db);
    check("旧 v1 库无损接入 Drizzle 迁移", applied(db) === migrationCount());
    const row = d.get<{ word: string; device: string }>(sql`SELECT word, device FROM reviews`);
    check("旧 v1 库已有数据保留", row?.word === "apple" && row?.device === "devA");
    db.close();
  }

  // 3. 更老库（缺 device 列）：预检补列 + 基线接入
  {
    const db = new Database(path.join(dir, "legacy-v0.db"));
    execFixture(db, LEGACY_SCHEMA);
    const d = drizzle(db);
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last) VALUES('u1','apple',2.5,1,999,1,0,111)`
    );
    runMigrations(db);
    check("缺 device 列老库补列并接入 Drizzle", applied(db) === migrationCount());
    const row = d.get<{ word: string; device: string }>(sql`SELECT word, device FROM reviews`);
    check("老库已有数据保留且 device 默认空串", row?.word === "apple" && row?.device === "");
    db.close();
  }

  // 4. 幂等：对已是最新版本的库重复执行无副作用
  {
    const db = new Database(path.join(dir, "fresh.db"));
    const before = applied(db);
    runMigrations(db);
    check("重复执行幂等（迁移数不变、无报错）", applied(db) === before);
    db.close();
  }

  // 5. A→D 跨版本直跳：旧镜像只应用过基线，新镜像一次补齐后续多个迁移
  {
    const folderA = path.join(dir, "migA");
    const folderD = path.join(dir, "migD");
    const baseWhen = BASE_ENTRY.when;
    writeMigrationFolder(folderA, []);
    writeMigrationFolder(folderD, [
      {
        tag: "0001_add_leech",
        when: baseWhen + 1000,
        statements: ["ALTER TABLE `reviews` ADD `leech` integer DEFAULT 0 NOT NULL"],
      },
      {
        tag: "0002_backfill_leech",
        when: baseWhen + 2000,
        statements: ["UPDATE `reviews` SET `leech` = 1 WHERE `lapses` >= 2"],
      },
      {
        tag: "0003_summary",
        when: baseWhen + 3000,
        statements: [
          "CREATE INDEX `idx_reviews_leech` ON `reviews` (`leech`)",
          "CREATE TABLE `_tmp_leech_summary` AS SELECT COUNT(*) AS total FROM `reviews` WHERE `leech` = 1",
        ],
      },
    ]);

    const db = new Database(path.join(dir, "legacy-A.db"));
    execFixture(db, LEGACY_SCHEMA_V1);
    const d = drizzle(db);
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last,device) VALUES('u1','apple',2.5,1,999,1,0,111,'A')`
    );
    d.run(
      sql`INSERT INTO reviews(userId,word,ease,interval,due,reps,lapses,last,device) VALUES('u1','book',2.5,1,999,3,5,111,'A')`
    );

    runMigrations(db, folderA);
    check("A 镜像：只应用基线（v1）", applied(db) === 1);

    runMigrations(db, folderD);
    check("A→D：旧库一次直跳到最新版本", applied(db) === 4);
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
      "A→D：旧数据保留且 device 不变",
      d.get<{ device: string }>(sql`SELECT device FROM reviews WHERE word='apple'`)?.device === "A"
    );
    check(
      "A→D：已达最新版本后再次执行无副作用",
      (() => {
        runMigrations(db, folderD);
        return applied(db) === 4;
      })()
    );
    db.close();
  }

  // 6. 失败回滚：后续迁移抛错时，版本不变，同一批次已做的改动一并回滚
  {
    const folderFail = path.join(dir, "migFail");
    writeMigrationFolder(folderFail, [
      {
        tag: "0001_partial",
        when: BASE_ENTRY.when + 1000,
        statements: ["CREATE TABLE `_tmp_should_rollback` (`id` integer PRIMARY KEY)"],
      },
      {
        tag: "0002_failing",
        when: BASE_ENTRY.when + 2000,
        statements: ["THIS IS NOT VALID SQL"],
      },
    ]);
    const db = new Database(path.join(dir, "fresh2.db"));
    runMigrations(db);
    const before = applied(db);
    let threw = false;
    try {
      runMigrations(db, folderFail);
    } catch {
      threw = true;
    }
    check(
      "失败回滚：抛错、版本号不变、半途改动已回滚",
      threw && applied(db) === before && !tables(db).includes("_tmp_should_rollback")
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
