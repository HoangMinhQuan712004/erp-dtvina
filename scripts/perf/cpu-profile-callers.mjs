// Callers of one function in a .cpuprofile, by self time: node scripts/perf/cpu-profile-callers.mjs <file> <functionName> [depth=6]
import fs from 'node:fs';

const profile = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const target = process.argv[3];
const depth = Number(process.argv[4] ?? 6);
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const self = new Map();
profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + profile.timeDeltas[i]));
const chains = new Map();
for (const [id, micros] of self) {
  if (byId.get(id).callFrame.functionName !== target) continue;
  const chain = [];
  for (let x = parent.get(id), d = 0; x && d < depth; x = parent.get(x), d += 1) {
    const f = byId.get(x).callFrame;
    chain.push(`${f.functionName || 'anon'} ${f.url.replace(/^.*node_modules\//u, '').replace(/^file:\/\/\/root\/jobs\/erp2\//u, '')}:${f.lineNumber + 1}`);
  }
  const key = chain.join('  <  ');
  chains.set(key, (chains.get(key) ?? 0) + micros);
}
for (const [key, micros] of [...chains].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`${Math.round(micros / 1000)} ms  ${key}\n`);
