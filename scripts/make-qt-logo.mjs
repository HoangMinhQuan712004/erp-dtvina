#!/usr/bin/env node
/**
 * Writes every image the application serves from public/assets/ from the QT Mold logo
 * (client/assets/brand/qt-logo-source.png): node scripts/make-qt-logo.mjs
 * `sharp` is not a dependency of this application; the script loads it from SHARP_PATH or the sibling checkout.
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require(
  process.env.SHARP_PATH ??
    '/root/jobs/nocobase/node_modules/.pnpm/sharp@0.35.5_@types+node@24.13.3/node_modules/sharp',
);
const OUT = (name) =>
  fileURLToPath(new URL(`../public/assets/${name}`, import.meta.url));

const TILE = 'M802 13L1565 457L800 918L40 457Z';
const T =
  'M450 286H792V397H539ZM575 452H792V564H662ZM695 617H792V746ZM816 286H1139L959 400V543L816 746Z';
const BLUE = '#07518f';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

const svg = (viewBox, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const mark = `<path d="${TILE}" fill="${BLUE}"/><path d="${T}" fill="#fff"/>`;
const square = svg('40 -297 1525 1525', mark);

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
])
  await png(square, size).toFile(OUT(name));
// iOS fills transparency with black: a white square with a margin around the mark.
await png(svg('-28 -365 1661 1661', mark), 180)
  .flatten({ background: '#ffffff' })
  .toFile(OUT('apple-touch-icon.png'));
// The wide logo is the mark alone, cut to its own edges.
for (const name of ['logo.png', 'logo-dark.png'])
  await png(svg('40 13 1525 905', mark), 786, 466).toFile(OUT(name));
// The push badge is a one-colour mask: only alpha counts, so the diamond with the T cut out of it.
await png(
  svg(
    '-28 -365 1661 1661',
    `<path fill-rule="evenodd" fill="#fff" d="${TILE}${T}"/>`,
  ),
  96,
).toFile(OUT('badge-96.png'));
console.log('QT Mold logo written to public/assets/.');
