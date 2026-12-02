/// <reference lib="dom" />
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';

// "In theo mẫu" against the running application. Marked data: the template is named "[e2e] ..." and deleted at the end;
// the shipped default is set back.
//   1  A receipt's "⋯" menu has "In"; the screen opens with the default template and the PDF's pages drawn on canvases.
//   2  "Tải Word" downloads a .docx with the receipt number inside.
//   3  Settings > Mẫu in: upload a revised receipt template, make it the default.
//   4  The receipt's print screen now preselects it (the PDF carries the "[E2E]" mark in its title).
//   5  The shipped template is the default again and the e2e template is deleted.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/print-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(!applicationUrl || !username || !password, 'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.');
test.setTimeout(480_000);

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: origin() },
  });
  expect(response.status()).toBe(200);
}
/** Opens a template from the list, which pages by ten: the shipped one is not always on the first page (other runs leave templates behind). */
async function openTemplate(page: Page, name: string) {
  await page.goto(`${applicationUrl}/settings/print/templates`);
  const row = page.getByText(name).first();
  await page.getByRole('row').nth(1).waitFor();
  for (let turn = 0; turn < 10 && !(await row.isVisible()); turn += 1) {
    await page.getByRole('button', { name: 'Tới trang sau' }).first().click();
    await page.waitForTimeout(400);
  }
  await row.click();
}

async function shot(page: Page, name: string) {
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  }
}

test.use({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });

test('upload a revised receipt template, make it default, print a receipt on it, put the shipped one back', async ({ page }) => {
  await signIn(page);
  const list = await page.request.get(
    `${applicationUrl}/api/documents/paymentEntry/records?limit=10&sort=-createdAt`,
  );
  const items = ((await list.json()) as { data: { items: { id: string; number: string; paymentType: string }[] } }).data.items;
  const receipt = items.find((item) => item.paymentType === 'receive');
  expect(receipt, 'a receipt on dev').toBeTruthy();

  // 1
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receipt!.id}`);
  await page.getByRole('button', { name: 'Thao tác khác' }).first().click();
  await page.getByRole('menuitem', { name: 'In', exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: receipt!.number });
  // The preview is pdf.js canvases (a headless browser has no PDF viewer): the first page is drawn, not blank.
  const firstPage = dialog.locator('[data-slot="print-pdf-page"][data-drawn="true"]').first();
  await expect(firstPage).toBeVisible({ timeout: 90_000 });
  const inked = await firstPage.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 128) return true;
    return false;
  });
  expect(inked, 'the page has dark ink on it').toBe(true);
  await expect(dialog.getByRole('button', { name: 'Tải PDF' })).toBeEnabled({ timeout: 90_000 });
  await shot(page, 'print-dialog-1440-light');

  // 2
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Tải Word' }).click();
  const word = await download;
  expect(word.suggestedFilename()).toMatch(/\.docx$/u);
  const wordPath = await word.path();
  const xml = await (await JSZip.loadAsync(await readFile(wordPath))).file('word/document.xml')!.async('string');
  expect(xml).toContain(receipt!.number);
  await page.keyboard.press('Escape');

  // 3
  const shippedBytes = await readFile(path.join(import.meta.dirname, '../../server/print/templates/phieu-thu-01-tt.docx'));
  const zip = await JSZip.loadAsync(shippedBytes);
  const docXml = await zip.file('word/document.xml')!.async('string');
  zip.file('word/document.xml', docXml.replace('PHIẾU THU', 'PHIẾU THU [E2E]'));
  const file = path.join(process.env.TMPDIR ?? '/tmp', 'e2e-phieu-thu.docx');
  writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));

  await page.goto(`${applicationUrl}/settings/print/templates`);
  await page.getByRole('button', { name: 'Tải mẫu mới' }).first().click();
  const upload = page.getByRole('dialog');
  await upload.getByRole('combobox', { name: /In cho/u }).click();
  await page.getByRole('option', { name: 'Chứng từ thanh toán', exact: true }).first().click();
  await upload.getByLabel('Tên mẫu').fill('[e2e] Phiếu thu có dấu');
  await upload.getByRole('combobox', { name: /Dùng khi/u }).click();
  await page.getByRole('option', { name: /Thu tiền/u }).first().click();
  await upload.locator('input[type=file]').setInputFiles(file);
  await shot(page, 'print-upload-1440-light');
  await upload.getByRole('button', { name: 'Tải lên' }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '[e2e] Phiếu thu có dấu' });
  await expect(drawer).toBeVisible({ timeout: 60_000 });
  await drawer.getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await expect(drawer.getByRole('button', { name: 'Đặt làm mặc định' })).toBeDisabled();
  await shot(page, 'print-template-drawer-1440-light');

  // 4  The server's own choice (no template named) is the e2e one: the Word file carries the mark.
  const native = await page.request.post(`${applicationUrl}/api/print/documents/paymentEntry`, {
    data: { ids: [receipt!.id], labels: { $type: { title: 'Chứng từ thanh toán' } }, output: 'native', letterhead: true },
    headers: { origin: origin(), 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
  });
  expect(native.status()).toBe(200);
  const nativeXml = await (await JSZip.loadAsync(await native.body())).file('word/document.xml')!.async('string');
  expect(nativeXml).toContain('[E2E]');
  // ...and the print screen lists it among the templates.
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receipt!.id}`);
  await page.getByRole('button', { name: 'Thao tác khác' }).first().click();
  await page.getByRole('menuitem', { name: 'In', exact: true }).click();
  const second = page.getByRole('dialog').filter({ hasText: receipt!.number });
  await second.getByRole('combobox', { name: 'Mẫu in' }).click();
  await expect(page.getByRole('option', { name: '[e2e] Phiếu thu có dấu' })).toBeVisible();
  await page.getByRole('option', { name: '[e2e] Phiếu thu có dấu' }).click();
  await expect(second.getByRole('button', { name: 'Tải PDF' })).toBeEnabled({ timeout: 90_000 });
  await shot(page, 'print-dialog-custom-1440-light');
  await page.keyboard.press('Escape');

  // 5
  await page.goto(`${applicationUrl}/settings/print/templates`);
  await openTemplate(page, 'Phiếu thu (Mẫu số 01 - TT)');
  const shipped = page.getByRole('dialog').filter({ hasText: 'Phiếu thu (Mẫu số 01 - TT)' });
  await shipped.getByRole('button', { name: 'Đặt làm mặc định' }).click();
  await expect(shipped.getByRole('button', { name: 'Đặt làm mặc định' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await openTemplate(page, '[e2e] Phiếu thu có dấu');
  const mine = page.getByRole('dialog').filter({ hasText: '[e2e] Phiếu thu có dấu' });
  await mine.getByRole('button', { name: 'Xoá mẫu' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Xoá mẫu' }).click();
  await expect(page.getByText('[e2e] Phiếu thu có dấu')).toHaveCount(0, { timeout: 30_000 });
});
