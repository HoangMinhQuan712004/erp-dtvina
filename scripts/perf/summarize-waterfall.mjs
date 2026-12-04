// Median per page and RTT of the lines measure-waterfall.mjs printed (quiet ms, requests, api, KB, rounds, api rounds).
//   node scripts/perf/summarize-waterfall.mjs wf-before.txt [wf-after.txt]
import fs from 'node:fs';
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const read = (file) => {
  const groups = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const c = line.split('\t');
    if (c.length < 10 || c[1] === 'rtt') continue;
    const key = `${c[0]}\t${c[1]}`;
    const g = groups.get(key) ?? [];
    g.push(c.slice(3, 9).map(Number));
    groups.set(key, g);
  }
  return new Map([...groups].map(([k, g]) => [k, [0, 1, 2, 3, 4, 5].map((i) => med(g.map((r) => r[i])))]));
};
const files = process.argv.slice(2).map(read);
console.log('page\trtt\t' + files.map((_, i) => `[${i}] quiet ms/req/api/rounds/api rounds`).join('\t'));
for (const key of files[0].keys())
  console.log(key + '\t' + files.map((f) => { const v = f.get(key); return v ? `${v[0]} / ${v[1]} / ${v[2]} / ${v[4]} / ${v[5]}` : '-'; }).join('\t'));
