// 将 ECDICT 完整词典（SQLite）的中文释义合并进词库 JSON
// 前置: data/ecdict-sqlite/stardict.db 存在（见 README 数据更新说明）
// 运行: node scripts/merge-zh.mjs
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { splitVocab } from "./split-vocab.mjs";

const ROOT = process.cwd();
const dbPath = path.join(ROOT, "data", "ecdict-sqlite", "stardict.db");
const jsonPath = path.join(ROOT, "public", "data", "oxford-vocab.json");

const db = new DatabaseSync(dbPath, { readOnly: true });
const data = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));

const stmt = db.prepare("SELECT word, phonetic, translation FROM stardict WHERE word = ?");

let hit = 0;
for (const card of data.cards) {
  const lower = card.word.toLowerCase();
  const row =
    stmt.get(card.word) ??
    stmt.get(lower) ??
    stmt.get(lower.charAt(0).toUpperCase() + lower.slice(1));
  if (!row) continue;
  const zh = (row.translation || "")
    .split(/\\n|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5);
  if (zh.length) {
    card.zh = zh;
    hit++;
  }
  if (!card.phonUk && row.phonetic) card.phonUk = `/${row.phonetic}/`;
}

data.meta.zhCoverage = hit;
data.meta.zhSource = "ECDICT 1.0.28 (sqlite)";
fs.writeFileSync(jsonPath, JSON.stringify(data));
db.close();
console.log(
  `zh merged: ${hit}/${data.cards.length}, size ${(fs.statSync(jsonPath).size / 1048576).toFixed(1)}MB`
);
splitVocab(ROOT);
