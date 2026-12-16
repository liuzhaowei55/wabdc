// SQLite 在线备份：运行中也可安全执行（内部用 SQLite backup API，自动处理 WAL）
// 用法: pnpm db:backup  或  docker compose exec app node scripts/backup.mjs
import Database from "better-sqlite3";
import fs from "node:fs/promises";
import path from "node:path";

const dataDir = path.join(process.cwd(), "data");
const src = path.join(dataDir, "app.db");
const backupDir = path.join(dataDir, "backups");

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

await fs.mkdir(backupDir, { recursive: true });
const dest = path.join(backupDir, `app-${stamp()}.db`);

const db = new Database(src, { fileMustExist: true });
try {
  await db.backup(dest);
} finally {
  db.close();
}
const { size } = await fs.stat(dest);
console.log(`备份完成: ${dest} (${(size / 1024).toFixed(1)} KB)`);
