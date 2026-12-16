// 移动端全流程验证：注册/登录 → 词库 → 闪卡 → 拼写 → 统计 → 服务端落库 → 清本地后云端恢复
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

// 1. 未登录 → 跳转 /auth，注册（已存在则登录）
await page.goto(BASE, { waitUntil: "networkidle" });
await page.getByPlaceholder("邮箱").waitFor({ timeout: 30000 });
log("未登录自动跳转登录页");
await shot("00-auth");
await page.getByRole("button", { name: "注册", exact: true }).click();
await page.getByPlaceholder("邮箱").fill(EMAIL);
await page.getByPlaceholder("密码（至少 8 位）").fill(PASS);
await page.getByRole("button", { name: "注册并开始" }).click();
try {
  await page.getByText(/开始学习 · \d+ 词/).waitFor({ timeout: 8000 });
  log("注册成功并进入首页");
} catch {
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.getByRole("button", { name: "登录", exact: true }).last().click();
  await page.getByText(/开始学习 · \d+ 词/).waitFor({ timeout: 15000 });
  log("账号已存在，登录成功");
}
await shot("01-home");

// 2. 词库：搜索 + 详情弹窗
await page.getByRole("link", { name: "词库" }).click();
await page.getByPlaceholder("搜索单词或中文释义").fill("apple");
await page
  .getByRole("button", { name: /^apple/ })
  .first()
  .click();
await page.getByRole("dialog").waitFor();
await page.getByRole("dialog").getByText(/苹果/).first().waitFor();
log("词库搜索 apple，中文释义正常");
await shot("02-list-detail");
await page.getByRole("button", { name: "Close" }).click();

// 3. 闪卡学习
await page.getByRole("link", { name: "今日" }).click();
await page.getByText(/开始学习 · \d+ 词/).click();
await page.getByRole("button", { name: "显示释义" }).waitFor();
await shot("03-flash-front");
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "认识", exact: true }).waitFor();
await shot("04-flash-back");
await page.getByRole("button", { name: "认识", exact: true }).click();
await page.getByText("2/").waitFor();
log("闪卡：翻转 + 认识打分，进度前进");
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "模糊", exact: true }).click();
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "不认识", exact: true }).click();
log("闪卡：模糊 / 不认识打分完成");

// 4. 拼写模式（故意拼错）
await page.getByRole("button", { name: "拼写", exact: true }).click();
const input = page.getByPlaceholder("拼出这个单词");
await input.waitFor();
await input.fill("zzzzwrong");
await page.getByRole("button", { name: "检查" }).click();
await page.getByText("正确拼写").waitFor();
log("拼写：错误答案展示正确拼写");
await shot("05-spell-result");
await page.getByRole("button", { name: "下一个" }).click();

// 5. 退出 → 统计（本地）
await page.getByRole("link", { name: "退出学习" }).click();
await page.getByRole("link", { name: "统计" }).click();
await page.getByText("已学").waitFor();
const learnedSel = () =>
  page.locator("div.rounded-3xl", { hasText: "已学" }).first().locator("p").first();
const learned = Number(await learnedSel().textContent());
if (learned < 4) throw new Error(`已学数量异常: ${learned}`);
log(`统计页已学 ${learned} 词`);
await shot("06-stats");

// 6. 服务端落库校验（同步 + 管理统计）
await page.waitForTimeout(1500); // 等 outbox flush
const syncRes = await page.request.get(`${BASE}/api/sync`);
if (!syncRes.ok()) throw new Error(`/api/sync ${syncRes.status()}`);
const { reviews } = await syncRes.json();
if (reviews.length < 4) throw new Error(`服务端 reviews 不足: ${reviews.length}`);
log(`服务端 reviews ${reviews.length} 条`);

const adminRes = await page.request.get(`${BASE}/api/admin/stats`);
if (adminRes.ok()) {
  const stats = await adminRes.json();
  if (stats.events < 4) throw new Error(`服务端 events 不足: ${stats.events}`);
  log(`管理统计：users=${stats.users} events=${stats.events} topWrong=${stats.topWrong.length} 词`);
} else if (adminRes.status() === 403) {
  log("非管理员账号访问管理统计被拒（403，权限控制正常）");
} else {
  throw new Error(`/api/admin/stats ${adminRes.status()}`);
}

// 7. 清空本地数据 → 重新登录 → 云端恢复
await page.getByRole("link", { name: "今日" }).click();
await page.getByRole("button", { name: "学习设置" }).click();
await page.getByRole("button", { name: "退出登录" }).click();
await page.getByPlaceholder("邮箱").waitFor({ timeout: 15000 });
log("UI 退出登录成功");
await page.evaluate(
  () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase("oxford-vocab");
      req.onsuccess = resolve;
      req.onerror = reject;
      req.onblocked = resolve;
    })
);
await page.reload({ waitUntil: "networkidle" });
await page.getByPlaceholder("邮箱").fill(EMAIL);
await page.getByPlaceholder("密码（至少 8 位）").fill(PASS);
await page.getByRole("button", { name: "登录", exact: true }).last().click();
await page.getByText(/开始学习|今日任务已完成/).waitFor({ timeout: 15000 });
await page.getByRole("link", { name: "统计" }).click();
await page.getByText("已学").waitFor();
await page.waitForTimeout(2000); // 等 pullAndMerge
await page.reload({ waitUntil: "networkidle" });
const restored = Number(await learnedSel().textContent());
if (restored < 4) throw new Error(`云端恢复失败: ${restored}`);
log(`清本地后重新登录，云端恢复 ${restored} 词`);

await browser.close();
const realErrors = errors.filter(
  (e) => !e.includes("favicon") && !e.includes("Failed to load resource") && !e.includes("401") // 未登录时的会话探测属预期
);
if (realErrors.length) {
  console.error("页面错误:\n" + realErrors.join("\n"));
  process.exit(1);
}
console.log("\n全部通过 ✅ 截图目录:", SHOTS);
