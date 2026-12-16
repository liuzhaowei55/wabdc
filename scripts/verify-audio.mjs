// 发音本地缓存专项：首点落 IDB → 二点零网络 → 刷新后 IDB 读取 → 离线可播 → LRU 收敛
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
let proxyReqs = 0;
page.on("request", (r) => {
  if (r.url().includes("/api/audio?")) proxyReqs++;
});
const log = (...a) => console.log("✓", ...a);

const spy = () =>
  page.evaluate(() => {
    window.__plays = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) {
      window.__plays.push(this.src);
      return orig.apply(this, a);
    };
  });
const plays = () => page.evaluate(() => window.__plays);
const audioCount = () =>
  page.evaluate(
    () =>
      new Promise((res, rej) => {
        const rq = indexedDB.open("oxford-vocab");
        rq.onsuccess = () => {
          const db = rq.result;
          const cr = db.transaction("audio").objectStore("audio").count();
          cr.onsuccess = () => {
            db.close();
            res(cr.result);
          };
          cr.onerror = () => rej(cr.error);
        };
        rq.onerror = () => rej(rq.error);
      })
  );
const enterLearn = async () => {
  await page.getByText(/开始学习 · \d+ 词/).click();
  await page.getByRole("button", { name: "播放英式发音" }).first().waitFor();
};

await page.goto(BASE, { waitUntil: "networkidle" });
await spy();
await enterLearn();
await page.getByRole("button", { name: "播放英式发音" }).first().click();
await page.waitForFunction(() => window.__plays?.length >= 1, undefined, { timeout: 15000 });
let p = await plays();
if (!p[0].startsWith("blob:")) throw new Error(`首点未走 blob: ${p[0]}`);
if (proxyReqs !== 1) throw new Error(`首点代理请求数异常: ${proxyReqs}`);
if ((await audioCount()) !== 1) throw new Error("首点未落 IndexedDB");
log("首次点击：代理取字节 → blob 起播 → 落 IndexedDB");

await page.getByRole("button", { name: "播放英式发音" }).first().click();
await page.waitForFunction(() => window.__plays?.length >= 2);
p = await plays();
if (proxyReqs !== 1) throw new Error(`二点仍走网络: ${proxyReqs}`);
if (!p[1].startsWith("blob:")) throw new Error("二点未走本地缓存");
log("二次点击：零网络请求，内存 objectURL 直接起播");

// 刷新清空内存 → 应走 IndexedDB 读取，仍零网络（reload 停留在 /learn）
await page.reload({ waitUntil: "networkidle" });
await spy();
await page.getByRole("button", { name: "播放英式发音" }).first().waitFor();
await page.getByRole("button", { name: "播放英式发音" }).first().click();
await page.waitForFunction(() => window.__plays?.length >= 1, undefined, { timeout: 8000 });
p = await plays();
if (proxyReqs !== 1) throw new Error(`刷新后仍走网络: ${proxyReqs}`);
if (!p[0].startsWith("blob:")) throw new Error("刷新后未走 IDB 缓存");
log("刷新后：IndexedDB 读取起播，零网络请求");

// 离线：已缓存发音仍可播
await context.setOffline(true);
await page.getByRole("button", { name: "播放英式发音" }).first().click();
await page.waitForFunction(() => window.__plays?.length >= 2);
p = await plays();
if (!p[1].startsWith("blob:")) throw new Error("离线未走本地缓存");
log("离线：已缓存发音正常起播");
await context.setOffline(false);

// LRU：灌 405 条假记录，再缓存一个新词 → 收敛到 400
await page.evaluate(
  () =>
    new Promise((res, rej) => {
      const rq = indexedDB.open("oxford-vocab");
      rq.onsuccess = () => {
        const db = rq.result;
        const tx = db.transaction("audio", "readwrite");
        const st = tx.objectStore("audio");
        for (let i = 0; i < 405; i++) st.put({ url: `dummy:${i}`, blob: new Blob(["x"]), ts: i });
        tx.oncomplete = () => {
          db.close();
          res();
        };
        tx.onerror = () => rej(tx.error);
      };
      rq.onerror = () => rej(rq.error);
    })
);
await page.getByRole("button", { name: "显示释义" }).click();
await page.getByRole("button", { name: "认识", exact: true }).click();
await page.getByRole("button", { name: "播放英式发音" }).first().waitFor();
await page.getByRole("button", { name: "播放英式发音" }).first().click();
await page.waitForFunction(() => window.__plays?.length >= 3, undefined, { timeout: 15000 });
await page.waitForFunction(
  () =>
    new Promise((res) => {
      const rq = indexedDB.open("oxford-vocab");
      rq.onsuccess = () => {
        const db = rq.result;
        const cr = db.transaction("audio").objectStore("audio").count();
        cr.onsuccess = () => {
          db.close();
          res(cr.result === 400);
        };
      };
    }),
  undefined,
  { timeout: 8000 }
);
log("LRU：405+1 条收敛到 400 条上限");

await browser.close();
const real = errs.filter((e) => !/favicon|Failed to fetch RSC payload/.test(e));
if (real.length) {
  console.error("页面错误:\n" + real.join("\n"));
  process.exit(1);
}
console.log("\n发音缓存专项全部通过 ✅");
