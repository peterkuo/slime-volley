import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'icons');
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function makePng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 4;
      const nx = x / size;
      const ny = y / size;
      let r = 14, g = 165, b = 233; // sky
      if (ny > 0.72) { r = 251; g = 191; b = 36; } // sand
      // Net
      if (Math.abs(nx - 0.5) < 0.025 && ny > 0.48 && ny < 0.75) { r = 248; g = 250; b = 252; }
      // Left slime dome
      if (ny < 0.72 && Math.hypot(nx - 0.27, ny - 0.72) < 0.16) { r = 250; g = 204; b = 21; }
      // Right slime dome
      if (ny < 0.72 && Math.hypot(nx - 0.73, ny - 0.72) < 0.16) { r = 244; g = 63; b = 94; }
      // Volleyball
      if (Math.hypot(nx - 0.5, ny - 0.28) < 0.11) { r = 255; g = 255; b = 255; }
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

for (const s of [180, 192, 512]) {
  writeFileSync(join(outDir, `app-${s}.png`), makePng(s));
}
