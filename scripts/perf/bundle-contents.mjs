// What is inside the built chunks: bytes of source per package (node_modules) or app folder, per chunk, read from the source
// maps of a build made with `APP_BUILD_SOURCEMAP=1 pnpm exec vite build --outDir <dir>`.
//   node scripts/perf/bundle-contents.mjs <dir>/assets [entry=index-*.js] [top=40]
// Prints the entry chunk's size (raw and gzip), the chunks it imports statically (those load before the page starts), and its
// largest contents by package. A chunk named in `import(...)` only is not counted: it loads on demand.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = process.argv[2];
const entryPattern = new RegExp(process.argv[3] ?? '^index-[\\w-]+\\.js$', 'u');
const top = Number(process.argv[4] ?? 40);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
const html = path.join(dir, '..', 'index.html');
const entryName = fs.existsSync(html) ? /src="\.\/assets\/([^"]+\.js)"/u.exec(fs.readFileSync(html, 'utf8'))?.[1] : files.find((f) => entryPattern.test(f));
if (!entryName) throw new Error('entry chunk not found');

const read = (f) => fs.readFileSync(path.join(dir, f));
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const staticImports = (f) => {
  // Rollup writes `import ... from "./x.js"` and `import "./x.js"` at the top; dynamic imports are `import("./x.js")`.
  const text = read(f).toString('utf8');
  const out = new Set();
  for (const m of text.matchAll(/(?:^|[;}\n])\s*(?:import|export)\s*(?:[^"'()]*?from\s*)?["']\.\/([^"']+\.js)["']/gu)) out.add(m[1]);
  return [...out];
};

const seen = new Set();
const order = [];
const visit = (f) => {
  if (seen.has(f) || !files.includes(f)) return;
  seen.add(f);
  order.push(f);
  staticImports(f).forEach(visit);
};
visit(entryName);
console.log('--- chunks loaded at start (entry and its static imports)');
let rawTotal = 0;
let gzTotal = 0;
for (const f of order) {
  const buf = read(f);
  const gz = zlib.gzipSync(buf).length;
  rawTotal += buf.length;
  gzTotal += gz;
  if (buf.length > 20 * 1024 || f === entryName) console.log(`${kb(buf.length).padStart(9)} raw ${kb(gz).padStart(8)} gzip  ${f}`);
}
console.log(`${order.length} chunks, ${kb(rawTotal)} raw, ${kb(gzTotal)} gzip in total`);

const groupOf = (source) => {
  const m = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)[^/]+|[^/]+)/u.exec(source);
  if (m) return m[1];
  const rel = source.replace(/^(\.\.\/)+/u, '').replace(/^.*?\/erp2\//u, '');
  const parts = rel.split('/');
  return parts.length > 2 ? parts.slice(0, parts[0] === 'client' ? 3 : 2).join('/') : parts[0];
};
const sizes = new Map();
for (const f of order) {
  const mapFile = path.join(dir, `${f}.map`);
  if (!fs.existsSync(mapFile)) continue;
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
  // Bytes of generated code per source: the map's mappings give each segment's generated column; cheaper and good enough is
  // the length of the source content, which is what the bundle holds before minification.
  (map.sources ?? []).forEach((source, i) => {
    const content = map.sourcesContent?.[i];
    if (typeof content !== 'string') return;
    const key = `${groupOf(source)}`;
    sizes.set(key, (sizes.get(key) ?? 0) + content.length);
  });
}
console.log(`--- largest contents of the start-up chunks (source bytes before minifying, top ${top})`);
[...sizes].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([k, v]) => console.log(`${kb(v).padStart(9)}  ${k}`));
