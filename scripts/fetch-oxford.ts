/**
 * Oxford 3000-5000 词库构建脚本
 * 1. 抓取官方词表页：单词 / 词性 / CEFR / 英美发音 mp3
 * 2. 抓取词条详情页：英美音标 / 英文释义 / 例句（每词最多 2 个词性页，限流 + 断点续传）
 * 3. 合并 ECDICT 中文释义
 * 输出: public/data/oxford-vocab.json
 * 运行: pnpm tsx scripts/fetch-oxford.ts
 */
import * as cheerio from "cheerio";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "data");
const CACHE_DIR = path.join(DATA_DIR, "cache");
const OUT_DIR = path.join(ROOT, "public", "data");
const LIST_URL = "https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000";
const BASE = "https://www.oxfordlearnersdictionaries.com";
const ECDICT_URL = "https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.mini.csv";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const CONCURRENCY = 5;
const DELAY_MS = 200;
const MAX_ENTRIES_PER_WORD = 2;
const MAX_SENSES_PER_PAGE = 2;

interface ListEntry {
  word: string;
  href: string;
  pos: string;
  ox3000?: string;
  ox5000?: string;
  audioUk?: string;
  audioUs?: string;
}
interface Detail {
  phonUk?: string;
  phonUs?: string;
  senses: { def: string; x?: string }[];
}
interface Card {
  word: string;
  level: string;
  list: "3000" | "5000";
  pos: string[];
  phonUk?: string;
  phonUs?: string;
  audioUk?: string;
  audioUs?: string;
  senses: { pos: string; def: string; x?: string }[];
  zh: string[];
}

const LEVEL_ORDER = ["a1", "a2", "b1", "b2", "c1"];

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url: string, retries = 3): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(30000),
      });
      if (res.status === 404) throw new Error("404");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (i >= retries || String(err).includes("404")) throw err;
      await sleep(1500 * (i + 1));
    }
  }
}

function parseList(html: string): ListEntry[] {
  const $ = cheerio.load(html);
  const entries: ListEntry[] = [];
  $("li[data-hw]").each((_, el) => {
    const $el = $(el);
    const word = $el.attr("data-hw")?.trim();
    const href = $el.find("a").first().attr("href");
    if (!word || !href) return;
    const uk = $el.find(".pron-uk").first().attr("data-src-mp3");
    const us = $el.find(".pron-us").first().attr("data-src-mp3");
    entries.push({
      word,
      href,
      pos: $el.find(".pos").first().text().trim(),
      ox3000: $el.attr("data-ox3000") || undefined,
      ox5000: $el.attr("data-ox5000") || undefined,
      audioUk: uk ? BASE + uk : undefined,
      audioUs: us ? BASE + us : undefined,
    });
  });
  return entries;
}

function parseDetail(html: string): Detail {
  const $ = cheerio.load(html);
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const phonUk = clean($(".phons_br .phon").first().text());
  const phonUs = clean($(".phons_n_am .phon").first().text());
  const senses: { def: string; x?: string }[] = [];
  $("span.def").each((i, el) => {
    if (i >= MAX_SENSES_PER_PAGE) return false;
    const def = clean($(el).text());
    if (!def) return;
    const $sense = $(el).closest("li.sense");
    const x = clean($sense.find(".x").first().text());
    senses.push({ def, x: x || undefined });
  });
  return {
    phonUk: phonUk || undefined,
    phonUs: phonUs || undefined,
    senses,
  };
}

/** 简易 CSV 解析（支持引号内逗号/换行） */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

interface EcEntry {
  phonetic?: string;
  zh: string[];
}

function loadEcdict(csvPath: string): Map<string, EcEntry> {
  const rows = parseCsv(fs.readFileSync(csvPath, "utf-8"));
  const header = rows[0];
  const iw = header.indexOf("word");
  const ip = header.indexOf("phonetic");
  const it = header.indexOf("translation");
  const map = new Map<string, EcEntry>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const w = r[iw]?.toLowerCase();
    if (!w) continue;
    const zh = (r[it] || "")
      .split(/\\n|\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    map.set(w, { phonetic: r[ip] || undefined, zh });
  }
  return map;
}

async function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. 词表
  const listCache = path.join(CACHE_DIR, "wordlist.html");
  if (!fs.existsSync(listCache)) {
    console.log("fetching word list...");
    fs.writeFileSync(listCache, await fetchText(LIST_URL));
  }
  const entries = parseList(fs.readFileSync(listCache, "utf-8"));
  console.log(`list entries: ${entries.length}`);

  // 按词分组，每词最多取 2 个词性页
  const byWord = new Map<string, ListEntry[]>();
  for (const e of entries) {
    const arr = byWord.get(e.word) ?? [];
    arr.push(e);
    byWord.set(e.word, arr);
  }
  const targets: ListEntry[] = [];
  for (const arr of byWord.values()) {
    arr.sort((a, b) => (a.ox3000 ? 0 : 1) - (b.ox3000 ? 0 : 1));
    const seen = new Set<string>();
    for (const e of arr) {
      if (seen.has(e.pos)) continue;
      seen.add(e.pos);
      targets.push(e);
      if (seen.size >= MAX_ENTRIES_PER_WORD) break;
    }
  }
  console.log(`words: ${byWord.size}, detail pages to fetch: ${targets.length}`);

  // 2. 详情页（断点续传）
  const detailCachePath = path.join(CACHE_DIR, "details.json");
  const details: Record<string, Detail> = fs.existsSync(detailCachePath)
    ? JSON.parse(fs.readFileSync(detailCachePath, "utf-8"))
    : {};
  const pending = targets.filter((t) => !details[t.href]);
  console.log(`cached: ${targets.length - pending.length}, pending: ${pending.length}`);

  let done = 0;
  let failed = 0;
  const saveCache = () => fs.writeFileSync(detailCachePath, JSON.stringify(details));
  const queue = [...pending];
  const t0 = Date.now();

  async function worker() {
    while (queue.length) {
      const t = queue.shift()!;
      try {
        const html = await fetchText(BASE + t.href);
        details[t.href] = parseDetail(html);
      } catch (err) {
        failed++;
        details[t.href] = { senses: [] };
        console.warn(`fail ${t.word} (${t.href}): ${err}`);
      }
      done++;
      if (done % 100 === 0) {
        saveCache();
        const rate = done / ((Date.now() - t0) / 1000);
        console.log(`${done}/${pending.length} (${rate.toFixed(1)}/s, fail=${failed})`);
      }
      await sleep(DELAY_MS);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  saveCache();
  console.log(`details done: ${done}, failed: ${failed}`);

  // 3. ECDICT
  const ecPath = path.join(DATA_DIR, "ecdict.mini.csv");
  if (!fs.existsSync(ecPath)) {
    console.log("downloading ECDICT mini...");
    fs.writeFileSync(ecPath, await fetchText(ECDICT_URL));
  }
  const ec = loadEcdict(ecPath);
  console.log(`ecdict entries: ${ec.size}`);

  // 4. 合并输出
  const cards: Card[] = [];
  let zhHit = 0;
  for (const [word, arr] of byWord) {
    const levels3000 = arr.map((e) => e.ox3000).filter(Boolean) as string[];
    const levels5000 = arr.map((e) => e.ox5000).filter(Boolean) as string[];
    const pick = (ls: string[]) =>
      ls.sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b))[0];
    const level = levels3000.length ? pick(levels3000) : pick(levels5000);
    const fetched = arr.map((e) => ({ e, d: details[e.href] })).filter((x) => x.d);
    const phonUk = fetched.find((x) => x.d.phonUk)?.d.phonUk;
    const phonUs = fetched.find((x) => x.d.phonUs)?.d.phonUs;
    const senses: Card["senses"] = [];
    for (const { e, d } of fetched) {
      for (const s of d.senses) {
        if (senses.length >= 4) break;
        senses.push({ pos: e.pos, def: s.def, x: s.x });
      }
    }
    const ecd = ec.get(word.toLowerCase());
    if (ecd?.zh.length) zhHit++;
    cards.push({
      word,
      level: level ?? "b2",
      list: levels3000.length ? "3000" : "5000",
      pos: [...new Set(arr.map((e) => e.pos).filter(Boolean))],
      phonUk: phonUk || (ecd?.phonetic ? `/${ecd.phonetic}/` : undefined),
      phonUs,
      audioUk: arr.find((e) => e.audioUk)?.audioUk,
      audioUs: arr.find((e) => e.audioUs)?.audioUs,
      senses,
      zh: ecd?.zh ?? [],
    });
  }
  cards.sort((a, b) => a.word.localeCompare(b.word));
  const out = {
    meta: {
      source: "Oxford 3000/5000 (oxfordlearnersdictionaries.com) + ECDICT",
      generatedAt: new Date().toISOString(),
      words: cards.length,
      zhCoverage: zhHit,
      detailFailed: failed,
    },
    cards,
  };
  const outPath = path.join(OUT_DIR, "oxford-vocab.json");
  fs.writeFileSync(outPath, JSON.stringify(out));
  console.log(
    `saved ${outPath}: ${cards.length} words, zh coverage ${zhHit}, size ${(fs.statSync(outPath).size / 1024 / 1024).toFixed(1)}MB`
  );
  const split = spawnSync(process.execPath, [path.join(ROOT, "scripts", "split-vocab.mjs")], {
    stdio: "inherit",
  });
  if (split.status !== 0) throw new Error("vocab split failed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
