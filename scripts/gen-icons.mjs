// 生成 PWA / favicon 图标：黑底圆角方形 + 白色 W / 书页折线（极简风格）
// 矢量源文件写入 public/icons/logo.svg，再用 Playwright 渲染为多尺寸 PNG / ICO
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

function logoSvg(rounded) {
  const bg = rounded
    ? '<rect width="512" height="512" rx="112" fill="#0A0A0A"/>'
    : '<rect width="512" height="512" fill="#0A0A0A"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  ${bg}
  <g fill="none" stroke="#FAFAFA" stroke-width="30" stroke-linecap="round" stroke-linejoin="round">
    <path d="M132 156 L194 338 L256 220 L318 338 L380 156"/>
    <path d="M190 394 H322" stroke-width="20"/>
  </g>
</svg>
`;
}

function ico(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(entries.length * 16);
  let offset = 6 + entries.length * 16;
  entries.forEach(({ size, data }, i) => {
    const b = i * 16;
    dir[b] = size >= 256 ? 0 : size;
    dir[b + 1] = size >= 256 ? 0 : size;
    dir[b + 2] = 0;
    dir[b + 3] = 0;
    dir.writeUInt16LE(1, b + 4);
    dir.writeUInt16LE(32, b + 6);
    dir.writeUInt32LE(data.length, b + 8);
    dir.writeUInt32LE(offset, b + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.data)]);
}

const pub = path.join(process.cwd(), "public");
fs.mkdirSync(path.join(pub, "icons"), { recursive: true });
fs.writeFileSync(path.join(pub, "icons/logo.svg"), logoSvg(true));

const browser = await chromium.launch();
const page = await browser.newPage();

async function render(size, rounded) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${logoSvg(rounded)}`
  );
  return page.screenshot({ omitBackground: true });
}

for (const [file, size, rounded] of [
  [path.join(pub, "icons/icon-192.png"), 192, true],
  [path.join(pub, "icons/icon-512.png"), 512, true],
  [path.join(pub, "icons/icon-512-maskable.png"), 512, false],
  [path.join(pub, "apple-touch-icon.png"), 180, false],
  [path.join(process.cwd(), "src/app/icon.png"), 48, false],
]) {
  fs.writeFileSync(file, await render(size, rounded));
}

// 圆角透明背景保证 PNG 为 RGBA（Next 处理 favicon.ico 时要求 RGBA）
const faviconEntries = [];
for (const size of [16, 32, 48]) {
  faviconEntries.push({ size, data: await render(size, true) });
}
fs.writeFileSync(path.join(process.cwd(), "src/app/favicon.ico"), ico(faviconEntries));

await browser.close();
console.log("icons generated");
