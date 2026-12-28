#!/usr/bin/env node
/**
 * Writes every image the application serves from public/assets/ from the DT Vina mark, the same drawing as
 * client/components/brand-bolt-geometry.ts: SHARP_PATH=<folder of the package> node scripts/make-dtv-logo.mjs
 * `sharp` is not a dependency of this application, so the path of an installed copy is given by hand.
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_PATH ?? 'sharp');
const OUT = (name) =>
  fileURLToPath(new URL(`../public/assets/${name}`, import.meta.url));

const TILE =
  'M14 0H50A14 14 0 0 1 64 14V50A14 14 0 0 1 50 64H14A14 14 0 0 1 0 50V14A14 14 0 0 1 14 0Z';
const DT =
  'M11 19H20C27.7 19 32 24 32 32S27.7 45 20 45H11ZM17 24.6V39.4H20C23.9 39.4 25.8 37 25.8 32S23.9 24.6 20 24.6ZM34.5 19H53V24.7H46.8V45H40.7V24.7H34.5Z';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

const svg = (body, viewBox = '0 0 64 64') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const ground =
  '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c2c2e"/><stop offset="1" stop-color="#000"/></linearGradient></defs>';
const letters = `<path d="${DT}" fill="#fff"/>`;
const square = svg(`${ground}<path d="${TILE}" fill="url(#g)"/>${letters}`);

const png = (source, width, height = width) =>
  sharp(Buffer.from(source), { density: 300 })
    .resize(width, height, { fit: 'contain', background: CLEAR })
    .png({ compressionLevel: 9 });

async function ico(sizes) {
  const images = [];
  for (const size of sizes) images.push(await png(square, size).toBuffer());
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((data, i) => {
    const e = 6 + 16 * i;
    header[e] = sizes[i];
    header[e + 1] = sizes[i];
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images]);
}

writeFileSync(OUT('favicon.svg'), `${square}\n`);
writeFileSync(OUT('favicon.ico'), await ico([16, 32, 48]));
for (const [name, size] of [
  ['logo-mark.png', 1024],
  ['logo-mark-dark.png', 1024],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['logo.png', 512],
  ['logo-dark.png', 512],
])
  await png(square, size).toFile(OUT(name));
// iOS rounds the corners itself and fills transparency with black: the ground runs to the edges.
await png(
  svg(`${ground}<rect width="64" height="64" fill="url(#g)"/>${letters}`),
  180,
)
  .flatten({ background: '#000000' })
  .toFile(OUT('apple-touch-icon.png'));
// The push badge is a one-colour mask: only alpha counts, so the square with the letters cut out of it.
await png(
  svg(`<path fill-rule="evenodd" fill="#fff" d="${TILE}${DT}"/>`, '-4 -4 72 72'),
  96,
).toFile(OUT('badge-96.png'));
console.log('DT Vina logo written to public/assets/.');
