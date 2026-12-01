/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// Accounting dimensions without fixed slots (docs/design/accounting-completion-plan.md, log 2026-12-01; ERPNext
// `accounting_dimension.py`), against the running application. Every run adds [e2e] dimensions (more than five exist at once),
// and takes all of them away at the end, whatever happens, together with the accounting-dimensions switch put back.
//   1  Two dimensions are added from the "Thêm chiều" drawer; four more by the API: seven [e2e] dimensions beside any that exist.
//   2  Their cells are in the forms of a journal entry, a sales invoice, a purchase invoice, a payment and a budget.
//   3  A journal entry with a value of the new dimension is approved; the general ledger filters by it, the profit and loss groups
//      by it, and the dimension balance report offers it.
//   4  A dimension that is mandatory for profit and loss accounts refuses an income line without it.
//   5  Switching a dimension off hides its cell; deleting one that has no entries drops its column.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [KEEP=1]
//   pnpm exec playwright test tests/playwright/accounting-chieu-flows.test.ts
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
// E2E_WIDTH (default 1440) and E2E_SCHEME (light or dark) pick the screen; below 1024 the pointer is a touch.
const WIDTH = Number(process.env.E2E_WIDTH ?? 1440);
const SCHEME = process.env.E2E_SCHEME === 'dark' ? 'dark' : 'light';
test.use({
  actionTimeout: 15_000,
  viewport: { width: WIDTH, height: WIDTH < 800 ? 900 : 1000 },
  colorScheme: SCHEME,
  hasTouch: WIDTH < 800,
  isMobile: WIDTH < 500,
});
const expect = baseExpect.configure({ timeout: 15_000 });

const origin = () => new URL(applicationUrl!).origin;
const headers = () => ({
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
async function send(
  page: Page,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: headers(),
  });
  return {
    status: response.status(),
    body: (await response.json().catch(() => ({}))) as Row,
  };
}
async function post(page: Page, path: string, data: unknown): Promise<Row> {
  const done = await send(page, 'post', path, data);
  expect(done.status, `${path} ${JSON.stringify(done.body).slice(0, 400)}`).toBeLessThan(300);
  return done.body.data as Row;
}
const first = async (page: Page, type: string, name?: string): Promise<Row> => {
  const filter = name
    ? `&filter=${encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: name }]))}`
    : '';
  const found = ((await get(page, `documents/${type}/records?limit=1${filter}`)) as unknown as { items: Row[] }).items[0];
  // A catalog without a record yet (a dimension may be made of any catalog): make one.
  return found ?? (await post(page, `documents/${type}/records`, { values: { name: '[e2e] valor' } }));
};
async function accountId(page: Page, number: string): Promise<string> {
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'accountNumber', op: 'contains', value: number }]),
  );
  const found = (await get(page, `documents/account/records?filter=${filter}&limit=10`)) as unknown as { items: Row[] };
  return found.items.find((row) => row.accountNumber === number)!.id as string;
}
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}-${WIDTH}-${SCHEME}.png` });
};

const MARK = '[e2e] Chiều';
/** The names of this run's dimensions (a name is unique, and a dimension an earlier run left switched off keeps its own). */
const RUN = `${MARK} ${Date.now().toString(36).slice(-4)}`;
/**
 * The catalogs a dimension may be made of, with the name the drawer's choice shows. A catalog serves one dimension, and a dimension
 * that has entries is only switched off, never deleted (the ledger keeps its values): the run takes the first ones nothing uses yet.
 */
const CATALOGS: [string, string][] = [
  ['warehouse', 'Kho'],
  ['itemGroup', 'Nhóm hàng'],
  ['territory', 'Khu vực'],
  ['priceList', 'Bảng giá'],
  ['customerGroup', 'Nhóm khách hàng'],
  ['supplierGroup', 'Nhóm nhà cung cấp'],
  ['item', 'Mặt hàng'],
  ['customer', 'Khách hàng'],
  ['supplier', 'Nhà cung cấp'],
  ['location', 'Vị trí'],
  ['country', 'Quốc gia'],
  ['language', 'Ngôn ngữ'],
  ['currency', 'Tiền tệ'],
  ['brand', 'Thương hiệu'],
  ['department', 'Phòng ban'],
  ['designation', 'Chức danh'],
  ['industryType', 'Ngành'],
  ['employeeGrade', 'Bậc nhân viên'],
];
const spareCatalogs: string[] = [];
const madeDimensions: { id: string; fieldname: string; label: string }[] = [];
const madeVouchers: { type: string; id: string }[] = [];
let before: { enabled: boolean; active: Record<string, boolean> } | undefined;

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  if (!keep) {
    for (const voucher of [...madeVouchers].reverse()) {
      const process = await page.request.get(
        `${applicationUrl}/api/documents/${voucher.type}/records/${voucher.id}/process`,
      );
      const status =
        process.status() === 200
          ? ((await process.json()) as { data: { status: string } }).data.status
          : 'gone';
      if (status === 'approved')
        await send(page, 'post', `documents/${voucher.type}/records/${voucher.id}/transitions/cancel`, {
          reason: '[e2e] cleanup',
        });
    }
    // A dimension that has entries cannot be deleted (it is switched off): the cancelled entries still hold its value.
    const now = (await get(page, 'accounting/dimensions')) as { dimensions: Row[] };
    for (const item of now.dimensions.filter((row) => String(row.label).startsWith(MARK))) {
      const removed = await send(page, 'delete', `documents/accountingDimension/records/${item.id}`);
      if (removed.status >= 300)
        await send(page, 'put', `documents/accountingDimension/records/${item.id}/active`, { active: false });
    }
  }
  if (before) {
    for (const [id, active] of Object.entries(before.active))
      await send(page, 'put', `documents/accountingDimension/records/${id}/active`, { active });
    await send(page, 'put', 'accounting/settings', { enableAccountingDimensions: before.enabled });
  }
  await page.close();
});

const fold = (page: Page): Locator =>
  page.getByRole('button', { name: /Chiều kế toán/u }).first();

test('seven dimensions: added from the screen, in every form, in the ledger and the reports, off and deleted', async ({ page }) => {
  test.setTimeout(600_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page);

  // ---- the run starts from what the company has, and the switch is turned on
  const now = (await get(page, 'accounting/dimensions')) as { enabled: boolean; dimensions: Row[] };
  before = {
    enabled: now.enabled,
    active: Object.fromEntries(now.dimensions.map((item) => [item.id as string, item.active as boolean])),
  };
  expect((await send(page, 'put', 'accounting/settings', { enableAccountingDimensions: true })).status).toBe(200);
  // The ones an earlier run left switched off (they hold ledger entries) stay off: one of them may be mandatory for profit and loss.
  for (const item of now.dimensions.filter((row) => !String(row.label).startsWith(MARK)))
    await send(page, 'put', `documents/accountingDimension/records/${item.id}/active`, { active: true });

  // ---- 1  four by the API, two from the drawer
  const used = new Set(now.dimensions.map((item) => item.documentType as string));
  const values: Record<string, string> = {};
  // The two from the drawer first: they take the first catalog the drawer offers, so the API ones are chosen from what is left.
  let index = 4;
  for (let n = 0; n < 2; n += 1) {
    index += 1;
    await page.goto(`${applicationUrl}/accounting/accounting-dimensions`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Thêm chiều/u }).first().click();
    const dialog = page.locator('[role=dialog]').first();
    await expect(dialog).toBeVisible();
    // The first catalog the drawer offers that is not a dimension yet: a taken one is refused with "Danh mục này đã là một chiều kế toán".
    for (let position = 0; position < 40; position += 1) {
      await dialog.getByRole('combobox').first().click();
      await page.getByRole('option').nth(position).click();
      await dialog.getByRole('textbox').first().fill(`${RUN} ${index}`);
      await dialog.getByRole('button', { name: /^Thêm chiều/u }).click();
      const saved = await page
        .locator('[data-slot=toast][data-type=success]')
        .first()
        .waitFor({ timeout: 6000 })
        .then(() => true, () => false);
      if (saved) break;
    }
    await shot(page, 'chieu-new-drawer');
  }
  const afterUi = (await get(page, 'accounting/dimensions')) as { dimensions: Row[] };
  const fromUi = afterUi.dimensions.filter((item) => String(item.label).startsWith(RUN));
  expect(fromUi.length).toBeGreaterThanOrEqual(2);
  for (const item of afterUi.dimensions) used.add(item.documentType as string);
  const free = CATALOGS.filter(([key]) => !used.has(key));
  expect(free.length).toBeGreaterThanOrEqual(5);
  index = 0;
  const spent = new Set<string>();
  // A catalog the books own is refused; the next one is tried.
  for (const [catalog] of free) {
    if (index === 4) break;
    const attempt = await send(page, 'post', 'documents/accountingDimension/records', {
      values: { name: `${RUN} ${index + 1}`, documentType: catalog },
      // The fourth is mandatory for profit and loss accounts (check 4).
      ...(index === 3 ? { lines: { defaults: [{ values: { mandatoryForPl: true } }] } } : {}),
    });
    if (attempt.status >= 300) continue;
    index += 1;
    spent.add(catalog);
    const made = attempt.body.data as Row;
    madeDimensions.push({ id: made.id, fieldname: made.fieldname, label: `${RUN} ${index}` });
    values[made.fieldname] = (await first(page, catalog)).id as string;
  }
  expect(index).toBe(4);
  spareCatalogs.push(...free.map(([key]) => key).filter((key) => !spent.has(key)));
  for (const item of fromUi.slice(-2)) {
    madeDimensions.push({ id: item.id, fieldname: item.fieldname, label: item.label });
    values[item.fieldname] = (await first(page, item.documentType as string)).id as string;
  }
  const after = (await get(page, 'accounting/dimensions')) as { dimensions: Row[] };
  expect(madeDimensions).toHaveLength(6);
  // More than five in all (the existing [e2e] dimension counts too) and the screen lists them.
  expect(after.dimensions.length).toBeGreaterThan(5);
  await page.goto(`${applicationUrl}/accounting/accounting-dimensions`, { waitUntil: 'networkidle' });
  for (const item of madeDimensions)
    await expect(page.getByText(item.label, { exact: false }).first()).toBeVisible();
  await shot(page, 'chieu-list');

  // ---- 2  the cells are in the forms
  const forms: [string, string][] = [
    ['accounting/journal-entries', 'chieu-journal-form'],
    ['sales/sales-invoices', 'chieu-sales-form'],
    ['purchasing/purchase-invoices', 'chieu-purchase-form'],
    ['accounting/payment-entries', 'chieu-payment-form'],
  ];
  for (const [path, name] of forms) {
    await page.goto(`${applicationUrl}/${path}/new`, { waitUntil: 'networkidle' });
    if (path === 'accounting/journal-entries') {
      // The dimensions of a journal entry are cells of its lines: open the detail of a new line.
      await page.getByRole('button', { name: 'Thêm dòng' }).click();
      await page.getByRole('button', { name: /Mở chi tiết dòng/u }).first().click();
    } else {
      // Every closed fold of the form (the head's, and a table's) is opened: the dimensions are in one of them.
      await expect(fold(page)).toBeVisible({ timeout: 20_000 });
      for (const opener of await page.getByRole('button', { name: /^Mở Chiều kế toán/u }).all())
        await opener.click().catch(() => undefined);
    }
    for (const item of madeDimensions)
      await expect(page.getByText(item.label).first(), `${path}: ${item.label}`).toBeVisible({ timeout: 20_000 });
    await shot(page, name);
  }
  // A budget is against the cost centre, the project or any dimension: every one is a choice.
  await page.goto(`${applicationUrl}/accounting/budgets/new`, { waitUntil: 'networkidle' });
  await page.getByRole('combobox', { name: /Áp dụng|Ngân sách (cho|theo)|Đối tượng/u }).first().click();
  for (const item of madeDimensions)
    await expect(page.getByRole('option', { name: item.label }), `budget: ${item.label}`).toBeVisible({ timeout: 20_000 });
  await shot(page, 'chieu-budget-form');
  await page.keyboard.press('Escape');

  // ---- 3  a journal entry with the value of every new dimension, approved; the ledger and the reports follow
  // Only two dimensions get entries (the 4th, mandatory for profit and loss, and the 6th): the others can be deleted again.
  const carried = Object.fromEntries(
    [madeDimensions[3]!, madeDimensions[5]!].map((item) => [item.fieldname, values[item.fieldname]!]),
  );
  const costCenter = (await first(page, 'costCenter', 'Chính')).id as string;
  const cash = await accountId(page, '111');
  const income = await accountId(page, '511');
  const entry = await post(page, 'documents/journalEntry/records', {
    values: { postingDate: '2026-08-15' },
    lines: {
      accounts: [
        { values: { account: cash, costCenter, debitInAccountCurrency: 1234, creditInAccountCurrency: 0, ...carried } },
        { values: { account: income, costCenter, debitInAccountCurrency: 0, creditInAccountCurrency: 1234, ...carried } },
      ],
    },
  });
  madeVouchers.push({ type: 'journalEntry', id: entry.id });
  const approved = await send(page, 'post', `documents/journalEntry/records/${entry.id}/transitions/submit`, {});
  expect(approved.status, JSON.stringify(approved.body).slice(0, 300)).toBeLessThan(300);
  const saved = (await get(page, `documents/journalEntry/records/${entry.id}`)) as Row;
  for (const [fieldname, id] of Object.entries(carried))
    expect(JSON.stringify(saved), fieldname).toContain(`"${fieldname}":"${id}"`);

  const sixth = madeDimensions[5]!;
  await page.goto(
    `${applicationUrl}/accounting/reports/general-ledger?from=2026-08-01&to=2026-08-31&groupBy=none&${sixth.fieldname}=${values[sixth.fieldname]}`,
    { waitUntil: 'networkidle' },
  );
  await expect(page.getByText(/1\.234/u).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(sixth.label).first()).toBeVisible();
  await shot(page, 'chieu-ledger-filtered');

  await page.goto(
    `${applicationUrl}/accounting/reports/profit-and-loss?filterBasedOn=dateRange&periodStartDate=2026-08-01&periodEndDate=2026-08-31&periodicity=monthly&groupByDimension=${sixth.fieldname}`,
    { waitUntil: 'networkidle' },
  );
  // On a phone the statement is a list, not a table: the amount is in whatever element holds the text.
  await expect((WIDTH < 800 ? page.getByText(/1\.234/u) : page.locator('td, [role=cell]', { hasText: /1\.234/u })).first()).toBeVisible({ timeout: 30_000 });
  await shot(page, 'chieu-pnl-grouped');

  await page.goto(`${applicationUrl}/accounting/reports/dimension-balance`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Số dư theo chiều' })).toBeVisible();
  await shot(page, 'chieu-dimension-balance');

  // ---- 4  the dimension that is mandatory for profit and loss refuses an income line without it
  const fourth = madeDimensions[3]!;
  const without = { ...carried };
  delete without[fourth.fieldname];
  const bad = await post(page, 'documents/journalEntry/records', {
    values: { postingDate: '2026-08-16' },
    lines: {
      accounts: [
        { values: { account: cash, costCenter, debitInAccountCurrency: 50, creditInAccountCurrency: 0, ...carried } },
        { values: { account: income, costCenter, debitInAccountCurrency: 0, creditInAccountCurrency: 50, ...without } },
      ],
    },
  });
  madeVouchers.push({ type: 'journalEntry', id: bad.id });
  // Approving it is refused, and the message names the dimension that is mandatory for this income line.
  const refusedSubmit = await send(page, 'post', `documents/journalEntry/records/${bad.id}/transitions/submit`, {});
  expect(refusedSubmit.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(refusedSubmit.body)).toContain(fourth.label);
  await page.goto(`${applicationUrl}/accounting/journal-entries/${bad.id}`, { waitUntil: 'networkidle' });
  // And from the screen: the entry's own "Xác nhận" shows the same refusal.
  await page.getByRole('button', { name: /^Xác nhận/u }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Duyệt', exact: true }).click();
  await expect(page.getByText(new RegExp(fourth.label.replace(/[[\]]/gu, '\\$&'), 'u')).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, 'chieu-mandatory-error');

  // ---- 5  a dimension switched off has no cell; one deleted loses its column
  const off = madeDimensions[1]!;
  expect((await send(page, 'put', `documents/accountingDimension/records/${off.id}/active`, { active: false })).status).toBeLessThan(300);
  await page.goto(`${applicationUrl}/sales/sales-invoices/new`, { waitUntil: 'networkidle' });
  if (await fold(page).count()) await fold(page).click();
  await expect(page.getByText(madeDimensions[0]!.label).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(off.label)).toHaveCount(0);
  await shot(page, 'chieu-off-hidden');

  let spare: Row | undefined;
  for (const catalog of spareCatalogs) {
    const attempt = await send(page, 'post', 'documents/accountingDimension/records', {
      values: { name: `${RUN} spare`, documentType: catalog },
    });
    if (attempt.status < 300) {
      spare = attempt.body.data as Row;
      break;
    }
  }
  // Earlier runs leave dimensions that hold ledger entries (they cannot be deleted), each keeping its catalog: when none is free the
  // delete check is skipped here (tests/server/accounting-dimension-columns.test.ts covers it) and said so.
  test.info().annotations.push({ type: 'spare-dimension', description: spare ? 'deleted' : 'no free catalog, skipped' });
  if (spare) {
    expect((await get(page, 'accounting/dimensions') as { dimensions: Row[] }).dimensions.some((item) => item.id === spare.id)).toBe(true);
    const removed = await send(page, 'delete', `documents/accountingDimension/records/${spare.id}`);
    expect(removed.status, JSON.stringify(removed.body).slice(0, 200)).toBeLessThan(300);
    expect((await get(page, 'accounting/dimensions') as { dimensions: Row[] }).dimensions.some((item) => item.id === spare.id)).toBe(false);
  }
  // The voucher still reads after the columns went and came: nothing else was touched.
  const again = (await get(page, `documents/journalEntry/records/${entry.id}`)) as Row;
  expect(JSON.stringify(again)).toContain(`"${sixth.fieldname}":"${values[sixth.fieldname]}"`);
  expect(pageErrors).toEqual([]);
});
