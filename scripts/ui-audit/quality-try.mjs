// Tries the three controls of Kiểm tra chất lượng by hand: "Bỏ dòng" on a receipt, the inspector picker, the template parameter editor.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/quality-try.mjs <outDir>
/* global document */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const ids = JSON.parse(readFileSync(`${out}/ids.json`, 'utf8'));
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(api.cookies().map(({ name, value }) => ({ name, value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true })));
const page = await ctx.newPage();
const errors = [];
page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url().slice(0, 110)}`));
const settle = async () => {
  await page.waitForFunction(() => document.body.innerText.length > 400, undefined, { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(2500);
};
const text = () => page.evaluate(() => document.body.innerText);

if (!process.env.ONLY_TEMPLATE) {
// 1. "Bỏ dòng 1" on the receipt held by a draft check.
await page.goto(`${BASE}/purchasing/purchase-receipts/${ids.r2}`);
await settle();
console.log('before drop: rows with item =', (await text()).includes('Cacao nhân'));
await page.getByRole('button', { name: /Bỏ dòng 1/u }).click();
await page.waitForTimeout(1500);
const after = await text();
console.log('after drop: box gone =', !after.includes('chưa qua kiểm chất lượng'), '| table shows item =', /Cacao nhân[^\n]*\n[^\n]*KN-/u.test(after));
await page.screenshot({ path: `${out}/thu-bo-dong-1440.png` });

// 2. The inspector picker on the fresh check.
await page.goto(`${BASE}/stock/quality-inspections/${ids.i5}`);
await settle();
await page.getByRole('combobox', { name: /Người kiểm/u }).click().catch(async () => {
  await page.locator('[data-slot="combobox-trigger"]').first().click();
});
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/thu-nguoi-kiem-1440.png` });
const options = await page.getByRole('option').allInnerTexts();
console.log('picker options:', options.length, options.slice(0, 3).map((one) => one.split('\n')[0]).join(' | '));
if (options.length) {
  await page.getByRole('option').first().click();
  await page.waitForTimeout(800);
  console.log('picked ->', (await text()).includes(options[0].split('\n')[0]));
}

}
// 3. The template parameter editor: open the template, open a parameter row.
await page.goto(`${BASE}/stock/quality-inspection-templates/${ids.template}`);
await settle();
await page.screenshot({ path: `${out}/thu-mau-1440.png` });
await page.getByRole('button', { name: /^Sửa/u }).first().click();
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/thu-mau-sua-1440.png` });
const add = page.getByRole('button', { name: /Thêm chỉ tiêu|Thêm dòng/u }).first();
console.log('add button visible:', await add.isVisible().catch(() => false));
await add.click().catch(() => console.log('cannot click add'));
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/thu-mau-them-1440.png` });
console.log('rows after add (inputs):', await page.locator('input').count());
console.log(errors.join('\n') || 'no http errors');
await browser.close();
