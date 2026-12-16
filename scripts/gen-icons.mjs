// 生成 PWA 图标：黑底白色圆环（极简风格），纯 Node 无第三方依赖
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixel) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, size);
      const o = rowStart + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeIcon(size, { rounded }) {
  const c = size / 2;
  const outer = size * 0.3;
  const inner = size * 0.205;
  const corner = size * 0.22;
  return png(size, (x, y) => {
    if (rounded) {
      // 圆角矩形外 → 透明
      const dx = Math.max(corner - x, x - (size - corner), 0);
      const dy = Math.max(corner - y, y - (size - corner), 0);
      if (dx * dx + dy * dy > corner * corner) return [0, 0, 0, 0];
    }
    const d = Math.hypot(x - c, y - c);
    if (d <= outer && d >= inner) return [255, 255, 255, 255];
    return [10, 10, 10, 255];
  });
}

const pub = path.join(process.cwd(), "public");
fs.mkdirSync(path.join(pub, "icons"), { recursive: true });
fs.writeFileSync(path.join(pub, "icons/icon-192.png"), makeIcon(192, { rounded: true }));
fs.writeFileSync(path.join(pub, "icons/icon-512.png"), makeIcon(512, { rounded: true }));
fs.writeFileSync(path.join(pub, "apple-touch-icon.png"), makeIcon(180, { rounded: false }));
console.log("icons generated");
