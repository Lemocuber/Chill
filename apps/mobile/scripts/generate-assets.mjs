import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
const colors = {
  bg: [245, 242, 234, 255],
  surface: [255, 253, 247, 255],
  moss: [97, 117, 95, 255],
  leaf: [221, 232, 201, 255],
  clay: [178, 103, 94, 255],
  transparent: [0, 0, 0, 0]
};

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = data => {
  let c = 0xffffffff;
  for (const b of data) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, data, tail]);
};
const writePng = (path, width, height, pixels) => {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    pixels.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  writeFileSync(path, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]));
};
const image = (width, height, fill) => {
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set(fill, i);
  return {
    width,
    height,
    pixels,
    set(x, y, color) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const i = (y * width + x) * 4;
      pixels.set(color, i);
    },
    circle(cx, cy, radius, color) {
      const r2 = radius * radius;
      for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(height, Math.ceil(cy + radius)); y += 1) {
        for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(width, Math.ceil(cx + radius)); x += 1) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r2) this.set(x, y, color);
        }
      }
    },
    ring(cx, cy, radius, stroke, color) {
      const outer = radius * radius;
      const inner = (radius - stroke) * (radius - stroke);
      for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(height, Math.ceil(cy + radius)); y += 1) {
        for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(width, Math.ceil(cx + radius)); x += 1) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          const d = dx * dx + dy * dy;
          if (d <= outer && d >= inner) this.set(x, y, color);
        }
      }
    },
    smile(cx, cy, radius, stroke, color) {
      const s2 = stroke * stroke;
      for (let y = Math.floor(cy); y < Math.min(height, Math.ceil(cy + radius)); y += 1) {
        for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(width, Math.ceil(cx + radius)); x += 1) {
          const t = (x + 0.5 - cx) / radius;
          if (Math.abs(t) > 0.78) continue;
          const targetY = cy + Math.sqrt(Math.max(0, 1 - t * t)) * radius * 0.34;
          const d = (y + 0.5 - targetY) ** 2;
          if (d <= s2) this.set(x, y, color);
        }
      }
    }
  };
};
const launcher = () => {
  const im = image(1024, 1024, colors.bg);
  im.circle(512, 512, 330, colors.surface);
  im.ring(512, 512, 258, 42, colors.moss);
  im.ring(512, 512, 150, 48, colors.leaf);
  im.circle(512, 512, 82, colors.moss);
  im.smile(512, 628, 186, 22, colors.clay);
  writePng(join(out, "icon.png"), im.width, im.height, im.pixels);
};
const adaptive = () => {
  const im = image(1024, 1024, colors.transparent);
  im.circle(512, 512, 286, colors.surface);
  im.ring(512, 512, 224, 44, colors.moss);
  im.ring(512, 512, 124, 48, colors.leaf);
  im.circle(512, 512, 70, colors.moss);
  im.smile(512, 622, 166, 20, colors.clay);
  writePng(join(out, "adaptive-icon.png"), im.width, im.height, im.pixels);
};
const splash = () => {
  const im = image(1242, 2436, colors.bg);
  im.circle(621, 1120, 250, colors.surface);
  im.ring(621, 1120, 190, 34, colors.moss);
  im.ring(621, 1120, 100, 36, colors.leaf);
  im.circle(621, 1120, 54, colors.moss);
  im.smile(621, 1218, 146, 16, colors.clay);
  writePng(join(out, "splash.png"), im.width, im.height, im.pixels);
};

launcher();
adaptive();
splash();
