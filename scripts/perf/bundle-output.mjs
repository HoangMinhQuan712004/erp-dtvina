// Output bytes of the entry chunk per package or app folder, from the source map's mappings (what each source contributes to
// the minified file, after tree-shaking, unlike the source sizes of `bundle-contents.mjs`).
//   node scripts/perf/bundle-output.mjs <dir>/assets [chunk file, default the entry] [top=40]
import fs from 'node:fs';
import path from 'node:path';

const TRACE = new URL('../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs', import.meta.url).href;
const { TraceMap, decodedMappings } = await import(TRACE);
const dir = process.argv[2];
const entryName = process.argv[3] && process.argv[3] !== 'entry' ? process.argv[3] : /src="\.\/assets\/([^"]+\.js)"/u.exec(fs.readFileSync(path.join(dir, '..', 'index.html'), 'utf8'))[1];
const top = Number(process.argv[4] ?? 40);
const code = fs.readFileSync(path.join(dir, entryName), 'utf8').split('\n');
const map = new TraceMap(JSON.parse(fs.readFileSync(path.join(dir, `${entryName}.map`), 'utf8')));
const mappings = decodedMappings(map);
const groupOf = (s) => {
  const pkg = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)[^/]+|[^/]+)/u.exec(s)?.[1];
  if (pkg) return pkg;
  const rel = s.replace(/^(\.\.\/)+/u, '').replace(/^.*?\/erp2\//u, '');
  const parts = rel.split('/');
  return parts.length > 2 ? parts.slice(0, parts[0] === 'client' ? 3 : 2).join('/') : parts[0];
};
const FILES = process.env.FILES; // FILES=client/pages/accounting lists the files of that group one by one
const bytes = new Map();
let total = 0;
mappings.forEach((segments, lineIndex) => {
  const line = code[lineIndex] ?? '';
  segments.forEach((seg, i) => {
    const end = i + 1 < segments.length ? segments[i + 1][0] : line.length;
    const len = Math.max(0, end - seg[0]);
    total += len;
    const source = seg.length > 1 ? map.sources[seg[1]] : undefined;
    const key = source ? (FILES && groupOf(source).startsWith(FILES) ? source.replace(/^(\.\.\/)+/u, '').replace(/^.*?\/erp2\//u, '') : groupOf(source)) : '(generated)';
    bytes.set(key, (bytes.get(key) ?? 0) + len);
  });
});
console.log(`${entryName}: ${(total / 1024).toFixed(0)} KB minified, by source:`);
[...bytes].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([k, v]) => console.log(`${String(Math.round(v / 1024)).padStart(6)} KB  ${k}`));
