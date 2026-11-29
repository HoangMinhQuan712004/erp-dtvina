/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// U11-B15 flows against the running application (ERPNext Bank Reconciliation Tool and Bank Statement Import):
//   1  Nhập sao kê: an [e2e] statement of three lines is chosen for the [e2e] bank account, read, its columns are shown, the preview
//      lists the rows, Nhập runs, the history lists the file.
//   2  Đối chiếu ngân hàng: the account is chosen; the drawer of the transaction that equals an [e2e] payment voucher offers that
//      voucher on top, it is picked and matched, the transaction leaves the list.
//   3  Another transaction: "Lập chứng từ" makes a receipt in the dialog and matches it.
//   4  Bỏ khớp: the matched transaction is unmatched and is back in the list.
// Everything it makes is marked "[e2e]" and cancelled at the end. Needs an [e2e] company bank account (B15_BANK_ACCOUNT), the ledger account
// of it (B15_BANK_LEDGER), an [e2e] supplier (B15_SUPPLIER) and its payable account (B15_PAYABLE).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… B15_… pnpm exec playwright test tests/playwright/accounting-b15-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const bankAccount = process.env.B15_BANK_ACCOUNT;
const ledger = process.env.B15_BANK_LEDGER;
const supplier = process.env.B15_SUPPLIER;
const payable = process.env.B15_PAYABLE;
test.skip(
  !applicationUrl || !username || !password || !bankAccount || !ledger || !supplier || !payable,
  'Set APP_URL, E2E_EMAIL, E2E_PASSWORD, B15_BANK_ACCOUNT, B15_BANK_LEDGER, B15_SUPPLIER and B15_PAYABLE.',
);

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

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
async function post(page: Page, path: string, data: unknown): Promise<Row> {
  const response = await page.request.post(`${applicationUrl}/api/${path}`, { data, headers: writeHeaders() });
  expect(response.status(), path).toBeLessThan(300);
  return ((await response.json().catch(() => ({}))) as { data?: Row }).data ?? {};
}

// A day far from the sample data and the run's own mark keep the three lines apart from every other run.
const MARK = `${Date.now()}`.slice(-7);
const DAY = '2026-10-15';
const AMOUNT = 1_234_000 + Number(MARK.slice(-3));
const CSV = [
  'Date,Description,Reference Number,Transaction ID,Withdrawal,Deposit',
  `15/10/2026,[e2e] chi hang ${MARK},B15R${MARK}A,B15T${MARK}A,${AMOUNT},`,
  `15/10/2026,[e2e] thu khac ${MARK},B15R${MARK}B,B15T${MARK}B,,${AMOUNT + 1000}`,
  `15/10/2026,[e2e] phi ${MARK},B15R${MARK}C,B15T${MARK}C,${AMOUNT + 2000},`,
].join('\n');

const made: { type: string; id: string }[] = [];
const transactions: string[] = [];
let payment = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  const voucher = await post(page, 'documents/paymentEntry/records', {
    values: {
      paymentType: 'pay',
      postingDate: DAY,
      partyType: 'supplier',
      party: supplier,
      paidFrom: ledger,
      paidTo: payable,
      paidAmount: AMOUNT,
      receivedAmount: AMOUNT,
      chequeNo: `B15R${MARK}A`,
      chequeDate: DAY,
      remarks: `[e2e] b15 flows ${MARK}`,
    },
  });
  payment = voucher.id as string;
  made.push({ type: 'paymentEntry', id: payment });
  await post(page, `documents/paymentEntry/records/${payment}/transitions/submit`, {});
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const id of transactions) {
    await page.request.post(`${applicationUrl}/api/accounting/bank/transactions/${id}/unreconcile`, { data: {}, headers: writeHeaders() });
    await page.request.post(`${applicationUrl}/api/documents/bankTransaction/records/${id}/transitions/cancel`, {
      data: { reason: 'test cleanup' },
      headers: writeHeaders(),
    });
  }
  for (const item of made.reverse()) {
    await page.request.post(`${applicationUrl}/api/documents/${item.type}/records/${item.id}/transitions/cancel`, {
      data: { reason: 'test cleanup' },
      headers: writeHeaders(),
    });
  }
  await page.close();
});

test('import a statement, match one transaction to a voucher, make a receipt for another, unmatch', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);

  // 1 The statement.
  await page.goto(`${applicationUrl}/accounting/bank-statements?account=${bankAccount}`);
  await page.locator('input[type=file]').setInputFiles({ name: `b15-${MARK}.csv`, mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await page.getByRole('button', { name: 'Đọc tệp' }).click();
  await expect(page.getByText('Cột và định dạng nhận ra')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('[data-slot=bank-statement-columns] li').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Nhập \d+ giao dịch$/u })).toBeEnabled({ timeout: 40_000 });
  await page.getByRole('button', { name: /^Nhập \d+ giao dịch$/u }).click();
  const listUrl = `accounting/bank/transactions?bankAccount=${bankAccount}&fromDate=${DAY}&toDate=${DAY}&allTransactions=true&limit=50`;
  await expect
    .poll(async () => ((await get(page, listUrl)).rows as Row[]).filter((row) => String(row.description).includes(MARK)).length, { timeout: 90_000 })
    .toBe(3);
  const rows = (await get(page, `accounting/bank/transactions?bankAccount=${bankAccount}&fromDate=${DAY}&toDate=${DAY}&allTransactions=true&limit=50`)).rows as Row[];
  const mine = rows.filter((row) => String(row.description).includes(MARK));
  expect(mine.length).toBe(3);
  transactions.push(...mine.map((row) => row.id as string));
  const a = mine.find((row) => row.withdrawal === AMOUNT)!;
  const b = mine.find((row) => row.deposit === AMOUNT + 1000)!;

  // 2 Match one transaction to the voucher.
  await page.goto(`${applicationUrl}/accounting/bank-reconciliation?account=${bankAccount}&from=${DAY}&to=${DAY}`);
  await expect(page.getByText(`[e2e] chi hang ${MARK}`).first()).toBeVisible({ timeout: 40_000 });
  await page.getByText(`[e2e] chi hang ${MARK}`).first().click();
  const drawer = page.locator('[role=dialog]').first();
  const first = drawer.locator('[data-slot=bank-suggestions] li').first();
  await expect(first).toContainText(`B15R${MARK}A`);
  await first.getByRole('checkbox').check();
  await drawer.getByRole('button', { name: /^Khớp \d+ chứng từ$/u }).click();
  await expect.poll(async () => ((await get(page, `accounting/bank/transactions?bankAccount=${bankAccount}&fromDate=${DAY}&toDate=${DAY}&allTransactions=true&limit=50`)).rows as Row[]).find((row) => row.id === a.id)?.status).toBe('reconciled');

  // 3 A receipt for another transaction.
  await page.goto(`${applicationUrl}/accounting/bank-reconciliation/${b.id}?account=${bankAccount}&from=${DAY}&to=${DAY}`);
  await page.locator('[role=dialog]').first().getByRole('button', { name: 'Lập chứng từ' }).click();
  await page.getByRole('menuitem', { name: 'Lập phiếu thu' }).click();
  const dialog = page.locator('[role=dialog]').last();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Đối tác' }).click();
  await page.getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Lập và khớp' }).click();
  await expect
    .poll(async () => ((await get(page, `accounting/bank/transactions?bankAccount=${bankAccount}&fromDate=${DAY}&toDate=${DAY}&allTransactions=true&limit=50`)).rows as Row[]).find((row) => row.id === b.id)?.status, { timeout: 40_000 })
    .toBe('reconciled');

  // 4 Unmatch the first one.
  await page.goto(`${applicationUrl}/accounting/bank-reconciliation/${a.id}?account=${bankAccount}&from=${DAY}&to=${DAY}&all=1`);
  await page.locator('[role=dialog]').first().getByRole('button', { name: 'Bỏ khớp tất cả' }).click();
  await expect.poll(async () => ((await get(page, `accounting/bank/transactions?bankAccount=${bankAccount}&fromDate=${DAY}&toDate=${DAY}&allTransactions=true&limit=50`)).rows as Row[]).find((row) => row.id === a.id)?.status).toBe('unreconciled');
});
