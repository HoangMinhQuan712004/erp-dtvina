// A printed sales invoice carries the company's address, phone and email from the company record.
// set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node storage/ui-workflow/thiet-lap-cong-ty/print.mjs
import { chromium } from '@playwright/test';

import { BASE, OUT, errors, open } from './shots.mjs';

const browser = await chromium.launch();
const { page } = await open(browser, 1440, 900, '/settings/accounting/company');
const headers = () => ({ origin: new URL(BASE).origin, 'Idempotency-Key': crypto.randomUUID() });
const put = async (data) => {
  const reply = await page.request.put(`${BASE}/api/accounting/company`, { data, headers: headers() });
  console.log('PUT company', reply.status());
};
const before = (await (await page.request.get(`${BASE}/api/accounting/company`)).json()).data;
await put({
  address: '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  phoneNo: '028 3822 1234',
  email: 'ketoan@minhan.example',
});
try {
  await page.goto(`${BASE}/`, { timeout: 180000 });
  await page.getByRole('link', { name: /Hoá đơn bán quá hạn thu/u }).click();
  const first = page.locator('tbody tr').first();
  await first.waitFor({ timeout: 120000 });
  await page.waitForTimeout(1500);
  await first.locator('td').nth(2).click();
  await page.getByRole('dialog').locator('button[aria-haspopup="menu"]').last().click();
  const print = page.getByRole('menuitem', { name: /^In( |$)/u }).first();
  await print.waitFor({ timeout: 60000 });
  await print.click();
  await page.locator('[data-slot="print-pdf-page"][data-drawn="true"]').first().waitFor({ timeout: 150000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}1440-10-ban-in.png` });
  await page.locator('[data-slot="print-pdf-page"]').first().screenshot({ path: `${OUT}1440-11-trang-in.png` });
  console.log('printed', new URL(page.url()).pathname);
} catch (error) {
  await page.screenshot({ path: `${OUT}1440-10-ban-in.png` });
  console.log(error.message.slice(0, 600));
} finally {
  await put({ address: before.address, phoneNo: before.phoneNo, email: before.email });
  await browser.close();
  console.log('console errors:', errors.length);
  for (const line of errors.slice(0, 10)) console.log(line.slice(0, 300));
}
