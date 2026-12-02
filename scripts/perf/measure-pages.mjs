// Đo từng trang của app trên trình duyệt thật: thời gian tới khi nội dung ổn định, số request, request trùng, JS tải về,
// khối chặn dài nhất. Đăng nhập admin bằng thông tin đọc trong tiến trình từ config.yml (không in ra).
//
//   BASE=http://127.0.0.1:13100/main CPU=1 MODE=cold|warm|spa PATHS=/a,/b node scripts/perf/measure-pages.mjs
//
// MODE=cold: mỗi trang mở bằng goto trong context mới chưa có cache (đã đăng nhập bằng storageState).
// MODE=warm: mở lần hai trong cùng context (cache ấm), đo lần hai.
// MODE=spa: vào Home rồi chuyển trang bằng cách bấm link sidebar có href khớp (không tải lại app).
// Không đặt PATHS thì lấy mọi link trong sidebar sau khi mở rộng các nhóm. Ghi kèm RAM trống và tải máy.
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const CPU = Number(process.env.CPU ?? 1);
const MODE = process.env.MODE ?? 'warm';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const base = new URL(BASE).pathname.replace(/\/$/, '');

const free = Math.round(os.freemem() / 1048576);
console.log(`# ${MODE} cpu x${CPU} width ${WIDTH} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} MemAvailable ${fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1] / 1024 | 0} MB (free ${free})`);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: 900 }, hasTouch: WIDTH < 800 });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');

  let paths = process.env.PATHS?.split(',');
  if (!paths) {
    // Mở rộng mọi nhóm của sidebar rồi lấy link.
    const hrefs = new Set();
    for (let round = 0; round < 3; round++) {
      for (const b of await page.locator('aside button[aria-expanded=false], nav button[aria-expanded=false]').all()) {
        await b.click({ timeout: 1000 }).catch(() => undefined);
      }
      await page.waitForTimeout(300);
    }
    for (const h of await page.locator('aside a[href], nav a[href]').evaluateAll((els) => els.map((e) => e.getAttribute('href')))) {
      if (h?.startsWith(`${base}/`) || h === '/') hrefs.add(h.startsWith(base) ? h.slice(base.length) : h);
    }
    paths = [...hrefs];
  }
  const state = await context.storageState();
  await page.close();

  const cdpFor = async (p) => {
    const cdp = await context.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    return cdp;
  };

  const probe = () => {
    window.__long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });
    window.__lastMutation = performance.now();
    const start = () => {
      new MutationObserver(() => { window.__lastMutation = performance.now(); }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    };
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  };

  const settle = async (p, t0) => {
    // Ổn định: DOM không đổi 400 ms và không còn request đang bay.
    for (;;) {
      const quiet = await p.evaluate(() => performance.now() - window.__lastMutation);
      if (quiet > 400) return await p.evaluate((q) => Math.round(window.__lastMutation - 0), 0).then(async (last) => last);
      await p.waitForTimeout(100);
    }
  };

  const measure = async (p, run) => {
    const reqs = [];
    let bytes = 0;
    let js = 0;
    let jsCount = 0;
    p.on('request', (r) => { if (['fetch', 'xhr'].includes(r.resourceType()) || r.url().includes('/api/')) reqs.push({ m: r.method(), u: new URL(r.url()).pathname.replace(base, '') + new URL(r.url()).search, t: Date.now() }); });
    p.on('response', async (r) => {
      const type = r.request().resourceType();
      const len = Number(r.headers()['content-length'] ?? 0);
      bytes += len;
      if (type === 'script') { js += len; jsCount += 1; }
    });
    const t0 = Date.now();
    await run();
    // Ổn định khi DOM yên 400 ms.
    let lastChange = Date.now();
    for (;;) {
      const quiet = await p.evaluate(() => performance.now() - (window.__lastMutation ?? 0)).catch(() => 0);
      if (quiet > 500) break;
      await p.waitForTimeout(100);
      if (Date.now() - t0 > 30000) break;
    }
    const settled = await p.evaluate(() => Math.round(window.__lastMutation - (window.__t0 ?? 0)));
    const nav = await p.evaluate(() => performance.timeOrigin);
    const long = await p.evaluate(() => window.__long ?? []);
    const dup = {};
    for (const r of reqs) dup[`${r.m} ${r.u}`] = (dup[`${r.m} ${r.u}`] ?? 0) + 1;
    const dups = Object.entries(dup).filter(([, n]) => n > 1).map(([k, n]) => `${n}x ${k}`);
    return { ms: settled, reqs: reqs.length, js: Math.round(js / 1024), jsCount, maxLong: Math.max(0, ...long), dups, api: reqs.map((r) => `${r.m} ${r.u}`) };
  };

  const show = (path, r) => {
    if (process.env.VERBOSE) console.log('   ' + r.api.join('\n   '));
    console.log(`${path}\t${r.ms} ms\treq ${r.reqs}\tjs ${r.js} KB/${r.jsCount}\tlong ${r.maxLong}\t${r.dups.join('; ')}`);
  };

  if (MODE === 'spa') {
    const p = await context.newPage();
    await p.addInitScript(probe);
    await cdpFor(p);
    await p.goto(`${BASE}/`);
    await p.waitForLoadState('networkidle');
    for (const path of paths) {
      const link = p.locator(`a[href="${base}${path}"]`).first();
      if (!(await link.count())) { console.log(path, 'no sidebar link'); continue; }
      await p.evaluate(() => { window.__long = []; window.__t0 = performance.now(); window.__lastMutation = window.__t0; });
      const r = await measure(p, async () => { await link.click(); });
      // Số ms tính từ bấm tới lần đổi DOM cuối.
      show(path, r);
    }
  } else {
    for (const path of paths) {
      const ctx = MODE === 'cold' ? await browser.newContext({ storageState: state, locale: 'vi-VN', viewport: { width: WIDTH, height: 900 } }) : context;
      const p = await ctx.newPage();
      await p.addInitScript(probe);
      await (async () => { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); })();
      if (MODE === 'warm') {
        await p.goto(`${BASE}${path}`);
        await p.waitForLoadState('networkidle').catch(() => undefined);
        await p.close();
        const p2 = await ctx.newPage();
        await p2.addInitScript(probe);
        const cdp = await ctx.newCDPSession(p2); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
        const r = await measure(p2, async () => { await p2.goto(`${BASE}${path}`); });
        show(path, r);
        await p2.close();
      } else {
        const r = await measure(p, async () => { await p.goto(`${BASE}${path}`); });
        show(path, r);
        await p.close();
        await ctx.close();
      }
    }
  }
  await context.close();
} finally {
  await browser.close();
}
