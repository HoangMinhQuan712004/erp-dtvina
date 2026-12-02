// Usage: node scripts/perf/log-stats.mjs <request log files...>
// Per "METHOD path": count, p50, p95, max (ms), sorted by total time. TOP=<n> limits rows (default 45).
import fs from 'node:fs';

const rows = new Map();
for (const f of process.argv.slice(2)) {
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (!o.req || typeof o.durationMs !== 'number') continue;
    const k = `${o.req.method} ${o.req.path}`;
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push(o.durationMs);
  }
}
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
const out = [...rows].map(([k, a]) => {
  a.sort((x, y) => x - y);
  return { k, n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), max: a.at(-1), total: a.reduce((s, x) => s + x, 0) };
});
out.sort((a, b) => b.total - a.total);
for (const r of out.slice(0, Number(process.env.TOP ?? 45))) {
  console.log(
    `${String(r.n).padStart(6)} p50=${String(r.p50).padStart(5)} p95=${String(r.p95).padStart(5)} max=${String(r.max).padStart(6)}  ${r.k}`,
  );
}
