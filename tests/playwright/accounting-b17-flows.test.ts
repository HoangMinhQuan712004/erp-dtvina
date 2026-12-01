/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// U-B17 flows against the running application (foreign currency, ERPNext Sales Invoice, Payment Entry and Exchange Rate Revaluation):
//   1  A sales invoice of 100 USD dated 11/11 takes the rate 25.000 of that day by itself, is approved; a receipt of 100 USD dated 21/11
//      takes 26.000 and, once approved, the invoice and the receipt show the exchange gain journal of 100.000; the receipt and the
//      invoice are cancelled.
//   2  Exchange rate revaluation: the second invoice of 50 USD stays unpaid, "Lấy dòng" brings its balance, the revaluation is saved and
//      approved, "Tạo phiếu kế toán" makes the two journals, "Đảo" reverses them, the revaluation and the invoice are cancelled.
// Needs the two [e2e] USD accounts and the [e2e] USD customer of the dev data and the two rates of 10/11 and 20/11 (25.000 and 26.000).
// The company's exchange gain and loss accounts are set for the run and put back as they were. Everything a run makes says "[e2e]" and is
// cancelled at the end. Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [KEEP=1]
// pnpm exec playwright test tests/playwright/accounting-b17-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const keep = process.env.KEEP === '1';
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 1100 } });
const expect = baseExpect.configure({ timeout: 15_000 });
// The flows run on the November rates. The browser's clock is the real one: the operation key of every save carries its millisecond stamp
// and the server refuses a key older than its retry window (OPERATION_EXPIRED), so a clock frozen on another day made every save fail.
// The date picker opens on the current month, so `pickDay` goes back to November first.

const CUSTOMER = '[e2e] Khách USD B17';
const ITEM = /Đào tạo sử dụng phần mềm/u;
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
async function put(page: Page, path: string, data: unknown): Promise<Row> {
  const response = await page.request.put(`${applicationUrl}/api/${path}`, { data, headers: writeHeaders() });
  expect(response.status(), path).toBeLessThan(300);
  return ((await response.json()) as { data: Row }).data;
}
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

interface Made {
  readonly type: string;
  readonly id: string;
}
const made: Made[] = [];
const idOfUrl = (page: Page): string => new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;
async function statusOf(page: Page, { type, id }: Made): Promise<string> {
  const response = await page.request.get(`${applicationUrl}/api/documents/${type}/records/${id}/process`);
  if (response.status() !== 200) return 'gone';
  return ((await response.json()) as { data: { status: string } }).data.status;
}
async function undo(page: Page, item: Made): Promise<void> {
  const status = await statusOf(page, item);
  const base = `${applicationUrl}/api/documents/${item.type}/records/${item.id}`;
  if (status === 'approved')
    await page.request.post(`${base}/cancel`, { data: { reason: 'e2e cleanup' }, headers: writeHeaders() });
  else if (status === 'draft') await page.request.delete(base, { headers: writeHeaders() });
}

// The company's foreign currency cells before the run, put back after it.
const FX_CELLS = ['exchangeGainAccount', 'exchangeLossAccount', 'unrealizedExchangeGainLossAccount'] as const;
let before: Row = {};

const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({ has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]') })
    .first();
const rateBox = (page: Page): Locator => drawer(page).locator('[data-doc-field=conversionRate] input');
const digits = (text: string): string => text.replace(/\D/gu, '');
/** The search box of an open picker holds the focus: typing before it does would land in a cell of the form. */
async function searchFocused(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        return active?.tagName === 'INPUT' && active.closest('[data-doc-field]') === null;
      }),
    )
    .toBe(true);
}
async function typeInto(page: Page, input: Locator, value: string) {
  await input.fill(value);
  await input.blur();
  await page.waitForTimeout(900);
}
/** Opens the date picker of the posting date. The trigger sits under the drawer's sticky head for the pointer; the click is sent to the button itself. */
async function openDate(dlg: Locator): Promise<void> {
  await dlg.locator('[data-doc-field=postingDate] [data-slot=popover-trigger]').first().evaluate((node) => (node as HTMLElement).click());
}
/** Picks a day of the month the date picker is open on. */
async function pickDay(page: Page, day: number): Promise<void> {
  // The picker opens on the month of today; the rates are November's.
  for (let tries = 0; tries < 24; tries += 1) {
    const caption = (await page.locator('.rdp-caption_label, [data-slot=calendar] [role=status]').first().innerText()).replace(/\s+/gu, ' ');
    if (/Mười Một 2026/iu.test(caption)) break;
    await page.getByRole('button', { name: 'Đến tháng trước' }).first().evaluate((node) => (node as HTMLElement).click());
    await page.waitForTimeout(300);
  }
  await page
    .locator('[role=gridcell]:not([data-outside]) button')
    .filter({ hasText: new RegExp(`^${day}$`, 'u') })
    .first()
    .click();
  await page.waitForTimeout(1500);
}
async function approve(page: Page): Promise<void> {
  await page
    .locator('[data-slot=toast-content]')
    .first()
    .waitFor({ state: 'detached', timeout: 12_000 })
    .catch(() => undefined);
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).first().click();
  // Approving is permanent, so a confirm box ("Duyệt vĩnh viễn …?") asks once more (khung-1b).
  const confirm = page.getByRole('button', { name: /^Duyệt/u }).last();
  if (await confirm.waitFor({ timeout: 5000 }).then(() => true, () => false)) await confirm.click();
  // A revaluation posts nothing itself (its journals come from "Tạo phiếu"), so it has no "Ghi sổ" step.
  const post = page.getByRole('button', { name: 'Ghi sổ', exact: true });
  if (await post.waitFor({ timeout: 4000 }).then(() => true, () => false)) await post.click();
}

/** A sales invoice of `price` USD dated `day` of November: the rate is seen, the invoice is saved and approved. */
async function usdInvoice(page: Page, day: number, rate: string, price: string, flow: string): Promise<Made> {
  await page.goto(`${applicationUrl}/sales/sales-invoices`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Lập hoá đơn bán' }).first().click({ timeout: 45_000 });
  const dlg = drawer(page);
  await dlg.getByText('Chọn khách hàng').first().click();
  await searchFocused(page);
  await page.keyboard.type('USD B17');
  await page.getByRole('option', { name: CUSTOMER }).first().click();
  await page.waitForTimeout(1500);
  // A voucher in the company's currency has no rate cell.
  await expect(rateBox(page)).toHaveCount(0);
  await dlg.getByRole('combobox', { name: /Tiền tệ/u }).click();
  await page.getByRole('option', { name: /USD/u }).first().click();
  await expect(rateBox(page)).toBeVisible();
  // The posting date is unlocked, the day picked; the rate of that day comes by itself.
  await dlg.getByRole('button', { name: 'Sửa ngày giờ hạch toán' }).first().click();
  await openDate(dlg);
  await pickDay(page, day);
  await expect.poll(async () => digits(await rateBox(page).inputValue())).toBe(digits(rate));
  // The rate can be typed over: the typed one stays until the date or currency changes again.
  await typeInto(page, rateBox(page), '24500');
  expect(digits(await rateBox(page).inputValue())).toBe('24500');
  await typeInto(page, rateBox(page), rate);
  // The receivable account is the [e2e] one in dollars (ERPNext: a foreign invoice posts to an account in its own currency).
  const receivable = dlg.locator('[data-doc-field=debitTo]');
  if (!(await receivable.isVisible())) await dlg.getByText('Kế toán', { exact: true }).first().click();
  await receivable.getByRole('combobox').first().click();
  await searchFocused(page);
  await page.keyboard.type('Phải thu USD');
  await page.getByRole('option', { name: /Phải thu USD/u }).first().click();
  await page.waitForTimeout(800);
  await dlg.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
  const itemPicker = dlg.locator('[data-doc-row]').last().getByRole('combobox').first();
  await itemPicker.waitFor();
  await page.waitForTimeout(600);
  await itemPicker.click();
  // The search box takes the focus; typing before it does would land in the rate cell.
  await searchFocused(page);
  await page.keyboard.type('Đào tạo sử dụng');
  await page.getByRole('option', { name: ITEM }).first().click();
  await page.waitForTimeout(1800);
  const row = dlg.locator('[data-doc-row]').first();
  await typeInto(page, row.getByRole('textbox', { name: 'Đơn giá' }), price);
  await shot(page, `${flow}-invoice-form`);
  await dlg.getByRole('button', { name: 'Lưu hoá đơn' }).last().click();
  await page.waitForTimeout(3000);
  if (/\/new$/u.test(page.url())) {
    await shot(page, `${flow}-invoice-save-failed`);
  }
  await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}/u);
  await page.waitForTimeout(2500);
  await shot(page, `${flow}-invoice-saved`);
  const invoice = { type: 'salesInvoice', id: idOfUrl(page) };
  made.push(invoice);
  await approve(page);
  await expect(drawer(page).getByText(/^(Chưa trả|Trả một phần|Đã trả)$/u).first()).toBeVisible();
  await shot(page, `${flow}-invoice-approved`);
  // The rate is told once on the reading view ("1 USD = 25.000 VND"), never again as a bare number.
  await expect(drawer(page).getByText('Tỷ giá', { exact: true })).toHaveCount(1);
  return invoice;
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  before = await get(page, 'accounting/company');
  const accounts = async (number: string): Promise<string> => {
    const filter = encodeURIComponent(JSON.stringify([{ field: 'accountNumber', op: 'contains', value: number }]));
    const found = (await get(page, `documents/account/records?filter=${filter}&limit=5`)) as unknown as { items: Row[] };
    return found.items.find((row) => row.accountNumber === number)!.id as string;
  };
  await put(page, 'accounting/company', {
    exchangeGainAccount: await accounts('515'),
    exchangeLossAccount: await accounts('635'),
    unrealizedExchangeGainLossAccount: await accounts('413'),
  });
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  if (!keep) for (const item of [...made].reverse()) await undo(page, item);
  await put(page, 'accounting/company', Object.fromEntries(FX_CELLS.map((cell) => [cell, before[cell] ?? null])));
  await page.close();
});

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

let invoice: Made;
let receipt: Made;
let second: Made;

test('flow 1: 100 USD invoice at 25.000, receipt at 26.000, the exchange gain journal of 100.000', async ({ page }) => {
  invoice = await usdInvoice(page, 11, '25000', '100', 'f1');
  // The receipt is made from the invoice: the form comes with the party, the accounts and the allocation.
  await page.goto(
    `${applicationUrl}/accounting/payment-entries/new?fromInvoice=${invoice.type}:${invoice.id}&back=/sales/sales-invoices/${invoice.id}`,
  );
  await expect(page.locator('[data-slot=from-note]')).toBeVisible({ timeout: 20_000 });
  const dlg = drawer(page);
  await shot(page, 'f1-receipt-prefilled');
  // The money goes into the [e2e] cash account in dollars (the invoice's account is in dollars as well, so both sides have a rate).
  await dlg.locator('[data-doc-field=paidTo]').getByRole('combobox').first().click();
  await searchFocused(page);
  await page.keyboard.type('Tiền mặt USD');
  await page.getByRole('option', { name: /Tiền mặt USD/u }).first().click();
  await page.waitForTimeout(1000);
  // The date is set to 21/11 and each side's rate of that day is the one of 20/11: 26.000, both typed over later at will.
  await dlg.getByRole('button', { name: 'Sửa ngày giờ hạch toán' }).first().click();
  await openDate(dlg);
  await pickDay(page, 21);
  const source = dlg.locator('[data-doc-field=sourceExchangeRate] input');
  const target = dlg.locator('[data-doc-field=targetExchangeRate] input');
  await expect.poll(async () => digits(await source.inputValue())).toBe('26000');
  await expect.poll(async () => digits(await target.inputValue())).toBe('26000');
  await shot(page, 'f1-receipt-rates');
  await dlg.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page).toHaveURL(/\/accounting\/payment-entries\/[0-9a-f-]{36}/u, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0, { timeout: 10_000 });
  receipt = { type: 'paymentEntry', id: idOfUrl(page) };
  made.push(receipt);
  await approve(page);
  // The exchange gain journal of 100 x (26.000 - 25.000) = 100.000 is linked from the receipt.
  // After the approval the form goes back to the invoice it came from (its status is now "Đã trả"); the receipt is read on its own page.
  await expect(page).toHaveURL(new RegExp(`/sales/sales-invoices/${invoice.id}`), { timeout: 20_000 });
  await shot(page, 'f1-invoice-after-receipt');
  await page.goto(`${applicationUrl}/accounting/payment-entries/${receipt.id}`, { waitUntil: 'networkidle' });
  await shot(page, 'f1-receipt-view');
  const block = drawer(page).locator('[data-slot=gain-loss-block]');
  await expect(block).toBeVisible({ timeout: 30_000 });
  await expect(block.getByRole('link').first()).toBeVisible({ timeout: 30_000 });
  await shot(page, 'f1-receipt-approved');
  await block.getByRole('link').first().click();
  await page.waitForTimeout(3000);
  await shot(page, 'f1-gain-journal');
  await expect(drawer(page).getByText(/100\.000/u).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, 'f1-gain-journal');
  if (keep) return; // the documents stay for the screenshots of the other screens; the afterAll of the run does not cancel them either
  // The receipt is cancelled first, then the invoice: the journal of the gain goes with the receipt.
  await undo(page, receipt);
  await undo(page, invoice);
  expect(await statusOf(page, receipt)).toBe('cancelled');
  expect(await statusOf(page, invoice)).toBe('cancelled');
});

test('flow 2: exchange rate revaluation: get entries, save, approve, make the journals, reverse, cancel', async ({ page }) => {
  second = await usdInvoice(page, 12, '25000', '50', 'f2');
  await page.goto(`${applicationUrl}/accounting/exchange-rate-revaluations/new`, { waitUntil: 'networkidle' });
  const dlg = drawer(page);
  await dlg.getByRole('button', { name: 'Lấy dòng' }).click();
  // The unpaid dollars of the second invoice come with their gain at the rate of the day.
  await expect(dlg.locator('[data-doc-row]').first()).toBeVisible({ timeout: 20_000 });
  await expect(dlg.getByText(/USD/u).first()).toBeVisible();
  await shot(page, 'f2-reval-entries');
  await dlg.getByRole('button', { name: /Lưu nháp/u }).click();
  await expect(page).toHaveURL(/exchange-rate-revaluations\/[0-9a-f-]{36}/u, { timeout: 15_000 });
  const revaluation = { type: 'exchangeRateRevaluation', id: idOfUrl(page) };
  made.push(revaluation);
  await approve(page);
  await drawer(page).locator('[data-action=make-journals]').click();
  const links = drawer(page).locator('[data-slot=revaluation-journals] a');
  await expect(links).toHaveCount(1, { timeout: 30_000 });
  await shot(page, 'f2-reval-journals');
  // The journal is a draft: reversing needs an approved one, so it is approved first through their own pages.
  for (const index of [0]) {
    const href = await drawer(page).locator('[data-slot=revaluation-journals] a').nth(index).getAttribute('href');
    const id = href!.split('/').pop()!;
    const done = await page.request.post(`${applicationUrl}/api/documents/journalEntry/records/${id}/transitions/submit`, {
      data: {},
      headers: writeHeaders(),
    });
    expect(done.status(), 'journal submit').toBeLessThan(300);
    made.push({ type: 'journalEntry', id });
  }
  await page.reload({ waitUntil: 'networkidle' });
  await drawer(page).locator('[data-action=reverse]').click();
  // "Đảo" makes a draft reversal of the journal: the screen then lists two (a draft reversal is deleted, not cancelled, at the end).
  await expect(drawer(page).locator('[data-slot=revaluation-journals] a')).toHaveCount(2, { timeout: 30_000 });
  for (const href of await drawer(page).locator('[data-slot=revaluation-journals] a').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('href')!),
  )) {
    const id = href.split('/').pop()!;
    if (!made.some((item) => item.id === id)) made.push({ type: 'journalEntry', id });
  }
  await shot(page, 'f2-reval-reversed');
  await undo(page, revaluation);
  await undo(page, second);
});
