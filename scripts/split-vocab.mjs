// 把完整词库拆成轻量索引 + 按 CEFR 级别的详情分片：
// - public/data/oxford-vocab-index.json：首屏/统计/列表/搜索只要 word/level/list/phonUk/zh
// - public/data/vocab/<level>.json：闪卡、拼写、词条详情按需加载完整 Card
// 用法: node scripts/split-vocab.mjs
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function splitVocab(root = process.cwd()) {
  const src = path.join(root, "public", "data", "oxford-vocab.json");
  const data = JSON.parse(fs.readFileSync(src, "utf8"));
  const cards = data.cards ?? [];
  const outDir = path.join(root, "public", "data", "vocab");
  const indexPath = path.join(root, "public", "data", "oxford-vocab-index.json");

  fs.mkdirSync(outDir, { recursive: true });

  const index = {
    meta: data.meta,
    cards: cards.map(({ word, level, list, phonUk, zh }) => ({
      word,
      level,
      list,
      phonUk,
      zh: zh ?? [],
    })),
  };
  fs.writeFileSync(indexPath, JSON.stringify(index));

  const levels = [...new Set(cards.map((c) => c.level))];
  const written = new Set();
  for (const level of levels) {
    const levelCards = cards.filter((c) => c.level === level);
    fs.writeFileSync(path.join(outDir, `${level}.json`), JSON.stringify(levelCards));
    written.add(`${level}.json`);
  }
  for (const name of fs.readdirSync(outDir)) {
    if (name.endsWith(".json") && !written.has(name)) fs.unlinkSync(path.join(outDir, name));
  }

  const kb = (n) => `${(n / 1024).toFixed(1)}KB`;
  console.log(
    `vocab split: index ${kb(fs.statSync(indexPath).size)} (${index.cards.length} words), ` +
      `levels ${[...written].join(", ")}`
  );
  return { indexPath, outDir, levels };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  splitVocab();
}
