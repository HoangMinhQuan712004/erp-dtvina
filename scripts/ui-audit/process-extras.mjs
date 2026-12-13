// Real save-and-read-back of a step's rare options (drawer "Bước duyệt") and the "Sửa trường hợp" drawer.
// Writes the first step of the default flow of PROCESS_TYPE, then puts it back. Usage: node process-extras.mjs <outDir> <width>
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const width = Number(process.argv[3] ?? 1440);
const TYPE = process.env.PROCESS_TYPE ?? 'purchaseInvoice';
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width, height: width === 390 ? 844 : 900 },
  hasTouch: width < 1000,
  isMobile: width < 500,
});
await ctx.addCookies(
  api
    .cookies()
    .map(({ name, value }) => ({
      name,
      value,
      domain: new URL(BASE).hostname,
      path: '/',
      secure: true,
      httpOnly: true,
    })),
);
const page = await ctx.newPage();
page.on(
  'console',
  (m) => m.type() === 'error' && console.log('CONSOLE ERROR', m.text()),
);
page.on(
  'response',
  (r) => r.status() >= 400 && console.log('HTTP', r.status(), r.url()),
);
const url = `${BASE}/settings/process/definitions/${TYPE}`;
const shot = async (name) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/process-extras-${name}-${width}.png` });
};
const openFirstStep = async () => {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.locator('ol[aria-label] button[title]').first().click();
  await page.getByRole('menuitem', { name: 'Sửa', exact: true }).click();
  await page.waitForTimeout(1500);
};
const save = async () => {
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.waitForTimeout(1500);
};
// 1. turn two options on and save
await openFirstStep();
await page.getByRole('button', { name: /Nhắc nhở/ }).click();
await page.getByRole('button', { name: /Hạn duyệt/ }).click();
await shot('1-two-on');
await save();
// 2. reopen: both are open, with their values
await openFirstStep();
const remind = await page.getByText('Nhắc sau').count();
const due = await page.getByText('Hạn duyệt sau').count();
console.log('after save: remind line', remind, 'due line', due);
await shot('2-reopened');
// 3. remove both, save, reopen: gone
await page.getByRole('button', { name: 'Bỏ tuỳ chọn' }).first().click();
await page.getByRole('button', { name: 'Bỏ tuỳ chọn' }).first().click();
await save();
await openFirstStep();
console.log(
  'after removal: remind line',
  await page.getByText('Nhắc sau').count(),
  'due line',
  await page.getByText('Hạn duyệt sau').count(),
);
await shot('3-removed');
// 4. edit case drawer of the first conditional row (or the default row)
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page
  .getByRole('button', { name: /^Thao tác với/ })
  .nth(1)
  .click();
await page.getByRole('menuitem', { name: 'Sửa trường hợp' }).click();
await page.waitForTimeout(1500);
await shot('4-case-edit');
await browser.close();
