// Self time by ORIGINAL source file inside time windows measured from the click, for a .cpuprofile written by
// `storage/ui-workflow/vong-3/vai-tro-sua-thang/hieu-nang.mjs` (PROFILE=<label> PROFILE_DIR=<dir>) on a build with source
// maps (`APP_BUILD_SOURCEMAP=1`). The click is the first sample whose function is `click`.
//   node scripts/perf/profile-window.mjs <profile> <assets dir> [windows=0-120,120-260,260-420] [top=8]
// Function start positions are mapped, not each line, so a minified build names the function's file and the function.
import fs from 'node:fs';
import path from 'node:path';

const TRACE = new URL(
  '../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs',
  import.meta.url,
).href;
const { TraceMap, originalPositionFor } = await import(TRACE);
const [, , file, dir, windowsArg = '0-120,120-260,260-420', topArg = '8'] =
  process.argv;
const windows = windowsArg.split(',').map((w) => w.split('-').map(Number));
const top = Number(topArg);
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const maps = new Map();
function mapOf(url) {
  const name = url.split('/').pop();
  if (!maps.has(name)) {
    const f = path.join(dir, `${name}.map`);
    maps.set(
      name,
      fs.existsSync(f)
        ? new TraceMap(JSON.parse(fs.readFileSync(f, 'utf8')))
        : null,
    );
  }
  return maps.get(name);
}
function label(node) {
  const cf = node.callFrame;
  const map = cf.url ? mapOf(cf.url) : null;
  if (!map)
    return (
      cf.functionName || `(${cf.url ? cf.url.split('/').pop() : 'native'})`
    );
  const o = originalPositionFor(map, {
    line: cf.lineNumber + 1,
    column: cf.columnNumber,
  });
  const source = (o.source ?? '?')
    .replace(/^.*node_modules\/\.pnpm\//, 'pkg:')
    .replace(/^(\.\.\/)+/, '');
  return `${source}${o.name ? ` ${o.name}` : ''}`;
}
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const labels = new Map();
const timeline = [];
let t = profile.startTime;
profile.samples.forEach((id, i) => {
  t += profile.timeDeltas[i];
  timeline.push([
    (t - profile.startTime) / 1000,
    id,
    profile.timeDeltas[i + 1] ? profile.timeDeltas[i + 1] / 1000 : 0,
  ]);
});
// The native `click` is not always sampled (it is a short leaf); then the first busy sample after an idle stretch is the click.
const click =
  timeline.find(([, id]) => byId.get(id).callFrame.functionName === 'click') ??
  timeline.find(
    ([, id]) =>
      !['(idle)', '(program)', '(root)'].includes(
        byId.get(id).callFrame.functionName,
      ),
  );
const t0 = click ? click[0] : 0;
for (const [from, to] of windows) {
  const agg = new Map();
  let busy = 0;
  for (const [at, id, dt] of timeline) {
    const rel = at - t0;
    if (rel < from || rel >= to) continue;
    const node = byId.get(id);
    if (node.callFrame.functionName === '(idle)') continue;
    if (!labels.has(id)) labels.set(id, label(node));
    const key = labels.get(id);
    agg.set(key, (agg.get(key) ?? 0) + dt);
    busy += dt;
  }
  console.log(
    `window ${from}-${to} ms after the click: busy ${busy.toFixed(0)} ms`,
  );
  for (const [key, ms] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, top))
    console.log(`  ${ms.toFixed(1).padStart(6)}  ${key}`);
}
