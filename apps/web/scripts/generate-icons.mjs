// Draws the SalonOS app icons (a light "S" on charcoal) and writes them to public/.
// No image tools needed: pixels are computed here and saved as PNG with node:zlib.
// Run: node scripts/generate-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '..', 'public');
const iconDir = join(publicDir, 'icons');

const INK = [0x2b, 0x2a, 0x28];
const LIGHT = [0xef, 0xe6, 0xda];

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([len, typeAndData, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- the "S" mark
// Two stacked ellipse arcs (unit square coordinates, y grows downwards).
// sHeight = total height of the S as a share of the icon.
function makeMark(sHeight) {
  const R = sHeight / 4.6; // vertical radius of each bowl
  const Rx = R * 1.15; // a bit wider than tall
  const w = R * 0.6; // stroke width
  const cx = 0.5;
  const cy = 0.5;
  const upper = { x: cx, y: cy - R };
  const lower = { x: cx, y: cy + R };
  const deg = Math.PI / 180;
  const capA = { x: upper.x + Rx * Math.cos(-30 * deg), y: upper.y + R * Math.sin(-30 * deg) };
  const capB = { x: lower.x + Rx * Math.cos(150 * deg), y: lower.y + R * Math.sin(150 * deg) };

  const onArc = (px, py, c, keep) => {
    const dx = (px - c.x) / Rx;
    const dy = (py - c.y) / R;
    const d = Math.hypot(dx, dy);
    if (Math.abs(d - 1) * R > w / 2) return false;
    return keep(Math.atan2(dy, dx) / deg);
  };
  // round end caps, squashed the same way as the stroke so they meet it without a notch
  const near = (px, py, p) => Math.hypot(((px - p.x) * R) / Rx, py - p.y) <= w / 2;

  return (px, py) =>
    // upper bowl: from the top-right end (-30°) over the top and left down to the middle (90°)
    onArc(px, py, upper, (a) => a >= 90 || a <= -30) ||
    // lower bowl: from the middle (-90°) round the right and bottom to the lower-left end (150°)
    onArc(px, py, lower, (a) => a >= -90 && a <= 150) ||
    near(px, py, capA) ||
    near(px, py, capB);
}

function insideRoundedSquare(px, py, radius) {
  const qx = Math.max(radius - px, 0, px - (1 - radius));
  const qy = Math.max(radius - py, 0, py - (1 - radius));
  return Math.hypot(qx, qy) <= radius;
}

/** shape: 'rounded' (transparent corners) or 'full' (edge to edge, for maskable / Apple). */
function renderIcon(size, { shape, sHeight }) {
  const mark = makeMark(sHeight);
  const rgba = Buffer.alloc(size * size * 4);
  const SS = 4; // 4x4 samples per pixel for smooth edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0;
      let fg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = (x + (sx + 0.5) / SS) / size;
          const py = (y + (sy + 0.5) / SS) / size;
          const inBg = shape === 'full' || insideRoundedSquare(px, py, 0.22);
          if (!inBg) continue;
          bg++;
          if (mark(px, py)) fg++;
        }
      }
      const i = (y * size + x) * 4;
      if (bg === 0) continue;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round((INK[c] * (bg - fg) + LIGHT[c] * fg) / bg);
      rgba[i + 3] = Math.round((bg / (SS * SS)) * 255);
    }
  }
  return encodePng(size, rgba);
}

mkdirSync(iconDir, { recursive: true });
const outputs = [
  ['icon-192.png', 192, { shape: 'rounded', sHeight: 0.56 }],
  ['icon-512.png', 512, { shape: 'rounded', sHeight: 0.56 }],
  // maskable: the launcher may crop to a circle of 80% — keep the S well inside it
  ['maskable-512.png', 512, { shape: 'full', sHeight: 0.44 }],
  ['apple-touch-icon.png', 180, { shape: 'full', sHeight: 0.52 }],
];
for (const [name, size, opts] of outputs) {
  const png = renderIcon(size, opts);
  writeFileSync(join(iconDir, name), png);
  console.log(`icons/${name}  ${size}x${size}  ${png.length} bytes`);
}

// Favicon: same drawing as SVG (and as <BrandMark/> in src/layouts/ShellNav.tsx).
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2B2A28"/><path d="M39.79 20.26A9 7.83 0 1 0 32 32a9 7.83 0 1 1-7.79 11.74" fill="none" stroke="#EFE6DA" stroke-width="4.7" stroke-linecap="round"/></svg>\n`;
writeFileSync(join(publicDir, 'favicon.svg'), favicon);
console.log('favicon.svg');
