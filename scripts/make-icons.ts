// The Бусче logo ("little smile"), defined once in a 100x100 space and written out as
// a vector icon.svg (sharp at any size) and as PNGs for the places that need them.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const RED = '#d0112b', WHITE = '#ffffff', DARK = '#3a0e14';
const BODY = { x: 17, y: 21, w: 66, h: 54, r: 18 };
const EYES = [[36, 42], [64, 42]], EYE_R = 5;
const SMILE = { from: [37, 55], control: [50, 66], to: [63, 55], width: 5 };
const WHEELS = [[33, 75], [67, 75]], WHEEL_R = 8;

const circle = ([x, y]: number[], r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
writeFileSync('public/icon.svg', [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
  `<rect width="100" height="100" rx="23" fill="${RED}"/>`,
  `<rect x="${BODY.x}" y="${BODY.y}" width="${BODY.w}" height="${BODY.h}" rx="${BODY.r}" fill="${WHITE}"/>`,
  ...EYES.map((e) => circle(e, EYE_R, RED)),
  `<path d="M${SMILE.from}Q${SMILE.control} ${SMILE.to}" fill="none" stroke="${RED}" stroke-width="${SMILE.width}" stroke-linecap="round"/>`,
  ...WHEELS.map((w) => circle(w, WHEEL_R, DARK)),
  '</svg>\n',
].join('\n'));

// --- PNG rendering, with no image library ---
const near = (x: number, y: number, [cx, cy]: number[], r: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const smile = Array.from({ length: 65 }, (_, i) => {
  const t = i / 64;
  return [0, 1].map((k) => (1 - t) ** 2 * SMILE.from[k] + 2 * (1 - t) * t * SMILE.control[k] + t ** 2 * SMILE.to[k]);
});
function inBody(x: number, y: number) {
  const { x: bx, y: by, w, h, r } = BODY;
  const dx = Math.max(bx + r - x, 0, x - (bx + w - r)), dy = Math.max(by + r - y, 0, y - (by + h - r));
  return x >= bx && x <= bx + w && y >= by && y <= by + h && dx * dx + dy * dy <= r * r;
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function colorAt(x: number, y: number) {
  if (WHEELS.some((w) => near(x, y, w, WHEEL_R))) return DARK;
  if (EYES.some((e) => near(x, y, e, EYE_R))) return RED;
  if (x > 30 && x < 70 && y > 50 && y < 66 && smile.some((p) => near(x, y, p, SMILE.width / 2))) return RED;
  return inBody(x, y) ? WHITE : RED;
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

// Square corners: phones apply their own rounding to these.
for (const size of [180, 512]) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let s = 0; s < 16; s++) { // 4x4 supersampling for smooth edges
        const px = ((x + ((s % 4) + 0.5) / 4) * 100) / size, py = ((y + (Math.floor(s / 4) + 0.5) / 4) * 100) / size;
        rgb(colorAt(px, py)).forEach((v, i) => (sum[i] += v));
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
