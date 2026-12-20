// Screens of Kiểm tra chất lượng (K57c) at each width. Data: quality-seed.mjs (ids.json in <outDir>).
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/quality-shots.mjs <outDir> [widths] [tag] [states]
// tag is put in the file names (e.g. "ktoan-tat"); with states "tat" the part is read as switched off.
/* global document */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1024,768,390').split(',').map(Number);
const tag = process.argv[4] ?? 'a';
const only = process.argv[5]?.split(',');
const ids = JSON.parse(readFileSync(`${out}/ids.json`, 'utf8'));
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };
const api = createApi(BASE);
await api.signIn();
const log = [];
const pages = {
  nhan: `/purchasing/purchase-receipts/${ids.r1}`,
  'nhan-chan': `/purchasing/purchase-receipts/${ids.r2}`,
  'nhan-canh-bao': `/purchasing/purchase-receipts/${ids.r3}`,
  'kn-nhap': `/stock/quality-inspections/${ids.i5}`,
  kn: `/stock/quality-inspections/${ids.i2}`,
  'kn-dat': `/stock/quality-inspections/${ids.i4}`,
  mau: `/stock/quality-inspection-templates/${ids.template}`,
  'chi-tieu': '/stock/quality-inspection-parameters',
  mh: `/stock/items/${ids.item}?detailTab=quality`,
  'mh-info': `/stock/items/${ids.item}`,
  bc: '/stock/quality-report',
  'bc-rong': `/stock/quality-report?from=2020-01-01&to=2020-01-31`,
  tat: '/stock/quality-report',
};
const browser = await chromium.launch();
for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
    hasTouch: width < 1000,
    isMobile: width < 500,
  });
  await ctx.addCookies(
    api.cookies().map(({ name, value }) => ({ name, value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true })),
  );
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && log.push(`CONSOLE [${width}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`HTTP ${r.status()} [${width}] ${r.url().slice(0, 120)}`));
  for (const [name, path] of Object.entries(pages)) {
    if (only && !only.includes(name)) continue;
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
    await page
      .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page
      .waitForFunction(() => !document.querySelector('[data-slot="splash"]') && document.body.innerText.length > 400, undefined, { timeout: 30_000 })
      .catch(() => log.push(`STILL SPLASH [${width}] ${name}`));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${name}-${tag}-${width}.png` });
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (scrollX > 1) log.push(`PAGE SCROLLS SIDEWAYS [${width}] ${name} by ${scrollX}px`);
  }
  await ctx.close();
}
await browser.close();
console.log(log.join('\n') || 'no problems logged');
