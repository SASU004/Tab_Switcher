/*
 * Brave Tab Switcher - optional icon generator.
 *
 * This Node script is a development utility, not part of the extension. It
 * rasterises the toolbar/extension artwork and writes icons/icon16.png,
 * icon32.png, icon48.png and icon128.png. The generated icons are committed,
 * so you only need this if you change the artwork:
 *
 *   node make-icons.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 512;
const pixels = new Float64Array(SIZE * SIZE * 4); // premultiplied RGBA 0..1

function blend(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || a <= 0) return;
  const i = (y * SIZE + x) * 4;
  const inv = 1 - a;
  pixels[i] = r * a + pixels[i] * inv;
  pixels[i + 1] = g * a + pixels[i + 1] * inv;
  pixels[i + 2] = b * a + pixels[i + 2] * inv;
  pixels[i + 3] = a + pixels[i + 3] * inv;
}

function hex(value) {
  const v = value.replace('#', '');
  return [
    parseInt(v.slice(0, 2), 16) / 255,
    parseInt(v.slice(2, 4), 16) / 255,
    parseInt(v.slice(4, 6), 16) / 255
  ];
}

function inRoundedRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px >= x + w || py >= y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

function fillRounded(x, y, w, h, r, color, alpha) {
  const [cr, cg, cb] = hex(color);
  const a = alpha === undefined ? 1 : alpha;
  for (let py = Math.max(0, Math.floor(y)); py < Math.min(SIZE, Math.ceil(y + h)); py++) {
    for (let px = Math.max(0, Math.floor(x)); px < Math.min(SIZE, Math.ceil(x + w)); px++) {
      if (inRoundedRect(px + 0.5, py + 0.5, x, y, w, h, r)) {
        blend(px, py, cr, cg, cb, a);
      }
    }
  }
}

function strokeRounded(x, y, w, h, r, width, color, alpha) {
  fillRounded(x, y, w, h, r, color, alpha);
  fillRounded(x + width, y + width, w - width * 2, h - width * 2, Math.max(0, r - width), '#000000', 0);
  // The inner erase above is wrong for compositing; rebuild instead.
}

// Build the icon without erase tricks.
function build() {
  // Background rounded square with a vertical gradient.
  const top = hex('#313244'); // Catppuccin Mocha surface0
  const bottom = hex('#11111b'); // crust
  const radius = 118;
  for (let y = 0; y < SIZE; y++) {
    const t = y / (SIZE - 1);
    const r = top[0] + (bottom[0] - top[0]) * t;
    const g = top[1] + (bottom[1] - top[1]) * t;
    const b = top[2] + (bottom[2] - top[2]) * t;
    for (let x = 0; x < SIZE; x++) {
      if (inRoundedRect(x + 0.5, y + 0.5, 8, 8, SIZE - 16, SIZE - 16, radius)) {
        blend(x, y, r, g, b, 1);
      }
    }
  }

  // Subtle accent glow in the top-left.
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (x - 150) / 260;
      const dy = (y - 120) / 220;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1 && inRoundedRect(x + 0.5, y + 0.5, 8, 8, SIZE - 16, SIZE - 16, radius)) {
        // Catppuccin Mocha mauve glow.
        blend(x, y, 203 / 255, 166 / 255, 247 / 255, 0.18 * (1 - d));
      }
    }
  }

  // Back card (outlined, translucent).
  const bx = 152, by = 124, bw = 236, bh = 196, br = 34;
  fillRounded(bx, by, bw, bh, br, '#cba6f7', 0.9);
  fillRounded(bx + 9, by + 9, bw - 18, bh - 18, br - 9, '#1e1e2e', 1);
  fillRounded(bx + 9, by + 9, bw - 18, bh - 18, br - 9, '#cba6f7', 0.22);

  // Front card (Catppuccin text with a mauve header strip).
  const fx = 96, fy = 196, fw = 268, fh = 208, fr = 36;
  fillRounded(fx, fy, fw, fh, fr, '#cdd6f4', 1);

  // Header strip: rounded on top, square at the bottom.
  fillRounded(fx, fy, fw, 58, fr, '#cba6f7', 1);
  fillRounded(fx, fy + 30, fw, 28, 0, '#cba6f7', 1);

  // Three little tab dots on the header.
  const dotY = fy + 29;
  [0, 1, 2].forEach((index) => {
    const cx = fx + 34 + index * 30;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - dotY;
        if (dx * dx + dy * dy <= 64) {
          blend(x, y, 17 / 255, 17 / 255, 27 / 255, 0.72);
        }
      }
    }
  });

  // A soft grey title line and a shorter subtitle line on the white card.
  fillRounded(fx + 34, fy + 88, 150, 20, 10, '#a6adc8', 1);
  fillRounded(fx + 34, fy + 126, 196, 16, 8, '#bac2de', 1);
  fillRounded(fx + 34, fy + 160, 118, 16, 8, '#bac2de', 1);

  // Thin accent ring around the front card.
  // Draw an outer ring first, then the card content over the middle.
  const ringOuter = 4;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const outer = inRoundedRect(x + 0.5, y + 0.5, fx - ringOuter, fy - ringOuter, fw + ringOuter * 2, fh + ringOuter * 2, fr + ringOuter);
      const inner = inRoundedRect(x + 0.5, y + 0.5, fx, fy, fw, fh, fr);
      if (outer && !inner) {
        blend(x, y, 203 / 255, 166 / 255, 247 / 255, 0.62);
      }
    }
  }
}

function downsample(target) {
  const scale = SIZE / target;
  const out = Buffer.alloc(target * target * 4);
  for (let y = 0; y < target; y++) {
    for (let x = 0; x < target; x++) {
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      const sx0 = Math.floor(x * scale);
      const sy0 = Math.floor(y * scale);
      const sx1 = Math.min(SIZE, Math.ceil((x + 1) * scale));
      const sy1 = Math.min(SIZE, Math.ceil((y + 1) * scale));
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const i = (sy * SIZE + sx) * 4;
          r += pixels[i];
          g += pixels[i + 1];
          b += pixels[i + 2];
          a += pixels[i + 3];
          count++;
        }
      }
      const o = (y * target + x) * 4;
      const aa = a / count;
      if (aa > 0.0001) {
        out[o] = Math.round(Math.min(1, r / count / aa) * 255);
        out[o + 1] = Math.round(Math.min(1, g / count / aa) * 255);
        out[o + 2] = Math.round(Math.min(1, b / count / aa) * 255);
      }
      out[o + 3] = Math.round(Math.min(1, aa) * 255);
    }
  }
  return out;
}

let crcTable = null;
function crc32(buffer) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function encodePng(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

build();

const outDir = path.join(__dirname, 'icons');
fs.mkdirSync(outDir, { recursive: true });

[16, 32, 48, 128].forEach((size) => {
  const rgba = downsample(size);
  fs.writeFileSync(path.join(outDir, 'icon' + size + '.png'), encodePng(rgba, size));
  console.log('wrote icon' + size + '.png');
});
