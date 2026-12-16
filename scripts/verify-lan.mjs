// 局域网 HTTP（非安全上下文）专项：nanoid 打分推进 + 单屏布局（按钮在视口内、释义区内部滚动）
import { chromium } from "playwright";

const BASE = process.env.LAN_URL ?? "http://192.168.124.6:3000";
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const log = (...a) => console.log("✓", ...a);

await page.goto(BASE, { waitUntil: "networkidle" });
console.log("isSecureContext:", await page.evaluate(() => window.isSecureContext));
await page.getByText(/开始学习 · \d+ 词/).click();
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "认识", exact: true }).waitFor();

// 单屏布局：三个打分按钮完整落在视口内（第一词长释义背面）
for (const name of ["不认识", "模糊", "认识"]) {
  const box = await page.getByRole("button", { name, exact: true }).boundingBox();
  if (!box || box.y + box.height > 844 || box.y < 0)
    throw new Error(`按钮 ${name} 超出视口: ${JSON.stringify(box)}`);
}
log("打分按钮全部完整显示在一屏内");

// 释义区滚动策略：内容放得下时不滚动；放不下时仅卡片内部滚动、整页与按钮不动
const measure = () =>
  page.evaluate(() => {
    const card = document.querySelector("[data-learn] button.overflow-y-auto");
    return {
      inner: card ? card.scrollHeight - card.clientHeight : -1,
      page: document.documentElement.scrollHeight - window.innerHeight,
    };
  });
const tall = await measure();
if (tall.page > 2) throw new Error(`整页不应滚动: ${JSON.stringify(tall)}`);
await page.screenshot({ path: "data/shots/08-one-screen.png" });
await page.setViewportSize({ width: 390, height: 640 });
await page.waitForTimeout(300);
const short = await measure();
if (short.inner <= 0) throw new Error(`矮屏下释义区应内部滚动: ${JSON.stringify(short)}`);
if (short.page > 2) throw new Error(`矮屏下整页不应滚动: ${JSON.stringify(short)}`);
const boxSmall = await page.getByRole("button", { name: "认识", exact: true }).boundingBox();
if (!boxSmall || boxSmall.y + boxSmall.height > 640)
  throw new Error(`矮屏下按钮超出视口: ${JSON.stringify(boxSmall)}`);
log(`高屏整页不滚动；矮屏释义区内部滚动 ${short.inner}px、按钮仍在屏内`);
await page.screenshot({ path: "data/shots/09-small-screen.png" });
await page.setViewportSize({ width: 390, height: 844 });

// 打分推进（nanoid 在非安全上下文可用）
await page.getByRole("button", { name: "认识", exact: true }).click();
await page.getByText("2/").waitFor({ timeout: 8000 });
log("非安全上下文下打分正常推进（nanoid 生效）");

// 拼写模式按钮也在视口内
await page.getByRole("button", { name: "拼写", exact: true }).click();
await page.getByPlaceholder("拼出这个单词").waitFor();
const checkBox = await page.getByRole("button", { name: "检查" }).boundingBox();
if (!checkBox || checkBox.y + checkBox.height > 844)
  throw new Error(`拼写检查按钮超出视口: ${JSON.stringify(checkBox)}`);
log("拼写模式操作按钮同样在一屏内");

// 回归：学习页点 ❎ 返回首页后外壳 padding 恢复（Next Activity 会保留隐藏 learn 节点）
await page.getByRole("link", { name: "退出学习" }).click();
await page.getByText(/开始学习 · \d+ 词/).waitFor();
await page.waitForTimeout(300);
const pl = await page.evaluate(() => getComputedStyle(document.querySelector("main")).paddingLeft);
if (pl !== "20px") throw new Error(`返回首页后 padding 未恢复: ${pl}`);
log("返回首页后 main 左右 padding 恢复 20px");

await browser.close();
if (errs.length) {
  console.error("页面错误:\n" + errs.join("\n"));
  process.exit(1);
}
console.log("\n局域网专项全部通过 ✅");
