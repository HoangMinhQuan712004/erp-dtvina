// Network cost of opening a page on the build: requests, bytes, the longest chain of requests that waited for one another
// ("rounds", the waterfall's depth), and the time until the network is quiet, at added round-trip times (CDP latency).
// A request's round is 1 + the largest round among the requests that had finished when it began; the page's rounds are
// the largest of them. Cold = browser cache cleared (a first visit), warm = the second load in the same context.
//   BASE=http://127.0.0.1:13220/main RTT=0,100 PATHS=/,/accounting/sales-invoices node scripts/perf/measure-waterfall.mjs
//   MODES=cold (default cold,warm) and REPS=3 repeat each load, since the rounds vary from run to run.
//   DETAIL=1 prints every request of the cold load of each page (start, end, round, bytes, URL).
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13220/main';
const rtts = (process.env.RTT ?? '0,100').split(',').map(Number);
const paths = (process.env.PATHS ?? '/').split(',');
const DETAIL = process.env.DETAIL === '1';
const modes = (process.env.MODES ?? 'cold,warm').split(',');
const reps = Number(process.env.REPS ?? 1);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const avail = Number(fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1]) / 1024;
console.log(`# waterfall base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} MemAvailable ${avail | 0} MB`);
console.log('page\trtt\tmode\tquiet ms\trequests\tapi\tKB (wire)\trounds\tapi rounds\tended on');

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const login = await context.newPage();
  await login.goto(`${BASE}/login`);
  await login.locator('input[name=identifier]').fill(admin.username);
  await login.locator('input[name=password]').fill(admin.password);
  await login.locator('button[type=submit]').click();
  await login.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await login.waitForLoadState('networkidle');
  await login.close();
  for (const path of paths) {
    for (const rtt of rtts) {
      for (const mode of modes)
      for (let rep = 0; rep < reps; rep++) {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        if (mode === 'cold') await cdp.send('Network.clearBrowserCache');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: rtt, downloadThroughput: -1, uploadThroughput: -1 });
        const rows = new Map();
        const t0 = Date.now();
        cdp.on('Network.requestWillBeSent', (e) => {
          if (e.request.url.startsWith('data:')) return;
          rows.set(e.requestId, { url: e.request.url, method: e.request.method, start: Date.now() - t0, bytes: 0, end: undefined });
        });
        cdp.on('Network.loadingFinished', (e) => {
          const r = rows.get(e.requestId);
          if (r) {
            r.end = Date.now() - t0;
            r.bytes = e.encodedDataLength;
          }
        });
        cdp.on('Network.loadingFailed', (e) => {
          const r = rows.get(e.requestId);
          if (r) r.end = Date.now() - t0;
        });
        await page.goto(`${BASE}${path}`);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(500);
        const list = [...rows.values()].filter((r) => r.end !== undefined).sort((a, b) => a.start - b.start);
        const roundOf = (set) => {
          for (const r of set) {
            const before = set.filter((o) => o !== r && o.end <= r.start);
            r.round = 1 + Math.max(0, ...before.map((o) => o.round ?? 0));
          }
          return Math.max(0, ...set.map((r) => r.round));
        };
        const rounds = roundOf(list);
        const apis = list.filter((r) => r.url.includes('/api/'));
        const apiRounds = roundOf(apis);
        const quiet = Math.max(0, ...list.map((r) => r.end));
        const kb = Math.round(list.reduce((n, r) => n + r.bytes, 0) / 1024);
        console.log(`${path}\t${rtt}\t${mode}\t${quiet}\t${list.length}\t${apis.length}\t${kb}\t${rounds}\t${apiRounds}\t${new URL(page.url()).pathname.replace(/^\/main/u, '') === path ? 'same' : new URL(page.url()).pathname}`);
        if (DETAIL && mode === 'cold' && rtt === rtts[rtts.length - 1]) {
          roundOf(list);
          for (const r of list)
            console.log(`   ${String(r.start).padStart(5)} -> ${String(r.end).padStart(5)} r${r.round} ${String(Math.round(r.bytes / 1024)).padStart(5)}KB ${r.method} ${r.url.replace(BASE, '').slice(0, 100)}`);
        }
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
