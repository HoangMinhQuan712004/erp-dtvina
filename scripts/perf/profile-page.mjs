// CPU profile of opening one page (login, then goto PATH with the profiler on), written to /tmp/erp2-perf-client/page-<name>.cpuprofile.
// Read it with `node scripts/perf/cpu-profile-top.mjs <file>`. Dev (Vite) shows the names of the app's own functions.
//   BASE=http://127.0.0.1:13100/main PATH_=/accounting/reports/general-ledger CPU=1 node scripts/perf/profile-page.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const PATH_ = process.env.PATH_ ?? '/';
const CPU = Number(process.env.CPU ?? 1);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  const requests = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) requests.push(`${r.method()} ${new URL(r.url()).pathname}${new URL(r.url()).search}`); });
  const t0 = Date.now();
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  const { profile } = await cdp.send('Profiler.stop');
  const out = `/tmp/erp2-perf-client/page-${PATH_.replace(/\W+/g, '-')}.cpuprofile`;
  fs.writeFileSync(out, JSON.stringify(profile));
  console.log(`url ${page.url()} rows ${await page.locator('tbody tr').count()} wall ${Date.now() - t0} ms api ${requests.length}`);
  console.log(requests.join('\n'));
  console.log('profile', out);
} finally {
  await browser.close();
}
