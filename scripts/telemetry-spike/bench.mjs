// Spike: latency of the same request sequence, with or without the SDK. Usage: node bench.mjs <baseUrl> <cookieFile> <label>
import { readFileSync } from 'node:fs';
const [base, cookieFile, label] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, 'utf8').split('\n').filter((l) => l && !l.startsWith('#') || l.startsWith('#HttpOnly_'))
  .map((l) => l.replace(/^#HttpOnly_/, '').split('\t')).filter((p) => p.length >= 7).map((p) => `${p[5]}=${p[6]}`).join('; ');
async function run(path, n, concurrency, headers = {}) {
  const times = [];
  let next = 0;
  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < n) {
      next += 1;
      const t = performance.now();
      const res = await fetch(base + path, { headers });
      await res.arrayBuffer();
      times.push(performance.now() - t);
    }
  }));
  const total = performance.now() - started;
  times.sort((a, b) => a - b);
  const q = (p) => times[Math.min(times.length - 1, Math.floor(p * times.length))].toFixed(2);
  return `${path.padEnd(32)} c=${concurrency} n=${n} p50=${q(0.5)}ms p95=${q(0.95)}ms p99=${q(0.99)}ms rps=${(n / total * 1000).toFixed(0)}`;
}
const auth = { cookie };
await run('/api/users?page=1&pageSize=20', 200, 1, auth); // warm-up
console.log(label);
console.log(await run('/api/healthz', 2000, 1));
console.log(await run('/api/users?page=1&pageSize=20', 2000, 1, auth));
console.log(await run('/api/users?page=1&pageSize=20', 2000, 10, auth));
