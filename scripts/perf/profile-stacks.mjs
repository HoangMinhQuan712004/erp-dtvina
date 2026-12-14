// The call stacks that spend the most time inside a window after the click, for a .cpuprofile of a build with source maps (see
// profile-window.mjs). `MATCH=<text>` keeps only stacks that pass through a function whose mapped label contains the text.
//   MATCH=compilePath node scripts/perf/profile-stacks.mjs <profile> <assets dir> 250-420 [top=6] [depth=14]
import fs from 'node:fs';
import path from 'node:path';

const TRACE = new URL('../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs', import.meta.url).href;
const { TraceMap, originalPositionFor } = await import(TRACE);
const [, , file, dir, windowArg = '0-400', topArg = '6', depthArg = '14'] = process.argv;
const [from, to] = windowArg.split('-').map(Number);
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const maps = new Map();
const mapOf = (url) => {
  const name = url.split('/').pop();
  if (!maps.has(name)) {
    const f = path.join(dir, `${name}.map`);
    maps.set(name, fs.existsSync(f) ? new TraceMap(JSON.parse(fs.readFileSync(f, 'utf8'))) : null);
  }
  return maps.get(name);
};
const label = (node) => {
  const cf = node.callFrame;
  const map = cf.url ? mapOf(cf.url) : null;
  if (!map) return cf.functionName || '(native)';
  const o = originalPositionFor(map, { line: cf.lineNumber + 1, column: cf.columnNumber });
  const source = (o.source ?? '?').replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, '').replace(/^.*\/erp2\//, '');
  return `${source}${o.name ? ` ${o.name}` : ''}:${o.line ?? ''}`;
};
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const labelOf = new Map();
const lab = (id) => (labelOf.has(id) ? labelOf.get(id) : (labelOf.set(id, label(byId.get(id))), labelOf.get(id)));
let t = profile.startTime;
const times = profile.samples.map((_, i) => ((t += profile.timeDeltas[i]), (t - profile.startTime) / 1000));
const clickIndex = profile.samples.findIndex((id) => byId.get(id).callFrame.functionName === 'click');
const t0 = clickIndex >= 0 ? times[clickIndex] : 0;
const agg = new Map();
profile.samples.forEach((id, i) => {
  const rel = times[i] - t0;
  if (rel < from || rel >= to) return;
  if (byId.get(id).callFrame.functionName === '(idle)') return;
  const stack = [];
  for (let n = id; n !== undefined; n = parent.get(n)) stack.push(lab(n));
  if (process.env.MATCH && !stack.some((s) => s.includes(process.env.MATCH))) return;
  const shown = process.env.ONLY ? stack.filter((s) => s.includes(process.env.ONLY)) : stack;
  const key = shown.slice(0, Number(depthArg)).join('\n      < ');
  agg.set(key, (agg.get(key) ?? 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000);
});
for (const [key, ms] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, Number(topArg))) console.log(`${ms.toFixed(1)} ms\n      ${key}\n`);
