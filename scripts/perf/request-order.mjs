// The /api requests of one page load, in the order they were sent and answered
// (method, status, ms from the start). Shows which request follows which
// (the two `PUT i18n/locale`, a read that follows a sign-in).
//   BASE=http://127.0.0.1:13200/main PATH_=/ node scripts/perf/request-order.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13200/main';
const PATH_ = process.env.PATH_ ?? '/';
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  const rows = [];
  let start = 0;
  page.on('request', (r) => {
    if (r.url().includes('/api/'))
      rows.push({ req: r, at: Math.round(performance.now() - start), method: r.method(), path: new URL(r.url()).pathname.replace(/^.*\/api\//, '') });
  });
  page.on('response', (r) => {
    const row = rows.find((x) => x.req === r.request());
    if (row) {
      row.status = r.status();
      row.done = Math.round(performance.now() - start);
    }
  });
  start = performance.now();
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  for (const r of rows)
    console.log(`${String(r.at).padStart(5)} -> ${String(r.done ?? '').padStart(5)}  ${r.method.padEnd(4)} ${r.status ?? '-'}  ${r.path.slice(0, 90)}`);
} finally {
  await browser.close();
}
