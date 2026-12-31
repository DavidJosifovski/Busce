// Draws the app icon (a white bus on red) and writes it as PNG, with no image library.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

type Box = [x: number, y: number, w: number, h: number, r: number, color: number[]];
const RED = [200, 16, 46], WHITE = [255, 255, 255];
const boxes: Box[] = [
  [128, 100, 256, 290, 48, WHITE],
  [158, 152, 196, 108, 16, RED],
  [204, 118, 104, 16, 8, RED],
  [164, 300, 44, 44, 22, RED],
  [304, 300, 44, 44, 22, RED],
  [152, 370, 48, 52, 14, WHITE],
  [312, 370, 48, 52, 14, WHITE],
];

function inside(px: number, py: number, [x, y, w, h, r]: Box) {
  const dx = Math.max(x + r - px, 0, px - (x + w - r)), dy = Math.max(y + r - py, 0, py - (y + h - r));
  return px >= x && px <= x + w && py >= y && py <= y + h && dx * dx + dy * dy <= r * r;
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

for (const size of [180, 512]) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let s = 0; s < 16; s++) { // 4x4 supersampling for smooth edges
        const px = ((x + ((s % 4) + 0.5) / 4) * 512) / size, py = ((y + (Math.floor(s / 4) + 0.5) / 4) * 512) / size;
        let color = RED;
        for (const b of boxes) if (inside(px, py, b)) color = b[5];
        color.forEach((v, i) => (sum[i] += v));
      }
      sum.forEach((v, i) => (raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(v / 16)));
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  writeFileSync(`public/icon-${size}.png`, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}
