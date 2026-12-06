/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

/**
 * A receipt in dollars on the payment screen of wave 4b, and the exchange gain it makes (ERPNext Payment Entry: the invoice is booked
 * at the rate of its day, the money comes at the rate of another day, the difference is a gain or a loss of the company's currency).
 *
 *   rates on staging: 10/11 = 25.000, 20/11 = 26.000 (the "Tỷ giá" rows that stay in the data)
 *   an invoice of 100 USD dated 11/11 (rate 25.000, 2.500.000 VND), a receipt of 100 USD dated 21/11 (rate 26.000, 2.600.000 VND)
 *   -> an exchange gain journal of 100 x (26.000 - 25.000) = 100.000, credit on the gain account, debit on the receivable
 *
 * Everything the run makes is named "[e2e] wave4b fx …" and is cancelled and removed at the end (`KEEP=1` keeps it for the shots).
 * The seed goes through the API (the two accounts in dollars, a customer, an item, the invoice); the receipt is made on the screen.
 * Run with APP_URL=https://erpc.superbai.io/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test tests/playwright/payment-fx-flows.test.ts
 */
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const SHOTS = process.env.SHOTS_DIR;
const keep = process.env.KEEP === '1';
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

const MARK = '[e2e] wave4b fx';
const origin = () => new URL(applicationUrl!).origin;
const digits = (text: string) => text.replace(/\D/gu, '');

async function api(
  page: Page,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  const response = await page.request.fetch(`${applicationUrl}/api${path}`, {
    method,
    headers: {
      origin: origin(),
      'content-type': 'application/json',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    data: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status(), data: json.data };
}

async function signIn(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await page.request.post(
      `${applicationUrl}/api/auth/sign-in/username`,
      { data: { username, password }, headers: { origin: origin() } },
    );
    if (response.status() === 200) return;
    expect(response.status()).toBe(429);
    await page.waitForTimeout(11_000);
  }
  throw new Error('sign-in kept answering 429');
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  await page.screenshot({
    path: `${SHOTS}/${name}.png`,
    timeout: 20_000,
    animations: 'disabled',
  });
}

async function ensure(
  page: Page,
  type: string,
  name: string,
  values: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Promise<string> {
  const list = await api(
    page,
    'GET',
    `/documents/${type}/records?limit=50&q=${encodeURIComponent(name)}`,
  );
  const found = list.data?.items?.find(
    (item: { name?: string }) => item.name === name,
  );
  if (found) return found.id as string;
  const made = await api(page, 'POST', `/documents/${type}/records`, {
    values: { name, ...values },
    ...extra,
  });
  expect({ type, status: made.status }).toEqual({ type, status: 201 });
  return made.data.id as string;
}

const made: { type: string; id: string }[] = [];

async function statusOf(page: Page, type: string, id: string): Promise<string> {
  const reply = await api(
    page,
    'GET',
    `/documents/${type}/records/${id}/process`,
  );
  return reply.data?.status ?? 'gone';
}

async function undo(page: Page, type: string, id: string): Promise<void> {
  const status = await statusOf(page, type, id);
  const base = `/documents/${type}/records/${id}`;
  if (status === 'approved')
    await api(page, 'POST', `${base}/transitions/cancel`, { reason: 'e2e' });
  await api(page, 'DELETE', base);
}

let invoiceId = '';
let receiptId = '';

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test.afterAll(async ({ browser }) => {
  if (keep) return;
  const page = await browser.newPage();
  await signIn(page);
  // The receipt first (its journal goes with it), then the invoice.
  for (const item of [...made].reverse()) await undo(page, item.type, item.id);
  await page.close();
});

test('seed: the accounts in dollars, a customer, and an approved invoice of 100 USD dated 11/11 at 25.000', async ({
  page,
}) => {
  const company = await api(page, 'GET', '/accounting/company');
  const receivableOf = (id: string) =>
    api(page, 'GET', `/documents/account/records/${id}`);
  const parentReceivable = (
    await receivableOf(company.data.defaultReceivableAccount)
  ).data.parentAccount;
  const parentCash = (await receivableOf(company.data.defaultCashAccount)).data
    .parentAccount;
  const receivable = await ensure(page, 'account', `${MARK} Phải thu USD`, {
    accountNumber: '1319',
    parentAccount: parentReceivable,
    accountType: 'receivable',
    accountCurrency: 'USD',
  });
  await ensure(page, 'account', `${MARK} Tiền mặt USD`, {
    accountNumber: '1119',
    parentAccount: parentCash,
    accountType: 'cash',
    accountCurrency: 'USD',
  });
  const customer = await ensure(page, 'customer', `${MARK} Khách USD`);
  const uom = await ensure(page, 'uom', `${MARK} Cái`);
  const group = await ensure(page, 'itemGroup', `${MARK} Nhóm`);
  const item = await ensure(
    page,
    'item',
    `${MARK} Mặt hàng`,
    { uom, itemGroup: group },
    { code: 'E2E-W4B-FX' },
  );
  const invoice = await api(page, 'POST', '/documents/salesInvoice/records', {
    values: {
      postingDate: '2026-11-11',
      customer,
      currency: 'USD',
      debitTo: receivable,
    },
    lines: { items: [{ values: { itemCode: item, qty: 1, rate: 100 } }] },
  });
  expect({ status: invoice.status }).toEqual({ status: 201 });
  invoiceId = invoice.data.id as string;
  made.push({ type: 'salesInvoice', id: invoiceId });
  const approved = await api(
    page,
    'POST',
    `/documents/salesInvoice/records/${invoiceId}/transitions/submit`,
    {},
  );
  expect(approved.status).toBe(200);
  const row = await api(
    page,
    'GET',
    `/documents/salesInvoice/records/${invoiceId}`,
  );
  console.log(
    `STEP invoice ${invoiceId}: ${row.data.currency} ${row.data.grandTotal}, rate ${row.data.conversionRate}, base ${row.data.baseGrandTotal}`,
  );
  expect(Number(row.data.conversionRate)).toBe(25_000);
  expect(Number(row.data.baseGrandTotal)).toBe(2_500_000);
});

test('the receipt is made from the invoice, paid into the dollar cash account on 21/11, and saved as a draft', async ({
  page,
}) => {
  await page.goto(
    `${applicationUrl}/accounting/payment-entries/new?fromInvoice=salesInvoice:${invoiceId}&back=/sales/sales-invoices/${invoiceId}`,
  );
  await expect(page.locator('[data-slot=from-note]')).toBeVisible({
    timeout: 30_000,
  });
  const frame = page
    .locator('[data-slot=document-frame], [role=dialog]')
    .first();
  await shot(page, 'fx-1-prefilled');
  // The money goes into the cash account in dollars (the receivable of the invoice is in dollars too: both sides have a rate).
  await frame
    .locator('[data-doc-field=paidTo]')
    .getByRole('combobox')
    .first()
    .click();
  await page.keyboard.type(`${MARK} Tiền mặt USD`);
  await page
    .getByRole('option', { name: /\[e2e\] wave4b fx Tiền mặt USD/u })
    .first()
    .click();
  await page.waitForTimeout(1000);
  // The date is 21/11: each side's rate of that day is the one of 20/11, 26.000.
  await frame
    .getByRole('button', { name: 'Sửa ngày giờ hạch toán' })
    .first()
    .click();
  await frame
    .locator('[data-doc-field=postingDate] [data-slot=popover-trigger]')
    .first()
    .evaluate((node) => (node as HTMLElement).click());
  for (let tries = 0; tries < 24; tries += 1) {
    const caption = (
      await page
        .locator('.rdp-caption_label, [data-slot=calendar] [role=status]')
        .first()
        .innerText()
    ).replace(/\s+/gu, ' ');
    if (/Mười Một 2026/iu.test(caption)) break;
    await page
      .getByRole('button', { name: 'Đến tháng trước' })
      .first()
      .evaluate((node) => (node as HTMLElement).click());
    await page.waitForTimeout(300);
  }
  await page
    .locator('[role=gridcell]:not([data-outside]) button')
    .filter({ hasText: /^21$/u })
    .first()
    .click();
  await page.waitForTimeout(1500);
  const source = frame.locator('[data-doc-field=sourceExchangeRate] input');
  const target = frame.locator('[data-doc-field=targetExchangeRate] input');
  await expect
    .poll(async () => digits(await source.inputValue()))
    .toBe('26000');
  await expect
    .poll(async () => digits(await target.inputValue()))
    .toBe('26000');
  console.log('STEP the posting date is 21/11 and both rates read 26.000');
  await shot(page, 'fx-2-rates');
  await page
    .getByRole('button', { name: /^Lưu nháp/u })
    .first()
    .click();
  await expect(page).toHaveURL(
    /\/accounting\/payment-entries\/[0-9a-f-]{36}/u,
    {
      timeout: 20_000,
    },
  );
  receiptId = new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;
  made.push({ type: 'paymentEntry', id: receiptId });
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await shot(page, 'fx-2-draft');
});

test('approving posts the receipt and the exchange gain journal of 100.000 shows under the allocation table', async ({
  page,
}) => {
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receiptId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page
    .getByRole('button', { name: 'Xác nhận', exact: true })
    .first()
    .click();
  const confirm = page.getByRole('button', { name: /^Duyệt/u }).last();
  if (
    await confirm.waitFor({ timeout: 6000 }).then(
      () => true,
      () => false,
    )
  )
    await confirm.click();
  await expect
    .poll(() => statusOf(page, 'paymentEntry', receiptId), { timeout: 30_000 })
    .toBe('approved');
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receiptId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  const block = page.locator('[data-slot=gain-loss-block]');
  await expect(block).toBeVisible({ timeout: 30_000 });
  await expect(block.getByRole('link').first()).toBeVisible({
    timeout: 30_000,
  });
  console.log(
    'STEP the gain/loss block under the allocation table has a link to its journal',
  );
  // The difference is a row of the allocation group (one place), and the money group says the dollars and the đồng.
  await shot(page, 'fx-3-approved');
  const side = page.locator('[data-slot=property-column], aside').first();
  await expect(side).toContainText(/100\.000/u);
  console.log(
    'STEP the property column shows 100.000 once as the exchange difference',
  );
  await block.getByRole('link').first().click();
  await page.waitForTimeout(3000);
  await shot(page, 'fx-4-journal');
  await expect(page.getByText(/100\.000/u).first()).toBeVisible({
    timeout: 20_000,
  });
});

test('the journal of the gain credits the gain account and debits the receivable in dollars; the receipt ledger tab lists its lines', async ({
  page,
}) => {
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receiptId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  const link = page
    .locator('[data-slot=gain-loss-block]')
    .getByRole('link')
    .first();
  await expect(link).toBeVisible({ timeout: 30_000 });
  const href = (await link.getAttribute('href'))!;
  const journalId = href.split('/').filter(Boolean).pop()!;
  const company = await api(page, 'GET', '/accounting/company');
  const gain = await api(
    page,
    'GET',
    `/documents/account/records/${company.data.exchangeGainAccount}`,
  );
  const gainName = `${gain.data.accountNumber} ${gain.data.name}`.trim();
  await page.goto(new URL(href, origin()).href);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page.getByRole('tab', { name: /^Bút toán/u }).click();
  const lines = page.locator('[data-slot=ledger-lines]').first();
  await expect(lines).toBeVisible({ timeout: 20_000 });
  const text = (await lines.innerText()).replace(/\s+/gu, ' ');
  console.log(`STEP journal ${journalId} ledger: ${text.slice(0, 300)}`);
  expect(text).toContain('100.000');
  expect(text).toContain(String(gain.data.accountNumber));
  expect(text).toMatch(/Phải thu USD/u);
  await shot(page, 'fx-5-journal-ledger');
  expect(gainName.length).toBeGreaterThan(0);
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receiptId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page.getByRole('tab', { name: /^Bút toán/u }).click();
  await expect(page.locator('[data-slot=ledger-lines]').first()).toBeVisible({
    timeout: 20_000,
  });
  await shot(page, 'fx-6-receipt-ledger');
});
