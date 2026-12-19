// local-first 全流程验证：
// 游客离线学习 → SW 冷启动离线 → 联网注册补传 → LWW 旧时间戳不覆盖 → 统计
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
const SW_VERSION = `oxford-${pkg.version}`;
const SHOTS = path.join(process.cwd(), "data", "shots");
fs.mkdirSync(SHOTS, { recursive: true });

const EMAIL = "admin@test.local";
const PASS = "test123456";

const errors = [];
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
});
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});

const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const log = (...a) => console.log("✓", ...a);

// 1. 游客直接进入首页（无登录门禁）
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByText("游客模式 · 进度仅存本机").waitFor({ timeout: 30000 });
await page.getByText(/开始学习 · \d+ 词/).waitFor();
log("游客模式直接进入首页，无登录门禁");
await shot("01-home-guest");

// 2. 等 Service Worker 安装并缓存壳与词库
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForFunction(async (version) => {
  const c = await caches.open(version);
  return (
    (await c.match("/data/oxford-vocab-index.json")) != null &&
    (await c.match("/data/vocab/a1.json")) != null
  );
}, SW_VERSION);
log("Service Worker 就绪，词库索引与级别分片已入缓存");

// 3. 离线冷启动：整页刷新仍可用
await context.setOffline(true);
await page.reload({ waitUntil: "domcontentloaded" });
await page.getByText("今日任务").waitFor({ timeout: 15000 });
await page.getByText(/开始学习 · \d+ 词/).waitFor();
log("离线冷启动：SW 离线壳 + 缓存词库正常打开");
await shot("07-offline-home");

// 4. 离线闪卡学习 2 词
await page.getByText(/开始学习 · \d+ 词/).click();
await page.getByRole("button", { name: "显示释义" }).waitFor();
await shot("03-flash-front");
// 卡面不可点：点卡片不翻面，只有「显示释义」按钮能翻
await page.locator("[data-learn] div.overflow-y-auto").click();
await page.waitForTimeout(200);
if (!(await page.getByRole("button", { name: "显示释义" }).isVisible()))
  throw new Error("点卡片不应翻面");
log("闪卡仅按钮翻面：点卡片不翻面，显示释义按钮仍在");
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "认识", exact: true }).waitFor();
await shot("04-flash-back");
await page.getByRole("button", { name: "认识", exact: true }).click();
await page.getByText("2/").waitFor();
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "模糊", exact: true }).click();
log("离线闪卡打分 2 词，本地落库");

// 5. 离线拼写（故意拼错）
await page.getByRole("button", { name: "拼写", exact: true }).click();
const input = page.getByPlaceholder("拼出这个单词");
await input.waitFor();
await input.fill("zzzzwrong");
await page.getByRole("button", { name: "检查" }).click();
await page.getByText("正确拼写").waitFor();
await shot("05-spell-result");
await page.getByRole("button", { name: "下一个" }).click();
await page.getByRole("link", { name: "退出学习" }).click();
await page.getByText("游客模式 · 进度仅存本机").waitFor();
log("离线拼写纠错正常，游客进度保留在本机");

// 6. 恢复联网 → 注册 → 游客数据归属账号并补传
await context.setOffline(false);
await page.getByRole("link", { name: "登录同步" }).click();
await page.getByRole("button", { name: "注册", exact: true }).click();
await page.getByPlaceholder("邮箱").fill(EMAIL);
await page.getByPlaceholder("密码（至少 8 位）").fill(PASS);
await page.getByRole("button", { name: "注册并开始" }).click();
try {
  await page.getByText(/开始学习 · \d+ 词|今日任务已完成/).waitFor({ timeout: 8000 });
  log("注册成功");
} catch {
  await page.getByRole("button", { name: "登录", exact: true }).first().click();
  await page.getByPlaceholder("邮箱").fill(EMAIL);
  await page.getByPlaceholder("密码（至少 8 位）").fill(PASS);
  await page.getByRole("button", { name: "登录", exact: true }).last().click();
  await page.getByText(/开始学习 · \d+ 词|今日任务已完成/).waitFor({ timeout: 15000 });
  log("账号已存在，登录成功");
}
await page.waitForTimeout(2500); // bootstrap 上传 + outbox 排空
const syncRes = await page.request.get(`${BASE}/api/sync`);
if (!syncRes.ok()) throw new Error(`/api/sync ${syncRes.status()}`);
const { reviews, days } = await syncRes.json();
if (reviews.length < 3) throw new Error(`服务端 reviews 不足: ${reviews.length}`);
if (!days?.length) throw new Error("服务端 daily_stats 为空");
log(`游客数据已归属账号：reviews=${reviews.length} days=${days.length}`);
await page.goto(`${BASE}/today`, { waitUntil: "networkidle" });
await page.getByText(/共 3 词/).waitFor({ timeout: 10000 });
log("今日已背页面：登录后 pull 补传当日 3 词");

// 7. LWW：旧时间戳推送不得覆盖
const target = reviews[0];
await page.request.post(`${BASE}/api/sync`, {
  data: {
    events: [],
    reviews: [{ ...target, last: target.last - 100000, interval: 999, device: "zzzz-old" }],
  },
});
const after = await (await page.request.get(`${BASE}/api/sync`)).json();
const t2 = after.reviews.find((r) => r.word === target.word);
if (t2.interval === 999 || t2.last < target.last) throw new Error("LWW 失效：旧数据覆盖了新数据");
log("LWW 收敛：旧时间戳推送被正确拒绝");

// 8. 统计页
await page.getByRole("link", { name: "统计" }).click();
await page.getByText("已学").waitFor();
// useLiveQuery 首帧为 0，轮询等数值落定再断言
await page.waitForFunction(
  () => {
    const card = Array.from(document.querySelectorAll("div.rounded-3xl")).find((d) =>
      d.textContent?.includes("已学")
    );
    return Number(card?.querySelector("p")?.textContent) >= 3;
  },
  undefined,
  { timeout: 8000 }
);
const learned = Number(
  await page
    .locator("div.rounded-3xl", { hasText: "已学" })
    .first()
    .locator("p")
    .first()
    .textContent()
);
if (learned < 3) throw new Error(`已学数量异常: ${learned}`);
log(`统计页已学 ${learned} 词`);
await shot("06-stats");

// 9. 登录后再离线冷启动：本地真值仍可用
await context.setOffline(true);
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.getByText("今日任务").waitFor({ timeout: 15000 });
log("登录后离线冷启动依旧可用（本地真值）");
await context.setOffline(false);

// 10. 旧库升级回归：预置 v2 schema 的 IndexedDB → 开应用应自动迁移 dayLogs，无 UpgradeError
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const upErrs = [];
  p.on("pageerror", (e) => upErrs.push(e.message));
  await p.goto(`${BASE}/icons/icon-192.png`); // 同 origin 不启动应用，先种旧库
  await p.evaluate(
    () =>
      new Promise((res, rej) => {
        const rq = indexedDB.open("oxford-vocab", 2);
        rq.onupgradeneeded = () => {
          const db = rq.result;
          db.createObjectStore("reviews", { keyPath: "word" }).createIndex("due", "due");
          db.createObjectStore("days", { keyPath: "date" });
          db.createObjectStore("kv", { keyPath: "key" });
          db.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
        };
        rq.onsuccess = () => {
          const db = rq.result;
          const d = new Date();
          const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const tx = db.transaction(["reviews", "days"], "readwrite");
          tx.objectStore("reviews").put({
            word: "apple",
            ease: 2.5,
            interval: 1,
            due: Date.now(),
            reps: 1,
            lapses: 0,
            last: Date.now(),
          });
          tx.objectStore("days").put({ date, reviewed: 1, learned: 1 });
          tx.oncomplete = () => {
            db.close();
            res();
          };
          tx.onerror = () => rej(tx.error);
        };
        rq.onerror = () => rej(rq.error);
      })
  );
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.getByText("今日任务").waitFor({ timeout: 15000 });
  await p.waitForTimeout(1500);
  const mig = await p.evaluate(
    () =>
      new Promise((res, rej) => {
        const rq = indexedDB.open("oxford-vocab");
        rq.onsuccess = () => {
          const db = rq.result;
          const names = Array.from(db.objectStoreNames);
          const cr = db.transaction("dayLogs").objectStore("dayLogs").count();
          cr.onsuccess = () => {
            db.close();
            res({ names, dayLogs: cr.result });
          };
          cr.onerror = () => rej(cr.error);
        };
        rq.onerror = () => rej(rq.error);
      })
  );
  if (upErrs.some((m) => /Upgrade|DatabaseClosed/.test(m)))
    throw new Error("旧库升级报错: " + upErrs.join("; "));
  if (mig.names.includes("days") || !mig.names.includes("dayLogs") || mig.dayLogs < 1)
    throw new Error(`旧库迁移不完整: ${JSON.stringify(mig)}`);
  log("v2 旧库自动迁移 dayLogs，无 UpgradeError");
  await ctx.close();
}

// 11. 双设备周期收敛：独立全新测试号（零状态、新词配额充足）；B 保持打开不刷新，A 新学 1 词 → B 60s 周期 pull 自动更新
{
  const EMAIL2 = "sync2@test.local";
  const login = async (p, register = false) => {
    await p.goto(`${BASE}/auth`, { waitUntil: "networkidle" });
    if (register) await p.getByRole("button", { name: "注册", exact: true }).click();
    await p.getByPlaceholder("邮箱").fill(EMAIL2);
    await p.getByPlaceholder("密码（至少 8 位）").fill(PASS);
    await p
      .getByRole("button", { name: register ? "注册并开始" : "登录", exact: true })
      .last()
      .click();
    try {
      await p.getByText(/开始学习 · \d+ 词|今日任务已完成/).waitFor({ timeout: 8000 });
    } catch {
      // 账号已存在（上轮残留）：回退登录
      await p.getByRole("button", { name: "登录", exact: true }).first().click();
      await p.getByPlaceholder("邮箱").fill(EMAIL2);
      await p.getByPlaceholder("密码（至少 8 位）").fill(PASS);
      await p.getByRole("button", { name: "登录", exact: true }).last().click();
      await p.getByText(/开始学习 · \d+ 词|今日任务已完成/).waitFor({ timeout: 15000 });
    }
  };
  // 独立浏览器实例：与主流程的 setOffline 网络模拟隔离
  const browser2 = await chromium.launch();
  const ctxA = await browser2.newContext({ viewport: { width: 390, height: 844 } });
  const ctxB = await browser2.newContext({ viewport: { width: 390, height: 844 } });
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  await login(pa, true);
  await pa.waitForTimeout(2000);
  await login(pb);
  await pb.waitForTimeout(2000);
  await pb.getByRole("link", { name: "统计" }).click();
  await pb.getByText("已学").waitFor();
  await pb.waitForFunction(
    () => {
      const card = Array.from(document.querySelectorAll("div.rounded-3xl")).find((d) =>
        d.textContent?.includes("已学")
      );
      return Number(card?.querySelector("p")?.textContent) === 0;
    },
    undefined,
    { timeout: 10000, polling: 500 }
  );
  await pa.getByText(/开始学习 · \d+ 词/).click();
  await pa.getByRole("button", { name: "显示释义" }).click();
  await pa.getByRole("button", { name: "认识", exact: true }).click();
  await pa.waitForTimeout(1500); // A 推送
  await pb.bringToFront();
  await pb.waitForFunction(
    () => {
      const card = Array.from(document.querySelectorAll("div.rounded-3xl")).find((d) =>
        d.textContent?.includes("已学")
      );
      return Number(card?.querySelector("p")?.textContent) >= 1;
    },
    undefined,
    { timeout: 90000, polling: 1000 }
  );
  log("已打开页面 60s 周期 pull 自动收敛它端进度");
  await ctxA.close();
  await ctxB.close();
  await browser2.close();
}

// 12. 组滚动 + 今日列表离线：dailyNew=2 背完一组 → 开放第 2 组；列表离线可见
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto(BASE, { waitUntil: "networkidle" });
  await p.evaluate(
    () =>
      new Promise((res, rej) => {
        const rq = indexedDB.open("oxford-vocab");
        rq.onsuccess = () => {
          const db = rq.result;
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put({ key: "dailyNew", value: 2 });
          tx.oncomplete = () => {
            db.close();
            res();
          };
          tx.onerror = () => rej(tx.error);
        };
        rq.onerror = () => rej(rq.error);
      })
  );
  await p.reload({ waitUntil: "networkidle" });
  await p.getByText(/开始学习 · 2 词/).waitFor();
  for (let i = 0; i < 2; i++) {
    await p.getByText(/开始学习 · \d+ 词/).click();
    await p.getByRole("button", { name: "显示释义" }).click();
    await p.getByRole("button", { name: "认识", exact: true }).click();
    await p
      .getByRole("link", { name: /退出学习|返回首页/ })
      .first()
      .click();
    await p.getByRole("link", { name: /今日已背/ }).waitFor();
  }
  await p.getByText(/第 2 组 · 0\/2/).waitFor();
  await p.getByText(/开始学习 · 2 词/).waitFor();
  log("组滚动：背完一组立即开放下一组（第 2 组 · 0/2）");
  await p.getByRole("link", { name: /今日已背/ }).click();
  await p.getByText(/共 2 词 · 新词 2/).waitFor();
  log("今日已背独立页面：按时间展示 2 词，首页不再内嵌列表");
  await ctx.setOffline(true);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.getByText(/共 2 词 · 新词 2/).waitFor({ timeout: 15000 });
  log("今日已背页面离线可见（本地 studyLog）");
  await ctx.setOffline(false);
  // 今日新词数必须由 studyLog 事件派生：只插一条新词事件、不动 dayLogs，组进度也要前进
  await p.evaluate(
    () =>
      new Promise((res, rej) => {
        const rq = indexedDB.open("oxford-vocab");
        rq.onsuccess = () => {
          const db = rq.result;
          const now = new Date();
          const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
          const tx = db.transaction("studyLog", "readwrite");
          tx.objectStore("studyLog").put({
            clientId: "drift-event-1",
            date,
            word: "ability",
            ts: Date.now(),
            mode: "flash",
            quality: 5,
            isNew: true,
          });
          tx.oncomplete = () => {
            db.close();
            res();
          };
          tx.onerror = () => rej(tx.error);
        };
        rq.onerror = () => rej(rq.error);
      })
  );
  await p.reload({ waitUntil: "networkidle" });
  await p.getByText(/第 2 组 · 1\/2/).waitFor({ timeout: 10000 });
  log("事件派生口径：仅 studyLog 多一条新词事件，组进度也前进（第 2 组 · 1/2）");
  await ctx.close();
}

await browser.close();
const realErrors = errors.filter(
  (e) =>
    !e.includes("favicon") &&
    !e.includes("Failed to load resource") &&
    !e.includes("401") &&
    !e.includes("net::ERR_INTERNET_DISCONNECTED") &&
    !e.includes("Fetch failed") &&
    !e.includes("Failed to fetch RSC payload") // 离线时 Next 预取回退浏览器导航，属预期
);
if (realErrors.length) {
  console.error("页面错误:\n" + realErrors.join("\n"));
  process.exit(1);
}
console.log("\n全部通过 ✅ 截图目录:", SHOTS);
