// The main thread's long animation frames while one page reloads (warm cache): start, duration, and the scripts in each (what
// called them, how long, how much of it was forced style and layout). Unlike a CPU profile this adds almost no overhead, so the
// times are the ones a person sees. `BASE=<https origin>/main PATH_=/ node scripts/perf/load-frames.mjs`
import crypto from 'node:crypto';
import tls from 'node:tls';
import { chromium } from '@playwright/test';
import { loadAdmin } from './creds.mjs';

const BASE = process.env.BASE ?? 'https://127.0.0.1:13480/main';
const PATH_ = process.env.PATH_ ?? '/';
const admin = loadAdmin();
const spki = await new Promise((resolve, reject) => {
  const u = new URL(BASE);
  const s = tls.connect({ host: u.hostname, port: Number(u.port) || 443, rejectUnauthorized: false }, () => {
    resolve(crypto.createHash('sha256').update(s.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' })).digest('base64'));
    s.end();
  });
  s.on('error', reject);
});
const browser = await chromium.launch({ args: [`--ignore-certificate-errors-spki-list=${spki}`] });
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.__loaf = [];
    window.__marks = {};
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        window.__loaf.push({
          start: Math.round(e.startTime), dur: Math.round(e.duration), block: Math.round(e.blockingDuration), style: Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0),
          scripts: e.scripts.map((s) => ({ src: String(s.sourceURL).replace(/^.*\//u, '').slice(0, 40), invoker: String(s.invoker).replace(/^.*\//u, '').slice(0, 50), type: s.invokerType, dur: Math.round(s.duration), forced: Math.round(s.forcedStyleAndLayoutDuration), pause: Math.round(s.pauseDuration) })),
        });
    }).observe({ type: 'long-animation-frame', buffered: true });
  });
  const login = await context.newPage();
  await login.goto(`${BASE}/login`);
  await login.locator('input[name=identifier]').fill(admin.username);
  await login.locator('input[name=password]').fill(admin.password);
  await login.locator('button[type=submit]').click();
  await login.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await login.waitForLoadState('networkidle');
  await login.goto(`${BASE}${PATH_}`);
  await login.waitForLoadState('networkidle');
  await login.close();
  const page = await context.newPage();
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForFunction(() => (document.querySelector('main')?.querySelectorAll('*').length ?? 0) >= 100, undefined, { timeout: 30000 });
  await page.waitForTimeout(500);
  const frames = await page.evaluate(() => window.__loaf);
  for (const f of frames) {
    console.log(`${String(f.start).padStart(5)} +${String(f.dur).padStart(4)} ms (blocking ${f.block})`);
    for (const s of f.scripts) console.log(`          ${String(s.dur).padStart(4)} ms ${s.type} ${s.invoker} in ${s.src}${s.forced ? ` (forced layout ${s.forced})` : ''}`);
  }
} finally {
  await browser.close();
}
