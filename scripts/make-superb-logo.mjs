#!/usr/bin/env node
/**
 * Exports the Superb logo (client/assets/brand/superb-logo-source.png, 805x806, transparent) into every image the
 * application serves from public/assets/: favicon.ico/.svg, apple-touch-icon, icon-192/512, logo-mark(-dark), logo(-dark)
 * (mark plus the word "Superbase") and the push badge. Run it again when the logo changes:
 *   node scripts/make-superb-logo.mjs
 * `sharp` is not a dependency of this application. The script loads it from SHARP_PATH, else from the sibling
 * checkout /root/jobs/nocobase's pnpm store. Nothing in the application or its tests imports that path.
 * The SVG mark below is a redraw of the PNG (rounded tile, gradient, bolt); `--check` prints how far it is from the
 * source, so the redraw can be compared by eye and by number.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require(
  process.env.SHARP_PATH ??
    '/root/jobs/nocobase/node_modules/.pnpm/sharp@0.35.5_@types+node@24.13.3/node_modules/sharp',
);

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const SOURCE = at('../client/assets/brand/superb-logo-source.png');
const OUT = (name) => at(`../public/assets/${name}`);

/** Corner points of the bolt in the source's 805x806 space; each corner rounded by RADII. */
const BOLT = [
  [446, 180],
  [421, 342],
  [583, 342],
  [346, 615],
  [373, 457],
  [206, 457],
];
/** Corner radius per bolt corner: the three tips are round, the two inner corners nearly sharp, as in the source. */
const RADII = [34, 3, 26, 34, 3, 26];
const TILE_RX = 165;

function roundedPath(points, radii) {
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i + n - 1) % n];
    const cur = points[i];
    const radius = radii[i];
    const next = points[(i + 1) % n];
    const toward = (a, b) => {
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const len = Math.hypot(dx, dy);
      return [dx / len, dy / len];
    };
    const u = toward(prev, cur);
    const v = toward(next, cur);
    const start = [cur[0] + u[0] * radius, cur[1] + u[1] * radius];
    const end = [cur[0] + v[0] * radius, cur[1] + v[1] * radius];
    d += `${i === 0 ? 'M' : 'L'}${start[0].toFixed(1)} ${start[1].toFixed(1)}Q${cur[0]} ${cur[1]} ${end[0].toFixed(1)} ${end[1].toFixed(1)}`;
  }
  return `${d}Z`;
}

const BOLT_PATH = roundedPath(BOLT, RADII);
const VIEW = '0 0 805 806';
const GRADIENT = (id) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a35db"/><stop offset="1" stop-color="#5b45db"/></linearGradient>`;

/** The mark as one standalone SVG document. */
function markSvg(id = 'g') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW}"><defs>${GRADIENT(id)}</defs><rect width="805" height="806" rx="${TILE_RX}" fill="url(#${id})"/><path d="${BOLT_PATH}" fill="#fcfcfc"/></svg>`;
}

const render = (svg, size, density = 600) =>
  sharp(Buffer.from(svg), { density }).resize(size, size, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });

async function ico(sizes) {
  const images = [];
  for (const size of sizes)
    images.push(await render(markSvg(), size).png().toBuffer());
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((data, i) => {
    const e = 6 + 16 * i;
    header[e] = sizes[i] === 256 ? 0 : sizes[i];
    header[e + 1] = header[e];
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images]);
}

function wordmark(color) {
  // Mark 466 tall on the left, "Superbase" in bold sans after it: the same 2813x466 canvas the old logo had.
  const text = `<text x="540" y="345" font-family="Liberation Sans, Arial, Helvetica, sans-serif" font-weight="700" font-size="330" letter-spacing="-6" fill="${color}">Superbase</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2813" height="466" viewBox="0 0 2813 466"><defs>${GRADIENT('g')}</defs><g transform="scale(${(466 / 806).toFixed(5)})"><rect width="805" height="806" rx="${TILE_RX}" fill="url(#g)"/><path d="${BOLT_PATH}" fill="#fcfcfc"/></g>${text}</svg>`;
}

async function check() {
  const size = 805;
  const a = await sharp(SOURCE)
    .resize(size, size)
    .ensureAlpha()
    .raw()
    .toBuffer();
  const b = await render(markSvg(), size, 72).ensureAlpha().raw().toBuffer();
  let sum = 0;
  let worst = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d =
      (Math.abs(a[i] - b[i]) +
        Math.abs(a[i + 1] - b[i + 1]) +
        Math.abs(a[i + 2] - b[i + 2]) +
        Math.abs(a[i + 3] - b[i + 3])) /
      4;
    sum += d;
    if (d > worst) worst = d;
  }
  console.log(
    `mean channel difference ${(sum / (a.length / 4)).toFixed(2)} / 255, worst pixel ${worst.toFixed(0)}`,
  );
  await sharp(Buffer.from(markSvg()))
    .resize(size, size)
    .png()
    .toFile(process.argv[3] ?? '/dev/null');
}

if (process.argv.includes('--check')) {
  await check();
} else {
  const meta = await sharp(SOURCE).metadata();
  if (meta.width !== 805) throw new Error('Unexpected logo source.');
  const exact = (size) =>
    sharp(SOURCE)
      .resize(size, size, { kernel: 'lanczos3' })
      .png({ compressionLevel: 9 });
  writeFileSync(OUT('favicon.svg'), `${markSvg()}\n`);
  writeFileSync(OUT('favicon.ico'), await ico([16, 32, 48]));
  await exact(1024).toFile(OUT('logo-mark.png'));
  await exact(1024).toFile(OUT('logo-mark-dark.png'));
  await exact(192).toFile(OUT('icon-192.png'));
  await exact(512).toFile(OUT('icon-512.png'));
  // iOS fills transparency with black, so the touch icon is a solid square: the tile is the whole image.
  await sharp(Buffer.from(markSvg().replace(` rx="${TILE_RX}"`, '')), {
    density: 600,
  })
    .resize(180, 180)
    .flatten({ background: '#7040db' })
    .png()
    .toFile(OUT('apple-touch-icon.png'));
  await sharp(Buffer.from(wordmark('#1d1d1f')))
    .png()
    .toFile(OUT('logo.png'));
  await sharp(Buffer.from(wordmark('#f5f5f7')))
    .png()
    .toFile(OUT('logo-dark.png'));
  // The badge is a one-colour mask: only the alpha channel counts, so a white bolt on transparent, no tile.
  const boltOnly = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="190 160 410 480"><path d="${BOLT_PATH}" fill="#fff"/></svg>`;
  await sharp(Buffer.from(boltOnly), { density: 600 })
    .resize(72, 72, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .extend({
      top: 12,
      bottom: 12,
      left: 12,
      right: 12,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toFile(OUT('badge-96.png'));
  console.log('Superb logo exported to public/assets/.');
}
