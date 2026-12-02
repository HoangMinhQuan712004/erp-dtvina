// Summarises a V8 .cpuprofile: self time by function and by package, after the first `skipMs` of the run.
//   node scripts/perf/cpu-profile-top.mjs <file.cpuprofile> [top=25]
// Make one with: node --cpu-prof --cpu-prof-dir=/tmp/perf/prof --import tsx server/standalone.ts (SIGINT writes it).
import fs from 'node:fs';

const profile = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const top = Number(process.argv[3] ?? 25);
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const self = new Map();
const dt = profile.timeDeltas;
for (let i = 0; i < profile.samples.length; i += 1) self.set(profile.samples[i], (self.get(profile.samples[i]) ?? 0) + (dt[i] ?? 0));
const fn = new Map();
const pkg = new Map();
let total = 0;
for (const [id, micros] of self) {
  const n = byId.get(id);
  const { functionName, url, lineNumber } = n.callFrame;
  const name = `${functionName || '(anon)'} ${url.replace(/^.*node_modules\//u, '').replace(/^file:\/\/\/root\/jobs\/erp2\//u, '')}:${lineNumber + 1}`;
  fn.set(name, (fn.get(name) ?? 0) + micros);
  const m = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/u.exec(url);
  const group = m ? m[1] : url.includes('/erp2/') ? 'app (server/)' : url || '(native)';
  pkg.set(group, (pkg.get(group) ?? 0) + micros);
  total += micros;
}
const show = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([k, v]) => console.log(`${String(Math.round(v / 1000)).padStart(7)} ms ${((v / total) * 100).toFixed(1).padStart(5)}%  ${k}`));
console.log(`total ${Math.round(total / 1000)} ms`);
console.log('--- by package');
show(pkg);
console.log('--- by function');
show(fn);
