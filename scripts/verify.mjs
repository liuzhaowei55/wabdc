// local-first 全流程验证：
// 游客离线学习 → SW 冷启动离线 → 联网注册补传 → LWW 旧时间戳不覆盖 → 统计
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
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
await page.waitForFunction(async () => {
  const c = await caches.open("oxford-v1");
  return (await c.match("/data/oxford-vocab.json")) != null;
});
log("Service Worker 就绪，词库已入缓存");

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
