// Pictures of the shared sentence condition editor in the numbering series drawer and of the three "In ấn" catalog tabs
// under the common tab strip. Nothing is saved. Usage: node scripts/ui-audit/shared-conditions-shots.mjs <outDir> <width> [numbering|catalogs]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const width = Number(process.argv[3] ?? 1440);
const part = process.argv[4] ?? 'all';
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width, height: width === 390 ? 844 : width === 768 ? 1024 : 900 },
  hasTouch: width < 1000,
  isMobile: width < 500,
});
await ctx.addCookies(
  api.cookies().map(({ name, value }) => ({
    name,
    value,
    domain: new URL(BASE).hostname,
    path: '/',
    secure: true,
    httpOnly: true,
  })),
);
const page = await ctx.newPage();
const shot = async (name) => {
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}-${width}.png` });
};
if (part === 'all' || part === 'catalogs') {
  for (const [name, path] of [
    ['letter-heads', 'accounting/letter-heads'],
    ['terms', 'accounting/terms-and-conditions'],
    ['headings', 'accounting/print-headings'],
  ]) {
    await page.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(4500);
    await shot(`catalog-${name}`);
  }
}
if (part === 'all' || part === 'numbering') {
  await page.goto(`${BASE}/settings/numbering`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await shot('numbering-0-list');
  await page.getByText('Hoá đơn mua', { exact: true }).first().click();
  await page.waitForTimeout(1500);
  await shot('numbering-1-type');
  await page
    .getByRole('button', { name: /Thêm mẫu/ })
    .first()
    .click();
  await page.waitForTimeout(2500);
  await shot('numbering-2-new');
  // The first row: pick a field, then a value, then a second row.
  const first = page.getByLabel('Trường', { exact: true }).first();
  await first.click();
  await page.waitForTimeout(500);
  await shot('numbering-3-fields');
  await page.keyboard.press('Escape');
  await page
    .getByRole('option')
    .first()
    .click()
    .catch(() => undefined);
  await shot('numbering-4-picked');
  await page.getByText('và điều kiện khác').click();
  await shot('numbering-5-two');
}
await browser.close();
