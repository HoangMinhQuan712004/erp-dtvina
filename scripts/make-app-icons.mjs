#!/usr/bin/env node
/**
 * Builds the square icons the web manifest and iOS need (docs/design/platform.md, "HTTPS và thông báo trình duyệt")
 * from public/assets/logo-mark.png: the mark centred on a white tile with a margin, at 180, 192 and 512 pixels.
 * Run it again after the logo changes: `node scripts/make-app-icons.mjs`. Uses only Node's zlib, since the machine
 * has no image tools and the result is committed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';

const root = new URL('../public/assets/', import.meta.url);
const source = readFileSync(new URL('logo-mark.png', root));

function chunks(png) {
  const list = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    list.push({
      type: png.toString('latin1', offset + 4, offset + 8),
      data: png.subarray(offset + 8, offset + 8 + length),
    });
    offset += 12 + length;
  }
  return list;
}

function decode(png) {
  const all = chunks(png);
  const header = all.find((chunk) => chunk.type === 'IHDR').data;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  if (header[8] !== 8 || header[9] !== 6 || header[12] !== 0)
    throw new Error('Expected an 8-bit RGBA, non-interlaced PNG.');
  const raw = inflateSync(
    Buffer.concat(
      all.filter((chunk) => chunk.type === 'IDAT').map((chunk) => chunk.data),
    ),
  );
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0;
      let value = line[x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const estimate = left + up - upLeft;
        const [a, b, c] = [
          Math.abs(estimate - left),
          Math.abs(estimate - up),
          Math.abs(estimate - upLeft),
        ];
        value += a <= b && a <= c ? left : b <= c ? up : upLeft;
      }
      pixels[y * stride + x] = value & 0xff;
    }
  }
  return { width, height, pixels };
}

function encode(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1)
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The mark scaled into a white square tile with a 12% margin, by averaging the source pixels under each target pixel. */
function tile(image, size) {
  const inner = Math.round(size * 0.76);
  const scale = Math.max(image.width, image.height) / inner;
  const drawnWidth = Math.round(image.width / scale);
  const drawnHeight = Math.round(image.height / scale);
  const left = Math.floor((size - drawnWidth) / 2);
  const top = Math.floor((size - drawnHeight) / 2);
  const out = Buffer.alloc(size * size * 4, 255);
  for (let y = 0; y < drawnHeight; y += 1)
    for (let x = 0; x < drawnWidth; x += 1) {
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (
        let sy = Math.floor(y * scale);
        sy < Math.min(image.height, Math.floor((y + 1) * scale));
        sy += 1
      )
        for (
          let sx = Math.floor(x * scale);
          sx < Math.min(image.width, Math.floor((x + 1) * scale));
          sx += 1
        ) {
          const index = (sy * image.width + sx) * 4;
          const alpha = image.pixels[index + 3];
          r += image.pixels[index] * alpha;
          g += image.pixels[index + 1] * alpha;
          b += image.pixels[index + 2] * alpha;
          a += alpha;
          n += 1;
        }
      if (!n) continue;
      const coverage = a / (255 * n);
      const target = ((top + y) * size + left + x) * 4;
      const blend = (sum) =>
        Math.round((a ? sum / a : 255) * coverage + 255 * (1 - coverage));
      out[target] = blend(r);
      out[target + 1] = blend(g);
      out[target + 2] = blend(b);
      out[target + 3] = 255;
    }
  return out;
}

/**
 * The notification badge Android shows in the status bar: only the alpha channel counts, so the mark is drawn white on
 * a transparent square with a small margin (web push, docs/design/build-decisions.md "Thông báo đẩy dễ nhận ra").
 */
function badge(image, size) {
  const inner = Math.round(size * 0.84);
  const scale = Math.max(image.width, image.height) / inner;
  const drawnWidth = Math.round(image.width / scale);
  const drawnHeight = Math.round(image.height / scale);
  const left = Math.floor((size - drawnWidth) / 2);
  const top = Math.floor((size - drawnHeight) / 2);
  const out = Buffer.alloc(size * size * 4, 0);
  for (let y = 0; y < drawnHeight; y += 1)
    for (let x = 0; x < drawnWidth; x += 1) {
      let [a, n] = [0, 0];
      for (
        let sy = Math.floor(y * scale);
        sy < Math.min(image.height, Math.floor((y + 1) * scale));
        sy += 1
      )
        for (
          let sx = Math.floor(x * scale);
          sx < Math.min(image.width, Math.floor((x + 1) * scale));
          sx += 1
        ) {
          a += image.pixels[(sy * image.width + sx) * 4 + 3];
          n += 1;
        }
      if (!n) continue;
      const target = ((top + y) * size + left + x) * 4;
      out[target] = 255;
      out[target + 1] = 255;
      out[target + 2] = 255;
      out[target + 3] = Math.round(a / n);
    }
  return out;
}

const image = decode(source);
writeFileSync(new URL('badge-96.png', root), encode(96, 96, badge(image, 96)));
console.log('public/assets/badge-96.png 96x96');
for (const [name, size] of [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
]) {
  writeFileSync(new URL(name, root), encode(size, size, tile(image, size)));
  console.log(`public/assets/${name} ${size}x${size}`);
}
