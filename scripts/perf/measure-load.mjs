// Tải từng trang: cache trống (context mới, vừa đăng nhập) rồi cache ấm (tải lần hai cùng context). Mỗi lần ghi thời gian tới
// khi mạng yên 500 ms, LCP, số request API, số script, request API trùng, khối chặn dài nhất. Dùng được cho cả dev (Vite) lẫn bản build.
//   BASE=http://127.0.0.1:13200/main CPU=1 PATHS=/,/inbox node scripts/perf/measure-load.mjs
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13200/main';
const CPU = Number(process.env.CPU ?? 1);
const WIDTH = Number(process.env.WIDTH ?? 1440);
const paths = (process.env.PATHS ?? '/').split(',');
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const avail = Number(fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1]) / 1024;
console.log(`# load cpu x${CPU} width ${WIDTH} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} MemAvailable ${avail | 0} MB`);
console.log('page\tmode\tidle ms\tLCP ms\tapi\tscripts\tlong\tdev modules (deps/src asked, of them 304)\tduplicates');

const probe = () => {
  window.__long = [];
  window.__lcp = 0;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__lcp = e.startTime; })).observe({ type: 'largest-contentful-paint', buffered: true });
};

const browser = await chromium.launch();
try {
  for (const path of paths) {
    const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: 900 } });
    await context.addInitScript(probe);
    const page = await context.newPage();
    await page.goto(`${BASE}/login`);
    await page.locator('input[name=identifier]').fill(admin.username);
    await page.locator('input[name=password]').fill(admin.password);
    await page.locator('button[type=submit]').click();
    await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
    await page.waitForLoadState('networkidle');
    await page.close();
    // "Cache trống" cho trang này: xoá cache của trình duyệt bằng CDP trước lần tải đầu.
    for (const mode of ['cold', 'warm']) {
      const p = await context.newPage();
      const cdp = await context.newCDPSession(p);
      if (mode === 'cold') await cdp.send('Network.clearBrowserCache').catch(() => undefined);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
      const api = [];
      let scripts = 0;
      const mod = { deps: 0, deps304: 0, src: 0, src304: 0 };
      p.on('response', (r) => {
        if (r.request().resourceType() !== 'script') return;
        const kind = r.url().includes('/.vite/deps/') ? 'deps' : r.url().includes('/assets/') ? null : 'src';
        if (!kind) return;
        mod[kind] += 1;
        if (r.status() === 304) mod[`${kind}304`] += 1;
      });
      p.on('request', (r) => {
        if (r.url().includes('/api/')) api.push(`${r.method()} ${new URL(r.url()).pathname.replace(/^\/main/u, '')}${new URL(r.url()).search}`);
        if (r.resourceType() === 'script') scripts += 1;
      });
      const t0 = Date.now();
      await p.goto(`${BASE}${path}`);
      await p.waitForLoadState('networkidle');
      const idle = Date.now() - t0 - 500;
      const { lcp, long } = await p.evaluate(() => ({ lcp: Math.round(window.__lcp), long: Math.round(Math.max(0, ...window.__long)) }));
      const count = {};
      for (const r of api) count[r] = (count[r] ?? 0) + 1;
      const dups = Object.entries(count).filter(([, n]) => n > 1).map(([k, n]) => `${n}x ${k}`).join('; ');
      console.log(`${path}\t${mode}\t${idle}\t${lcp}\t${api.length}\t${scripts}\t${long}\t${mod.deps}/${mod.deps304} ${mod.src}/${mod.src304}\t${dups}`);
      await p.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
