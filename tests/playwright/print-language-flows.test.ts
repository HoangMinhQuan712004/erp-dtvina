/// <reference lib="dom" />
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';

// Printing in a language against the running application (`.agents/rules/print.md`, "Ngôn ngữ in").
// Marked data: a customer and a sales invoice named "[e2e] ...", removed at the end.
//   1  A customer whose language is English; a sales invoice made for it carries that language (read back from the API,
//      the form has no box for it: it is the party's, read-only).
//   2  "In" on the invoice: the language box is filled with English, the PDF has English labels.
//   3  The language is changed to Tiếng Việt: the PDF is drawn again with Vietnamese labels.
//   4  Each of 1440, 1024, 768 and 390 (touch), light and dark: the same screen, no sideways scroll.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/print-language-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR ?? '/tmp/erp2-ngonngu';
test.skip(!applicationUrl || !username || !password, 'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.');
test.setTimeout(240_000);
test.describe.configure({ mode: 'serial' });

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;
const mark = '[e2e]';

const profiles = [1440, 1024, 768, 390].flatMap((width) =>
  (['light', 'dark'] as const).map((scheme) => ({
    name: `${width}-${scheme}`,
    viewport: { width, height: width < 800 ? 900 : 1000 },
    touch: width < 800,
    scheme,
  })),
);

async function signIn(page: Page) {
  const response = await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: origin() },
  });
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
const send = (page: Page, method: 'post' | 'put' | 'delete', path: string, data?: unknown) =>
  page.request[method](`${applicationUrl}/api/${path}`, { data, headers: writeHeaders() });
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const press = async (target: Locator) => {
  await target.scrollIntoViewIfNeeded();
  await target.click();
};

/** The text of a PDF as `pdftotext` reads it. */
function pdfText(bytes: Buffer): string {
  const file = `${shots}/read-${Date.now()}.pdf`;
  writeFileSync(file, bytes);
  return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
}

const made: { type: string; id: string }[] = [];
let invoice: { id: string; number: string } | undefined;

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const item of [...made].reverse()) {
    if (item.type === 'salesInvoice')
      await send(page, 'post', `documents/salesInvoice/records/${item.id}/steps/cancel`, {}).catch(() => undefined);
    const gone = await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
    if (gone.status() >= 300)
      await send(page, 'put', `documents/${item.type}/records/${item.id}/active`, { active: false });
  }
  await page.close();
});

test('a customer in English: the invoice carries the language', async ({ page }) => {
  mkdirSync(shots, { recursive: true });
  await signIn(page);
  const stamp = Date.now();
  const made1 = await send(page, 'post', 'documents/customer/records', {
    values: { name: `${mark} khách EN ${stamp}`, language: 'language-en' },
  });
  expect(made1.status(), await made1.text()).toBe(201);
  const customer = ((await made1.json()) as { data: { id: string; name: string } }).data;
  made.push({ type: 'customer', id: customer.id });
  // The item is the test's own: a named item of the dev data may be gone (Laptop Dell was). Item Naming By is Item Code, so
  // the code is typed (it is beside `values`, not in it).
  const own = async (type: string, values: Row, code?: string) => {
    const response = await send(page, 'post', `documents/${type}/records`, { values, code });
    expect(response.status(), await response.text()).toBe(201);
    const row = ((await response.json()) as { data: { id: string } }).data;
    made.push({ type, id: row.id });
    return row.id;
  };
  const uom = await own('uom', { name: `${mark} đơn vị ${stamp}` });
  const itemGroup = await own('itemGroup', { name: `${mark} nhóm ${stamp}` });
  const itemName = `${mark} mặt hàng ${stamp}`;
  await own('item', { name: itemName, itemGroup, uom, itemType: 'goods' }, `${mark} ${stamp}`);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${applicationUrl}/sales/sales-invoices`);
  await press(page.getByRole('button', { name: 'Lập hoá đơn bán' }).first());
  const form = page.getByRole('dialog').last();
  await expect(form).toBeVisible();
  await form.getByText('Chọn khách hàng').first().click();
  await page.locator('input[role="combobox"]:visible').last().fill(customer.name);
  await page.getByRole('option', { name: customer.name }).first().click({ timeout: 30_000 });
  await page.waitForTimeout(1800);
  await form.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
  await form.locator('[data-doc-row]').last().getByRole('combobox').first().click();
  await page.getByRole('combobox', { name: 'Gõ mã hoặc tên' }).fill(itemName);
  await page.getByRole('option', { name: new RegExp(itemName.replace(/[[\]]/gu, '\\$&'), 'u') }).first().click();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${shots}/invoice-form-language.png` });
  await press(form.getByRole('button', { name: /Lưu hoá đơn/u }).last());
  await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}/u, { timeout: 30_000 });
  const id = /sales-invoices\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
  made.push({ type: 'salesInvoice', id });
  const saved = await get(page, `documents/salesInvoice/records/${id}`);
  expect(saved.language).toBe('language-en');
  invoice = { id, number: String(saved.number) };
});

for (const profile of profiles) {
  test(`print in English, then in Vietnamese (${profile.name})`, async ({ browser }) => {
    expect(invoice, 'the invoice of the first test').toBeTruthy();
    const context = await browser.newContext({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      colorScheme: profile.scheme,
      acceptDownloads: true,
    });
    const page = await context.newPage();
    try {
      await signIn(page);
      await page.goto(`${applicationUrl}/sales/sales-invoices/${invoice!.id}`);
      await page.getByRole('button', { name: 'Thao tác khác' }).first().click();
      await page.getByRole('menuitem', { name: 'In', exact: true }).click();
      const dialog = page.getByRole('dialog').filter({ hasText: invoice!.number });
      const language = dialog.locator('[data-slot="print-language"]');
      // The language box starts with the invoice's own language.
      await expect(language).toContainText('English', { timeout: 30_000 });
      await expect(dialog.locator('[data-slot="print-pdf-page"][data-drawn="true"]').first()).toBeVisible({ timeout: 120_000 });
      await expect(dialog.getByRole('button', { name: 'Tải PDF' })).toBeEnabled({ timeout: 90_000 });
      await page.screenshot({ path: `${shots}/print-english-${profile.name}.png` });
      expect(await noOverflow(page)).toBe(true);
      let download = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Tải PDF' }).click();
      const english = pdfText(readFileSyncPath(await (await download).path()));
      expect(english).toContain('Customer');
      expect(english).toContain('Goods or services');
      expect(english).not.toContain('Khách hàng');

      // Another language: the print is made again in it.
      await press(language);
      await page.getByRole('option', { name: 'Tiếng Việt' }).click();
      await expect(language).toContainText('Tiếng Việt');
      await expect(dialog.getByRole('button', { name: 'Tải PDF' })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: 'Tải PDF' })).toBeEnabled({ timeout: 90_000 });
      await expect(dialog.locator('[data-slot="print-pdf-page"][data-drawn="true"]').first()).toBeVisible({ timeout: 60_000 });
      await page.screenshot({ path: `${shots}/print-vietnamese-${profile.name}.png` });
      expect(await noOverflow(page)).toBe(true);
      download = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Tải PDF' }).click();
      const vietnamese = pdfText(readFileSyncPath(await (await download).path()));
      expect(vietnamese).toContain('Khách hàng');
      expect(vietnamese).toContain('Tên hàng hoá, dịch vụ');
      expect(vietnamese).not.toContain('Goods or services');
    } finally {
      await context.close();
    }
  });
}

function readFileSyncPath(path: string): Buffer {
  return execFileSync('cat', [path], { maxBuffer: 64 * 1024 * 1024 });
}
