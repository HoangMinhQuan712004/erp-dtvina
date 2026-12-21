// Screens of the Bán hàng round 6 catalogs (tax industry groups, business locations) next to the Kho catalog they follow (units).
// Test data on the dev database only.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot6-shots.mjs <outDir> [widths] [bat|tat]
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1165,1140,1024,768,390').split(',').map(Number);
const tag = process.argv[4] ?? 'bat';
mkdirSync(out, { recursive: true });
const heights = { 1440: 900, 1165: 900, 1140: 900, 1024: 768, 768: 1024, 390: 844 };
const api = createApi(BASE);
await api.signIn();
const first = async (type, filter) => {
  const reply = await api.json(`/documents/${type}/records?limit=50`);
  const rows = reply.data?.items ?? [];
  return rows.find(filter ?? (() => true))?.id;
};
const group = await first('taxIndustryGroup', (row) => row.code === 'G3');
const place = await first('businessLocation', (row) => row.isHead);
const uom = await first('uom');
const pages = {
  'nhom-nganh-ds': '/sales/tax-industry-groups',
  ...(group ? { 'nhom-nganh-ban-ghi': `/sales/tax-industry-groups/${group}` } : {}),
  'dia-diem-ds': '/sales/business-locations',
  ...(place ? { 'dia-diem-ban-ghi': `/sales/business-locations/${place}` } : {}),
  'kho-dvt-ds': '/stock/uoms',
  ...(uom ? { 'kho-dvt-ban-ghi': `/stock/uoms/${uom}` } : {}),
};
const log = [];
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
  if (tag === 'tat')
    await ctx.route('**/api/features', async (route) => {
      const reply = await route.fetch().catch(() => null);
      if (!reply) return route.abort();
      const body = await reply.json();
      const data = body.data ?? body;
      data.disabled = [...new Set([...(data.disabled ?? []), 'accounting'])];
      await route.fulfill({ response: reply, json: body.data ? { ...body, data } : data });
    });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && log.push(`CONSOLE [${width}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`HTTP ${r.status()} [${width}] ${r.url().slice(0, 120)}`));
  for (const [name, path] of Object.entries(pages)) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page.waitForTimeout(name.includes('ban-ghi') ? 8000 : 3000);
    await page.screenshot({ path: `${out}/${name}-${tag}-${width}.png` });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) log.push(`H-SCROLL [${width}] ${name}: ${overflow}px`);
  }
  await ctx.close();
}
await browser.close();
console.log(log.length ? log.join('\n') : 'no console errors, no failed requests, no horizontal scroll');
