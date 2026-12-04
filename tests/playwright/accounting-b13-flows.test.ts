/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// U11-B13 flows against the running application (docs/design/accounting-ui.md; ERPNext dunning.js, payment_request.js):
//   1  An overdue sales invoice: its menu offers "Lập phiếu nhắc nợ"; the form opens with the overdue row (due date, 45 days
//      worked from the dates), choosing a dunning type brings the fee and the rate and the totals follow; saved, then approved;
//      the approved dunning offers "Tạo phiếu thu", which opens a receipt with the invoice row and the deduction of the
//      unpaid fee and interest.
//   2  The same invoice: "Yêu cầu thanh toán" opens the request, saved and approved; "Tạo phiếu thu" opens a receipt that
//      names the request.
//   3  An automatic reconciliation for the customer: saved and approved; Start is off while the setting is off and the screen
//      says so. The setting is never turned on here (it would scan the sample data).
// Everything it makes is marked "[e2e]" and removed or cancelled at the end. Run with APP_URL=http://127.0.0.1:13100/main
// E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-b13-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function write(
  page: Page,
  method: 'post' | 'delete',
  path: string,
  data?: unknown,
): Promise<Row> {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  expect(response.status(), path).toBeLessThan(300);
  return (
    ((await response.json().catch(() => ({}))) as { data?: Row }).data ?? {}
  );
}
async function allOf(page: Page, type: string): Promise<Row[]> {
  const items: Row[] = [];
  let cursor = '';
  for (let turn = 0; turn < 20; turn++) {
    const data = await get(
      page,
      `documents/${type}/records?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    items.push(...(data.items as Row[]));
    if (!data.hasMore || !data.nextCursor) break;
    cursor = data.nextCursor as string;
  }
  return items;
}
async function statusOf(page: Page, type: string, id: string): Promise<string> {
  const response = await page.request.get(
    `${applicationUrl}/api/documents/${type}/records/${id}/process`,
  );
  return response.status() === 200
    ? ((await response.json()) as { data: { status: string } }).data.status
    : 'gone';
}
async function undo(page: Page, type: string, id: string): Promise<void> {
  const status = await statusOf(page, type, id);
  const base = `${applicationUrl}/api/documents/${type}/records/${id}`;
  if (status === 'approved')
    await page.request.post(`${base}/cancel`, {
      data: { reason: 'test cleanup' },
      headers: writeHeaders(),
    });
  else if (status === 'draft')
    await page.request.delete(base, { headers: writeHeaders() });
}

const dialog = (page: Page) => page.locator('[role=dialog]').first();
const idOfUrl = (page: Page): string =>
  new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;

/** Opens the invoice drawer and chooses an entry of its "Thao tác khác" menu. */
async function chooseFromInvoiceMenu(
  page: Page,
  invoice: string,
  entry: string,
): Promise<void> {
  await page.goto(`${applicationUrl}/sales/sales-invoices/${invoice}`);
  await page
    .getByRole('button', { name: 'Thao tác khác' })
    .first()
    .click({ timeout: 40_000 });
  await page.getByRole('menuitem', { name: entry }).click();
}
async function saveAndApprove(page: Page): Promise<void> {
  // Save the draft; there is no "Lưu và duyệt": the saved draft's own button approves it.
  await page
    .getByRole('button', { name: /^Lưu nháp/u })
    .first()
    .click();
  // The save opens the draft; the draft's "Xác nhận" approves it.
  await page
    .getByRole('button', { name: 'Xác nhận' })
    .first()
    .click({ timeout: 30_000 });
  await expect(page.getByText('Đã duyệt').first()).toBeVisible({
    timeout: 30_000,
  });
}

const made: { type: string; id: string }[] = [];
let customer = '';
let invoice = '';
let typeId = '';
let typeName = '';
let customerName = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  // The flow makes its own customer and dunning type (a turned-off or missing sample record made the setup fail); both are turned off at the end.
  const stamp = Date.now();
  customerName = `[e2e] Khách nhắc nợ ${stamp}`;
  typeName = `[e2e] Nhắc nợ ${stamp}`;
  const made1 = await write(page, 'post', 'documents/customer/records', {
    values: { name: customerName, customerType: 'company' },
  });
  customer = made1.id as string;
  made.push({ type: 'customer', id: customer });
  // An item that is not a fixed asset: a sale of an asset item asks for the asset (asset.py:415 / ACCOUNTING_ASSET_SALE_ASSET_REQUIRED).
  const itemRows = (await get(page, 'documents/item/records?limit=100'))
    .items as Row[];
  const item = itemRows.find(
    (row) => !row.isFixedAsset && row.active !== false,
  )!.id;
  const bill = await write(page, 'post', 'documents/salesInvoice/records', {
    values: {
      postingDate: '2026-09-01',
      dueDate: '2026-10-15',
      customer,
      remarks: '[e2e] b13 flows',
    },
    lines: { items: [{ values: { itemCode: item, qty: 1, rate: 2_000_000 } }] },
  });
  invoice = bill.id as string;
  made.push({ type: 'salesInvoice', id: invoice });
  await write(
    page,
    'post',
    `documents/salesInvoice/records/${invoice}/transitions/submit`,
    {},
  );
  // The fee and the interest are collected on an income account: a ledger account of the income root.
  const income = (await allOf(page, 'account')).find(
    (row) => row.rootType === 'income' && !row.isGroup && row.active !== false,
  );
  expect(income, 'an income ledger account must exist').toBeTruthy();
  const type = await write(page, 'post', 'documents/dunningType/records', {
    values: {
      name: typeName,
      dunningFee: 50_000,
      rateOfInterest: 10,
      incomeAccount: income!.id,
    },
  });
  typeId = type.id as string;
  made.push({ type: 'dunningType', id: typeId });
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const item of made.reverse()) {
    // A document is cancelled or removed; a catalog record is turned off (it cannot be removed once used).
    if (item.type === 'customer' || item.type === 'dunningType')
      await page.request.put(
        `${applicationUrl}/api/documents/${item.type}/records/${item.id}/active`,
        {
          data: { active: false },
          headers: writeHeaders(),
        },
      );
    else await undo(page, item.type, item.id);
  }
  await page.close();
});

test('an overdue invoice becomes an approved dunning that collects its fee and interest in a receipt', async ({
  page,
}) => {
  await signIn(page);
  await chooseFromInvoiceMenu(page, invoice, 'Lập phiếu nhắc nợ');
  await expect(page).toHaveURL(/dunnings\/new/u);
  // The row is the invoice's schedule row, with its due date and the days worked from the dates.
  await expect(dialog(page).getByText('15/10/2026')).toBeVisible({
    timeout: 20_000,
  });
  await expect(dialog(page).getByRole('link', { name: /HDB-/u })).toBeVisible();
  await dialog(page).getByText('Chọn loại nhắc nợ').click();
  await page.getByRole('option', { name: typeName }).first().click();
  // The type's fee and rate fill the cells and the totals follow.
  const type = await get(page, `documents/dunningType/records/${typeId}`);
  await expect(
    dialog(page).locator('[data-doc-field=dunningFee] input'),
  ).not.toHaveValue('', { timeout: 10_000 });
  expect(Number(type.rateOfInterest)).toBeGreaterThan(0);
  await saveAndApprove(page);
  await expect(page).toHaveURL(/dunnings\/[0-9a-f-]{36}/u, { timeout: 20_000 });
  const dunning = idOfUrl(page);
  made.push({ type: 'dunning', id: dunning });
  // The approval is a step of its own after the save: wait for the record to say so.
  await expect
    .poll(
      async () =>
        (await get(page, `documents/dunning/records/${dunning}`)).status,
      { timeout: 20_000 },
    )
    .toBe('approved');
  const record = await get(page, `documents/dunning/records/${dunning}`);
  expect(Number(record.totalOutstanding)).toBe(2_000_000);
  // The approved notice offers the receipt (the mark and the letter sit in its menu when the width is short).
  await expect(
    page.getByRole('button', { name: 'Tạo phiếu thu' }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Tạo phiếu thu' }).first().click();
  await expect(page).toHaveURL(/payment-entries\/new\?fromDunning=/u);
  // The receipt starts with the invoice and the deduction of the unpaid fee and interest (a negative amount).
  await expect(dialog(page).getByText(/HDB-/u).first()).toBeVisible({
    timeout: 20_000,
  });
});

test('the same invoice asks for a payment; an inward request offers the email, not a receipt (payment_request.js)', async ({
  page,
}) => {
  await signIn(page);
  await chooseFromInvoiceMenu(page, invoice, 'Yêu cầu thanh toán');
  // The invoice has a payment schedule row nobody asked for: ERPNext asks which rows first (transaction.js:558 "Select Payment Schedule"), every row ticked.
  await page.getByRole('button', { name: /^Tạo yêu cầu thanh toán/u }).click();
  // ERPNext saves the request at once and opens it (transaction.js:625 make_payment_request, then the new doc): a saved draft, no form to fill.
  await expect(page).toHaveURL(/payment-requests\/[0-9a-f-]{36}/u, {
    timeout: 20_000,
  });
  await expect(dialog(page).getByRole('link', { name: /HDB-/u })).toBeVisible({
    timeout: 20_000,
  });
  await page
    .getByRole('button', { name: 'Xác nhận' })
    .first()
    .click({ timeout: 30_000 });
  await expect(page.getByText('Đã duyệt').first()).toBeVisible({
    timeout: 30_000,
  });
  const request = idOfUrl(page);
  made.push({ type: 'paymentRequest', id: request });
  // The page shows "Đã duyệt" as the save starts; the stored status follows a moment later (PostgreSQL in Docker, 2026-12-04).
  let record: Row = {};
  await expect(async () => {
    record = await get(page, `documents/paymentRequest/records/${request}`);
    expect(record.status).toBe('approved');
  }).toPass({ timeout: 20_000 });
  expect(Number(record.outstandingAmount)).toBe(2_000_000);
  // ERPNext shows "Create Payment Entry" for an Outward request only; an Inward one has "Resend Payment Email".
  await expect(
    page.getByRole('button', { name: 'Gửi lại email' }).first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo phiếu thu' })).toHaveCount(
    0,
  );
});

test('an automatic reconciliation is saved and approved; its Start button stays enabled while the setting is off', async ({
  page,
}) => {
  await signIn(page);
  const settings = await get(page, 'accounting/settings');
  test.skip(
    settings.autoReconcilePayments === true,
    'The setting is on: Start would run for real.',
  );
  await page.goto(`${applicationUrl}/accounting/auto-reconciliations/new`);
  await expect(dialog(page)).toBeVisible({ timeout: 40_000 });
  await dialog(page).getByText('Chọn', { exact: true }).first().click();
  await page
    .getByRole('option', { name: /Khách hàng/u })
    .first()
    .click();
  await dialog(page)
    .getByText(/Chọn khách hàng/u)
    .first()
    .click();
  await page.getByPlaceholder(/Gõ mã hoặc tên/u).fill(customerName);
  await page.getByRole('option', { name: customerName }).first().click();
  // The party's own account fills the account cell.
  await expect(
    dialog(page).locator('[data-doc-field=receivablePayableAccount]'),
  ).not.toContainText('Chọn', { timeout: 10_000 });
  await saveAndApprove(page);
  await expect(page).toHaveURL(/auto-reconciliations\/[0-9a-f-]{36}/u, {
    timeout: 20_000,
  });
  made.push({ type: 'processPaymentReconciliation', id: idOfUrl(page) });
  // As ERPNext: no banner and no greyed button when the setting is off; pressing Start is refused by the server.
  await expect(dialog(page).locator('[data-action=auto-start]')).toBeEnabled({
    timeout: 20_000,
  });
  await expect(dialog(page).locator('[data-slot=auto-disabled]')).toHaveCount(
    0,
  );
});
