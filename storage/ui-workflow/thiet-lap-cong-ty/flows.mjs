// The flows of docs/design/thiet-lap-cong-ty.md, operated against `pnpm dev`; every change is undone again.
// set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node storage/ui-workflow/thiet-lap-cong-ty/flows.mjs
import { chromium } from '@playwright/test';

import { BASE, OUT, errors, go, open } from './shots.mjs';

const browser = await chromium.launch();
const width = Number(process.env.WIDTH ?? 1440);
const only = (process.env.ONLY ?? 'save,leave,413,two,search').split(',');
const { page } = await open(browser, width, width < 768 ? 844 : 900, '/settings/accounting/company');
const row = (id) => page.locator(`[data-setting-id="${id}"]`);
const shot = (name) => page.screenshot({ path: `${OUT}${width}-${name}.png` });
const wait = (ms = 900) => page.waitForTimeout(ms);
const company = async () => (await (await page.request.get(`${BASE}/api/accounting/company`)).json()).data;
const puts = [];
page.on('response', (r) => {
  if (r.request().method() === 'PUT') puts.push(`${new URL(r.url()).pathname} ${r.status()}`);
});
const save = () => page.getByRole('button', { name: /^Lưu/u }).last().click();
const toast = () => page.locator('[data-slot="toast"]').first();
const toastText = async () => (await toast().innerText()).replace(/\n+/g, ' | ');
const undo = async () => {
  await toast().getByRole('button', { name: 'Hoàn tác' }).click();
  await wait(2500);
};

if (only.includes('save')) {
  // The dev company has no address; a stopped run may have left this check's own.
  if ((await company()).address) {
    await page.request.put(`${BASE}/api/accounting/company`, {
      data: { address: null },
      headers: { origin: new URL(BASE).origin, 'Idempotency-Key': crypto.randomUUID() },
    });
    await go(page, '/settings/accounting/company');
  }
  const before = await company();
  await row('address').locator('input').fill('12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh');
  await wait();
  await shot('01-dang-sua');
  console.log('changed mark:', await row('address').locator('[data-slot="changed-chip"]').count());
  await save();
  await toast().waitFor();
  await wait(600);
  console.log('save toast:', await toastText());
  await shot('02-da-luu');
  console.log('stored:', (await company()).address);
  await undo();
  console.log('after undo:', JSON.stringify((await company()).address), 'was', JSON.stringify(before.address));
  console.log('PUT:', puts.splice(0));
}

if (only.includes('leave')) {
  await go(page, '/settings/accounting/company');
  await row('phoneNo').locator('input').fill('028 3822 1234');
  await wait();
  await page.getByRole('tab', { name: 'Tài khoản mặc định' }).click();
  await wait();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  console.log('leave question:', (await dialog.innerText()).replace(/\n+/g, ' | '));
  await shot('03-roi-trang');
  await page.keyboard.press('Escape');
  await wait();
  console.log('stayed:', page.url().endsWith('/company'), await row('phoneNo').locator('input').inputValue());
  await page.getByRole('tab', { name: 'Tài khoản mặc định' }).click();
  await wait();
  await dialog.getByRole('button', { name: /Bỏ|Rời/u }).first().click();
  await wait(2000);
  console.log('left to:', new URL(page.url()).pathname, 'phone stored:', JSON.stringify((await company()).phoneNo));
}

if (only.includes('413')) {
  await go(page, '/settings/accounting/default-accounts');
  const field = row('unrealizedExchangeGainLossAccount');
  await field.scrollIntoViewIfNeeded();
  await field.getByRole('combobox').first().click();
  await wait();
  await page.keyboard.type('413');
  await wait(1500);
  await shot('04-chon-413');
  const option = page.getByRole('option', { name: /413/u }).first();
  console.log('option:', (await option.innerText()).replace(/\n+/g, ' '));
  await option.click();
  await wait();
  await save();
  await toast().waitFor();
  await wait(600);
  console.log('413 toast:', await toastText());
  await field.scrollIntoViewIfNeeded();
  await shot('05-da-luu-413');
  await undo();
  console.log('PUT:', puts.splice(0));
}

if (only.includes('two')) {
  await go(page, '/settings/accounting/settings');
  const limit = row('creditLimit').locator('input');
  await limit.scrollIntoViewIfNeeded();
  await limit.fill('50000000');
  await limit.blur();
  await row('checkSupplierInvoiceUniqueness').getByRole('switch').click();
  await wait();
  await shot('06-hai-ban-ghi');
  await save();
  await toast().waitFor();
  await wait(1200);
  console.log('two toast:', await toastText());
  console.log('PUT:', puts.splice(0), 'limit', (await company()).creditLimit);
  await shot('07-hai-ban-ghi-da-luu');
  await undo();
  console.log('undo PUT:', puts.splice(0), 'limit', (await company()).creditLimit);
}

if (only.includes('search')) {
  for (const [word, slug] of [
    ['doanh thu', 'doanh-thu'],
    ['địa chỉ', 'dia-chi'],
    ['hạn mức', 'han-muc'],
  ]) {
    await go(page, '/settings/accounting/company');
    await page.keyboard.press('Control+k');
    await wait();
    await page.keyboard.type(word);
    await wait(1800);
    const found = await page.getByRole('option').allInnerTexts();
    console.log(`Ctrl+K "${word}":`, found.slice(0, 8).map((t) => t.replace(/\n+/g, ' / ')).join(' || '));
    await shot(`08-ctrl-k-${slug}`);
    const target = {
      'doanh thu': /Tài khoản doanh thu/u,
      'địa chỉ': /^Địa chỉ/u,
      'hạn mức': /^Hạn mức công nợ/u,
    }[word];
    await page.getByRole('option', { name: target }).first().click();
    await wait(2500);
    console.log('  opened:', new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash);
    await shot(`09-den-o-${slug}`);
  }
}

await browser.close();
console.log('console errors:', errors.length);
for (const line of errors.slice(0, 10)) console.log(line.slice(0, 300));
