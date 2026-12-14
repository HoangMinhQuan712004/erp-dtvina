// Reload of a page: the time until the page's CONTENT shows (not the splash), cold (cache cleared, a first visit) and warm
// (cache filled, the address typed again or F5). Signed in once first. One line per load and a median line per mode.
//   BASE=https://127.0.0.1:13480/main ADMIN_FILE=/srv/erp/staging/admin.txt PATHS=/,/inbox REPS=5 CPU=1 RTT=0 \
//     node scripts/perf/measure-reload.mjs
// Marks (ms from the start of the navigation): html = HTML arrived; js = the entry script finished; splash = the splash
// replaced (the client drew its first element); shell = the application frame (<main>) is in the page; content = <main>
// holds at least MIN_NODES (100) elements; fcp, lcp; long = sum of the main thread's long tasks; req, api =
// requests started. `DETAIL=1` also prints the API calls with their start and end (the order the start-up asks).
// Use an https address behind an own h2 Caddy (`tls internal`). Chrome does not cache anything from an origin whose
// certificate error was bypassed (`--ignore-certificate-errors`, `ignoreHTTPSErrors`): every "warm" load would go to the
// network. The certificate is accepted by its public-key hash instead (`--ignore-certificate-errors-spki-list`), which
// leaves the cache on.
import crypto from 'node:crypto';
import os from 'node:os';
import tls from 'node:tls';
import { chromium } from '@playwright/test';
import { loadAdmin } from './creds.mjs';

// BASES=a,b measures several builds alternately (rep by rep), so a load on the machine hits all of them alike.
const BASES = (process.env.BASES ?? process.env.BASE ?? 'https://127.0.0.1:13480/main').split(',');
const BASE = BASES[0];
const paths = (process.env.PATHS ?? '/').split(',');
const REPS = Number(process.env.REPS ?? 5);
const CPU = Number(process.env.CPU ?? 1);
const RTT = Number(process.env.RTT ?? 0);
const WIDTH = Number(process.env.WIDTH ?? 1440);
const MIN_NODES = Number(process.env.MIN_NODES ?? 100);
const DETAIL = process.env.DETAIL === '1';
const modes = (process.env.MODES ?? 'cold,warm').split(',');
const admin = loadAdmin();

const probe = (minNodes) => {
  const marks = { splash: 0, shell: 0, content: 0, long: 0, fcp: 0, lcp: 0 };
  window.__marks = marks;
  const now = () => Math.round(performance.now());
  const check = () => {
    const root = document.getElementById('root');
    const first = root?.firstElementChild;
    if (!marks.splash && root && first && !first.classList.contains('app-bootstrap-loading')) marks.splash = now();
    const main = document.querySelector('main');
    if (!marks.shell && main) marks.shell = now();
    if (!marks.content && main && main.querySelectorAll('*').length >= minNodes) marks.content = now();
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { marks.long += e.duration; })).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.name === 'first-contentful-paint') marks.fcp = Math.round(e.startTime); })).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { marks.lcp = Math.round(e.startTime); })).observe({ type: 'largest-contentful-paint', buffered: true });
};

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const avail = Number((await import('node:fs')).readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1]) / 1024;
console.log(`# reload bases ${BASES.join(' ')} cpu x${CPU} rtt ${RTT} width ${WIDTH} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} MemAvailable ${avail | 0} MB`);
console.log('base\tpage\tmode\thtml\tjs\tsplash\tshell\tcontent\tfcp\tlcp\tlong\treq\tapi');

const spkiOf = (url) =>
  new Promise((resolve, reject) => {
    const { hostname, port } = new URL(url);
    const socket = tls.connect({ host: hostname, port: Number(port) || 443, rejectUnauthorized: false, servername: hostname }, () => {
      const key = socket.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' });
      socket.end();
      resolve(crypto.createHash('sha256').update(key).digest('base64'));
    });
    socket.on('error', reject);
  });
const spkis = [...new Set(BASES.filter((b) => b.startsWith('https:')))];
const args = await Promise.all(spkis.map(async (b) => `--ignore-certificate-errors-spki-list=${await spkiOf(b)}`));
const browser = await chromium.launch({ args: args.length ? [`--ignore-certificate-errors-spki-list=${args.map((a) => a.slice(a.indexOf('=') + 1)).join(',')}`] : [] });
const label = (b) => new URL(b).port || b;
try {
  const contexts = new Map();
  for (const base of BASES) {
    const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: 900 } });
    await context.addInitScript(probe, MIN_NODES);
    const login = await context.newPage();
    await login.goto(`${base}/login`);
    await login.locator('input[name=identifier]').fill(admin.username);
    await login.locator('input[name=password]').fill(admin.password);
    await login.locator('button[type=submit]').click();
    await login.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
    await login.waitForLoadState('networkidle');
    await login.close();
    contexts.set(base, context);
  }
  for (const path of paths) {
    for (const mode of modes) {
      const rows = new Map(BASES.map((b) => [b, []]));
      if (mode === 'warm') {
        for (const [base, context] of contexts) {
          const w = await context.newPage();
          await w.goto(`${base}${path}`);
          await w.waitForLoadState('networkidle');
          await w.close();
        }
      }
      for (let rep = 0; rep < REPS; rep++) {
        for (const [base, context] of contexts) {
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send('Network.enable');
          if (mode === 'cold') await cdp.send('Network.clearBrowserCache');
          if (RTT) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: RTT, downloadThroughput: -1, uploadThroughput: -1 });
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
          const reqs = [];
          const t0 = { v: 0 };
          cdp.on('Network.requestWillBeSent', (e) => {
            if (e.request.url.startsWith('data:')) return;
            if (!t0.v) t0.v = e.timestamp;
            reqs.push({ id: e.requestId, url: e.request.url, start: Math.round((e.timestamp - t0.v) * 1000), end: 0 });
          });
          cdp.on('Network.loadingFinished', (e) => {
            const r = reqs.find((x) => x.id === e.requestId);
            if (r) r.end = Math.round((e.timestamp - t0.v) * 1000);
          });
          await page.goto(`${base}${path}`);
          await page.waitForFunction(() => window.__marks?.content > 0, undefined, { timeout: 30000 }).catch(() => undefined);
          await page.waitForLoadState('networkidle');
          const m = await page.evaluate(() => {
            const nav = performance.getEntriesByType('navigation')[0];
            const entry = performance.getEntriesByType('resource').find((r) => /\/assets\/index-[^/]+\.js$/u.test(r.name));
            return { ...window.__marks, html: Math.round(nav.responseEnd), js: entry ? Math.round(entry.responseEnd) : 0 };
          });
          const api = reqs.filter((r) => r.url.includes('/api/'));
          rows.get(base).push({ ...m, req: reqs.length, api: api.length });
          if (DETAIL && rep === 0)
            for (const r of api) console.log(`   ${String(r.start).padStart(5)} -> ${String(r.end).padStart(5)} ${r.url.replace(base, '').slice(0, 90)}`);
          if (process.env.EACH === '1') console.log(`${label(base)}\t${path}\t${mode}\t${m.html}\t${m.js}\t${m.splash}\t${m.shell}\t${m.content}\t${m.fcp}\t${m.lcp}\t${Math.round(m.long)}\t${reqs.length}\t${api.length}`);
          await page.close();
        }
      }
      for (const base of BASES) {
        const r = rows.get(base);
        const med = (k) => Math.round(median(r.map((x) => x[k])));
        console.log(`${label(base)}\t${path}\t${mode} MEDIAN\t${med('html')}\t${med('js')}\t${med('splash')}\t${med('shell')}\t${med('content')}\t${med('fcp')}\t${med('lcp')}\t${med('long')}\t${med('req')}\t${med('api')}`);
      }
    }
  }
} finally {
  await browser.close();
}
