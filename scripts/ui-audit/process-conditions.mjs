// Pictures of the condition editor in "Thêm trường hợp" (docs/design/lam-lai-5-module.md, "Điều kiện"), one width at a time.
// Nothing is saved: the drawer is only filled in. Usage: node scripts/ui-audit/process-conditions.mjs <outDir> <width>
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
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/process-cond-${name}-${width}.png` });
};
await page.goto(`${BASE}/settings/process/definitions/${TYPE}/cases/new`, {
  waitUntil: 'networkidle',
});
await page.waitForTimeout(1800);
await shot('1-empty');
await page.getByRole('button', { name: /50 triệu/ }).click();
await shot('2-suggestion');
const box = page.getByPlaceholder(/500tr/).first();
await box.fill('');
await box.pressSequentially('200tr');
await shot('3-shorthand');
await page.getByText('và điều kiện khác').click();
await page.waitForTimeout(500);
await shot('3b-added');
// second row: a catalog field with "là một trong".
await page.getByLabel('Trường', { exact: true }).last().click();
await page.keyboard.type('Nhà cung cấp');
await page
  .getByRole('option', { name: /^Nhà cung cấp$/ })
  .first()
  .click();
await page.getByLabel('Phép so', { exact: true }).last().click();
await page.getByRole('option', { name: 'là một trong' }).click();
const tag = page.getByPlaceholder('Tìm và chọn').last();
await tag.click();
await page.waitForTimeout(900);
await shot('4-multi-open');
for (let i = 0; i < 2; i += 1) {
  await page.getByRole('option').nth(i).locator('button').click();
  await page.waitForTimeout(300);
}
await page.getByText('Khi', { exact: true }).first().click();
await shot('5-two-rows');
await browser.close();
