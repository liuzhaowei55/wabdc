// 生成 PWA / favicon 图标：黑底圆角方形 + 白色 W / 书页折线（极简风格）
// 矢量源文件写入 public/icons/logo.svg，再用 Playwright 渲染为多尺寸 PNG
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
  [path.join(pub, "apple-touch-icon.png"), 180, false],
  [path.join(process.cwd(), "src/app/icon.png"), 48, false],
]) {
  fs.writeFileSync(file, await render(size, rounded));
}

await browser.close();
console.log("icons generated");
