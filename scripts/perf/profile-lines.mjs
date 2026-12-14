// Self time by ORIGINAL source file and line from a .cpuprofile of an unminified build (`APP_BUILD_SOURCEMAP=1 APP_BUILD_MINIFY=0`),
// using the profiler's per-line ticks, so the statements a module runs at top level are named too (a function-start map names only
// the function). `node scripts/perf/profile-lines.mjs <profile> <assets dir> [top=40] [bySource|byLine]`
import fs from 'node:fs';

const TRACE = new URL('../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs', import.meta.url).href;
const { TraceMap, originalPositionFor } = await import(TRACE);
const [, , file, dir, topArg, modeArg] = process.argv;
const top = Number(topArg ?? 40);
const mode = modeArg ?? 'bySource';
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const interval = (profile.endTime - profile.startTime) / profile.samples.length;
const tracers = new Map();
const tracer = (name) => {
  if (!tracers.has(name)) tracers.set(name, fs.existsSync(`${dir}/${name}.map`) ? new TraceMap(JSON.parse(fs.readFileSync(`${dir}/${name}.map`, 'utf8'))) : null);
  return tracers.get(name);
};
const nameOf = (s) => {
  const pkg = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)[^/]+|[^/]+)/u.exec(s)?.[1];
  return pkg ? `pkg:${pkg}` : s.replace(/^(\.\.\/)+/u, '').replace(/^.*?\/erp2\//u, '');
};
const sums = new Map();
for (const node of profile.nodes) {
  const { url, functionName } = node.callFrame;
  const hit = node.hitCount ?? 0;
  if (!hit || functionName === '(idle)') continue;
  const t = tracer(url.replace(/^.*\/assets\//u, ''));
  if (!t || !node.positionTicks) {
    const key = functionName.startsWith('(') ? functionName : url.replace(/^.*\//u, '') || '(native)';
    sums.set(key, (sums.get(key) ?? 0) + hit * interval);
    continue;
  }
  for (const { line, ticks } of node.positionTicks) {
    const o = originalPositionFor(t, { line, column: 0 });
    const key = o.source ? (mode === 'byLine' ? `${nameOf(o.source)}:${o.line}` : nameOf(o.source)) : `${url.replace(/^.*\//u, '')}:${line}`;
    sums.set(key, (sums.get(key) ?? 0) + ticks * interval);
  }
}
[...sums].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([k, v]) => console.log(`${String(Math.round(v / 1000)).padStart(5)} ms  ${k}`));
