// Screens of Bán hàng round 6 on the two forms that got a cell: the new sales invoice ("Địa điểm bán" in the head, "Nhóm ngành tính thuế"
// in a row's panel while the company states tax plainly) and the new delivery note ("Địa điểm giao" in "Giao đến").
// Test data on the dev database only: makes a second place "Chi nhánh thử" so the invoice head asks for the place.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot6-form-shots.mjs <outDir> [widths] [bat|tat] [plain]
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1165,1140,1024,768,390').split(',').map(Number);
const tag = process.argv[4] ?? 'bat';
const plain = process.argv[5] === 'plain';
mkdirSync(out, { recursive: true });
const heights = { 1440: 900, 1165: 900, 1140: 900, 1024: 768, 768: 1024, 390: 844 };
const api = createApi(BASE);
await api.signIn();
const places = (await api.json('/documents/businessLocation/records?limit=50')).data?.items ?? [];
if (places.length < 2) {
  const made = await api.json('/documents/businessLocation/records', {
    method: 'POST',
    body: { values: { name: 'Chi nhánh thử' } },
  });
  if (made.status >= 300) console.log('could not make the second place', made.status, JSON.stringify(made.error ?? '').slice(0, 200));
}
const pages = { 'hoa-don-moi': '/sales/sales-invoices/new', 'phieu-giao-moi': '/sales/delivery-notes/new' };
const patch = (data) => {
  if (plain) {
    if (data?.company) data.company.vatMethod = 'direct';
    else if (data && 'defaultReceivableAccount' in data) data.vatMethod = 'direct';
  }
  return data;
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
  await ctx.route('**/api/features', async (route) => {
    if (tag !== 'tat') return route.continue();
    const reply = await route.fetch().catch(() => null);
    if (!reply) return route.abort();
    const body = await reply.json();
    const data = body.data ?? body;
    data.disabled = [...new Set([...(data.disabled ?? []), 'accounting'])];
    await route.fulfill({ response: reply, json: body.data ? { ...body, data } : data });
  });
  if (plain)
    for (const pattern of ['**/api/sales/formSettings', '**/api/accounting/company'])
      await ctx.route(pattern, async (route) => {
        const reply = await route.fetch().catch(() => null);
        if (!reply) return route.abort();
        const body = await reply.json();
        if (pattern.endsWith('formSettings')) body.data.company.vatMethod = 'direct';
        else body.data.vatMethod = 'direct';
        await route.fulfill({ response: reply, json: body });
      });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && log.push(`CONSOLE [${width}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`HTTP ${r.status()} [${width}] ${r.url().slice(0, 120)}`));
  for (const [name, path] of Object.entries(pages)) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => /Lưu nháp|Thêm dòng/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `${out}/${name}-${tag}${plain ? '-truc-tiep' : ''}-${width}.png` });
    // The row's panel of a plain-tax invoice: add a row and open it, where the group of the row stands.
    if (plain && name === 'hoa-don-moi') {
      await page.getByText('Thêm dòng hàng').first().click().catch(() => log.push('no add-row button'));
      await page.waitForTimeout(800);
      await page.locator('tr, [role=row]').filter({ hasText: 'Chọn mặt hàng' }).locator('button').first().click().catch(() => log.push('no row expander'));
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${out}/${name}-dong-${tag}-truc-tiep-${width}.png` });
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) log.push(`H-SCROLL [${width}] ${name}: ${overflow}px`);
  }
  await ctx.close();
}
await browser.close();
console.log(log.length ? log.join('\n') : 'no console errors, no failed requests, no horizontal scroll');
