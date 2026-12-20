/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// Flows A to D of the sales and purchase invoice screens (docs/design/accounting-ui.md section 5, "Kiểm từng luồng trên
// trình duyệt"), against the running application:
//   A  a sales draft of two lines: the quantity changes the total, saved, the ledger preview, approved ("Chưa trả"),
//      then cancelled with the dialog that explains what happens to the entries.
//   B  a purchase invoice with a two-term schedule: saved, approved, put on hold and released.
//   C  a return made from the approved sales invoice of flow A: negative total, saved, approved, cancelled.
//   D  an advance the customer paid ahead is taken by a new invoice ("Lấy tiền trả trước"); the allocation is seen.
// Everything the flows make is undone at the end (approved → cancelled, draft → deleted, the advance's payment entry
// cancelled); the sample invoices of the dev data are never opened for writing. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [E2E_SUBMITTER=… E2E_SUBMITTER_PASSWORD=…] [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-invoices-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
// A second account for flow B, whose type has an approval flow: a member of a unit the first account heads. The flow's "Trưởng
// đơn vị" step counts from the unit of the document, which is its maker's, and nobody approves their own document. Without it
// the first account makes and sends the invoice itself. Flow D, when receipts have a flow too, needs the other way round as
// well: the first account a member of a unit the second one heads.
const submitter = process.env.E2E_SUBMITTER;
const submitterPassword = process.env.E2E_SUBMITTER_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
// The dev server compiles a page on its first visit: the default five seconds of an assertion are too few for the first one.
test.use({ actionTimeout: 15_000 });
const expect = baseExpect.configure({ timeout: 15_000 });
test.use({ viewport: { width: 1440, height: 1100 } });

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page, as = { username, password }) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: as, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});

interface Made {
  readonly type: string;
  readonly id: string;
}
/** What the flows made, undone in reverse order at the end. */
const made: Made[] = [];
const idOfUrl = (page: Page): string =>
  new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;

async function statusOf(page: Page, { type, id }: Made): Promise<string> {
  const response = await page.request.get(
    `${applicationUrl}/api/documents/${type}/records/${id}/process`,
  );
  if (response.status() !== 200) return 'gone';
  return ((await response.json()) as { data: { status: string } }).data.status;
}
async function undo(page: Page, item: Made): Promise<void> {
  const status = await statusOf(page, item);
  const base = `${applicationUrl}/api/documents/${item.type}/records/${item.id}`;
  if (status === 'approved')
    await page.request.post(`${base}/cancel`, {
      data: { reason: 'test cleanup' },
      headers: writeHeaders(),
    });
  else if (status === 'draft')
    await page.request.delete(base, { headers: writeHeaders() });
}

// The drawer of the form or of the record: the dialog with the number as its heading or the form's fields (a toast is a dialog too).
const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({
      has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]'),
    })
    .first();
const totals = async (page: Page): Promise<string> =>
  (
    await drawer(page).locator('[data-slot=doc-totals]').first().innerText()
  ).replace(/\s+/gu, ' ');
/** The figure beside a label in the totals block ("Tổng thanh toán 33.297.000"). */
const figure = async (page: Page, label: string): Promise<number> => {
  const text = await totals(page);
  const match = new RegExp(`${label}\\s*(-?[\\d.]+)`, 'u').exec(text);
  if (!match) throw new Error(`No "${label}" in: ${text}`);
  return Number(match[1]!.replaceAll('.', ''));
};
/** The invoice's total in the "Tiền" group: `total` on the form, `grandTotal` on the record. */
const headFigure = async (page: Page): Promise<number> => {
  const text = await drawer(page)
    .locator('[data-total=total], [data-total=grandTotal]')
    .first()
    .innerText();
  const match = /(-?[\d.]+)(\s*[A-Z]{3})?$/u.exec(text.trim());
  if (!match) throw new Error(`No figure in: ${text}`);
  return Number(match[1]!.replaceAll('.', ''));
};
const fillCell = async (cell: Locator, value: string, page: Page) => {
  await cell.fill(value);
  await cell.blur();
  await page.waitForTimeout(900);
};

/**
 * Every document a flow makes says so in its remarks (`.agents/rules/accounting.md`, "Luồng thử chạy trên dev"): a cancelled
 * invoice cannot be deleted, so what a run leaves in the dev data must be told from the real thing at a glance.
 */
const E2E_MARK = '[e2e]';
async function mark(page: Page, flow: string): Promise<void> {
  const dlg = drawer(page);
  await dlg
    .locator('[data-doc-field=remarks] textarea')
    .fill(`${E2E_MARK} ${flow}`);
}

const CUSTOMER = 'Công ty TNHH Thương mại An Phát';
async function pickCustomer(page: Page): Promise<void> {
  const dlg = drawer(page);
  await dlg.getByText('Chọn khách hàng').first().click();
  await page.getByRole('option', { name: CUSTOMER }).first().click();
  await page.waitForTimeout(1800);
}
/** The newest item line: the item lines are the first table of the form, the payment schedule of the customer's terms comes after. */
const itemRow = (page: Page): Locator =>
  drawer(page)
    .locator('[data-slot=doc-lines]')
    .first()
    .locator('[data-doc-row]')
    .last();
async function addItem(page: Page, name: RegExp): Promise<void> {
  await drawer(page)
    .getByRole('button', { name: 'Thêm dòng hàng' })
    .first()
    .click();
  await itemRow(page).getByRole('combobox').first().click();
  // The list is paged: the item is found by its name, as a person types it.
  await page.getByPlaceholder('Gõ mã hoặc tên').fill(name.source);
  await page.waitForTimeout(1000);
  await page.getByRole('option', { name }).first().click();
  await page.waitForTimeout(1800);
  // The item keeps no price (the price list does, data-3): a row of an item the price list has no line for starts at 0, so the rate is typed.
  const rate = itemRow(page).getByRole('textbox', { name: 'Đơn giá' });
  if (
    (await rate.inputValue()) === '' ||
    Number((await rate.inputValue()).replaceAll('.', '')) === 0
  ) {
    await rate.fill('1000000');
    await rate.blur();
    await page.waitForTimeout(900);
  }
}
async function save(page: Page): Promise<void> {
  await drawer(page)
    .getByRole('button', { name: /Lưu hoá đơn/u })
    .last()
    .click();
  await expect(page).toHaveURL(
    /\/(sales|purchasing)\/(sales|purchase)-invoices\/[0-9a-f-]{36}/u,
    {
      timeout: 15_000,
    },
  );
  // The form's drawer has gone and the record's drawer is the only one.
  await expect(page.getByRole('button', { name: /Lưu hoá đơn/u })).toHaveCount(
    0,
    { timeout: 10_000 },
  );
}
/** Approves, as the account `page` is signed in with, the task the flow of record `id` gave it. */
async function approveTask(page: Page, id: string): Promise<void> {
  let taskId = '';
  await expect(async () => {
    const response = await page.request.get(
      `${applicationUrl}/api/approvals/tasks?view=pending&limit=100`,
    );
    expect(response.status()).toBe(200);
    const { data } = (await response.json()) as {
      data: { items: { id: string; taskId?: string }[] };
    };
    const task = data.items.find((item) => JSON.stringify(item).includes(id));
    expect(task, 'the flow gave this account the task').toBeTruthy();
    taskId = task!.taskId ?? task!.id;
  }).toPass({ timeout: 20_000 });
  const approved = await page.request.post(
    `${applicationUrl}/api/approvals/tasks/${taskId}/approve`,
    { headers: writeHeaders(), data: {} },
  );
  expect(approved.status(), await approved.text()).toBeLessThan(300);
}
/**
 * "Xác nhận", then "Duyệt" in the "Duyệt vĩnh viễn?" question. A type with an active approval flow says "Gửi duyệt" instead
 * (purchase invoices on dev): the account then approves the task the flow gave it.
 */
async function approve(page: Page): Promise<void> {
  const id = idOfUrl(page);
  const submit = drawer(page).getByRole('button', {
    name: /^(Xác nhận|Gửi duyệt)/u,
  });
  const throughFlow = (await submit.innerText()).startsWith('Gửi duyệt');
  await submit.click();
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: /^(Duyệt|Gửi duyệt|Gửi)/u })
    .click();
  if (throughFlow) {
    await expect(
      drawer(page)
        .getByText(/Chờ duyệt/u)
        .first(),
    ).toBeVisible();
    // The draft was made and sent by the second account: the first one, its unit head, approves.
    if (submitter) await signIn(page);
    await approveTask(page, id);
    await page.reload();
  }
  // The approved invoice shows one status label only ("Chưa trả"), not the path of steps.
  await expect(
    drawer(page)
      .getByText(/^(Chưa trả|Trả một phần|Đã trả|Trả hàng)$/u)
      .first(),
  ).toBeVisible({ timeout: 15_000 });
}
async function menu(page: Page, item: string | RegExp): Promise<void> {
  await drawer(page).getByRole('button', { name: 'Thao tác khác' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test.afterAll(async ({ browser }) => {
  // Whatever a failed flow left behind goes back to what it was.
  const page = await browser.newPage();
  await signIn(page);
  for (const item of [...made].reverse()) await undo(page, item);
  await page.close();
});

let salesId = '';

test('flow A: a sales draft of two lines, saved, previewed, approved, cancelled', async ({
  page,
}) => {
  await page.goto(`${applicationUrl}/sales/sales-invoices`);
  await expect(
    page.getByRole('heading', { name: 'Hoá đơn bán hàng', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Lập hoá đơn bán' }).first().click();
  await expect(drawer(page)).toBeVisible();

  await pickCustomer(page);
  await addItem(page, /Laptop Dell/u);
  await addItem(page, /Chuột không dây/u);
  const first = drawer(page).locator('[data-doc-row]').first();
  // With no discount or tax the card lists no "Tổng tiền hàng" line: the head figure ("Phải trả") is the total.
  const before = await headFigure(page);
  await fillCell(first.getByRole('textbox', { name: 'Số lượng' }), '2', page);
  const after = await headFigure(page);
  expect(after).not.toBe(before);
  await shot(page, 'flow-a-form');
  await mark(page, 'flow A');

  await save(page);
  salesId = idOfUrl(page);
  made.push({ type: 'salesInvoice', id: salesId });
  await expect(
    drawer(page)
      .getByText(/HDB-\d{4}-\d{5}/u)
      .first(),
  ).toBeVisible();

  // The preview of the entries a draft would post.
  await page.getByRole('tab', { name: 'Bút toán' }).click();
  await expect(
    drawer(page)
      .locator('[role=tabpanel]:visible')
      .getByText(/131|Phải thu/u)
      .first(),
  ).toBeVisible({
    timeout: 10_000,
  });
  await shot(page, 'flow-a-ledger-preview');
  await page.getByRole('tab', { name: 'Dòng hàng' }).click();

  await approve(page);
  await expect(drawer(page).getByText('Chưa trả').first()).toBeVisible();
  await shot(page, 'flow-a-approved');
});

test('flow C: a return from the approved sales invoice has a negative total and is cancelled with it', async ({
  page,
}) => {
  test.skip(!salesId, 'Flow A made no invoice.');
  await page.goto(`${applicationUrl}/sales/sales-invoices/${salesId}`);
  await expect(drawer(page).getByText('Chưa trả').first()).toBeVisible();
  const original = await headFigure(page);
  await menu(page, 'Trả hàng');
  await expect(page).toHaveURL(/returnAgainst=/u);
  await expect(
    drawer(page)
      .getByText(/Trả hàng cho/u)
      .first(),
  ).toBeVisible();
  expect(Math.abs(await headFigure(page))).toBe(original);
  await shot(page, 'flow-c-return-form');
  await mark(page, 'flow C return');
  await save(page);
  made.push({ type: 'salesInvoice', id: idOfUrl(page) });
  await expect(drawer(page).getByText('Trả hàng').first()).toBeVisible({
    timeout: 15_000,
  });
  await approve(page);
  await shot(page, 'flow-c-return-approved');
});

test('flow A (end): the cancel dialog is the plain "Huỷ <số>?" question, then the invoice is cancelled', async ({
  page,
}) => {
  test.skip(!salesId, 'Flow A made no invoice.');
  // The return of flow C goes first: it is the newest of what was made.
  const returned = made.find(
    (item) => item.id !== salesId && item.type === 'salesInvoice',
  );
  if (returned) await undo(page, returned);
  await page.goto(`${applicationUrl}/sales/sales-invoices/${salesId}`);
  await menu(page, 'Huỷ');
  // Cancel asks only "Huỷ <số>?" (form.js:1340): no reason box, no note about the entries.
  const dialog = page.getByRole('alertdialog').last();
  await expect(dialog).toContainText(/Huỷ HDB-/u);
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await shot(page, 'flow-a-cancel-dialog');
  await dialog
    .getByRole('button', { name: /^Huỷ chứng từ/u })
    .last()
    .click();
  await expect(
    page.getByRole('button', { name: /Trạng thái Đã huỷ/u }),
  ).toBeVisible({
    timeout: 15_000,
  });
});

test('flow B: a purchase invoice with a two-term schedule is approved, held and released', async ({
  page,
}) => {
  if (submitter)
    await signIn(page, { username: submitter, password: submitterPassword });
  await page.goto(`${applicationUrl}/purchasing/purchase-invoices/new`);
  const dlg = drawer(page);
  await dlg.getByText('Chọn nhà cung cấp').first().click();
  await page
    .getByRole('option', { name: /Màu Sắc Việt/u })
    .first()
    .click();
  await page.waitForTimeout(1800);
  await dlg.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
  await itemRow(page).getByRole('combobox').first().click();
  await page.getByRole('option').first().click();
  await page.waitForTimeout(1800);
  // By the cell's name: the same row is a table from 840px (the wide drawer) and a card below, with the inputs in another order.
  const row = dlg.locator('[data-doc-row]').first();
  await fillCell(row.getByRole('textbox', { name: 'Số lượng' }), '4', page);
  await fillCell(
    row.getByRole('textbox', { name: 'Đơn giá' }),
    '1000000',
    page,
  );
  // One item row and the two terms of the schedule: three rows in all.
  await expect(dlg.locator('[data-doc-row]')).toHaveCount(3);
  await shot(page, 'flow-b-form');
  await mark(page, 'flow B');
  await save(page);
  made.push({ type: 'purchaseInvoice', id: idOfUrl(page) });
  await approve(page);

  await menu(page, 'Giữ thanh toán');
  await page.locator('#hold-comment').fill('Chờ đối chiếu hàng');
  await page.getByRole('button', { name: 'Giữ lại' }).click();
  await expect(dlg.getByText(/Đang giữ thanh toán/u)).toBeVisible({
    timeout: 15_000,
  });
  await shot(page, 'flow-b-held');

  await menu(page, 'Bỏ giữ thanh toán');
  await page.getByRole('button', { name: 'Bỏ giữ', exact: true }).click();
  await expect(dlg.getByText(/Đang giữ thanh toán/u)).toHaveCount(0, {
    timeout: 15_000,
  });
});

test('flow D: an advance the customer paid ahead is taken by a new invoice', async ({
  page,
}) => {
  // The advance: a receipt with nothing to pay, approved, so the customer has money ahead.
  const list = await page.request.get(
    `${applicationUrl}/api/documents/customer/records?limit=100&q=${encodeURIComponent(CUSTOMER)}`,
  );
  const customers = (
    (await list.json()) as { data: { items: { id: string; name: string }[] } }
  ).data.items;
  const customer = customers.find((item) => item.name === CUSTOMER);
  test.skip(!customer, 'The sample customer is missing.');
  const company = (
    (await (
      await page.request.get(`${applicationUrl}/api/accounting/company`)
    ).json()) as { data: { defaultCashAccount: string } }
  ).data;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
  const receipt = await page.request.post(
    `${applicationUrl}/api/documents/paymentEntry/records`,
    {
      headers: writeHeaders(),
      data: {
        values: {
          paymentType: 'receive',
          postingDate: today,
          paidAmount: 500_000,
          partyType: 'customer',
          party: customer!.id,
          paidTo: company.defaultCashAccount,
          remarks: `${E2E_MARK} flow D advance`,
        },
        lines: { references: [], deductions: [] },
      },
    },
  );
  expect(receipt.status()).toBe(201);
  const receiptId = ((await receipt.json()) as { data: { id: string } }).data
    .id;
  made.push({ type: 'paymentEntry', id: receiptId });
  const submitted = await page.request.post(
    `${applicationUrl}/api/documents/paymentEntry/records/${receiptId}/transitions/submit`,
    { headers: writeHeaders(), data: {} },
  );
  expect(submitted.status(), await submitted.text()).toBe(200);
  // With an approval flow on receipts the advance waits for the first account's unit head: the second account.
  const { data: sent } = (await (
    await page.request.get(
      `${applicationUrl}/api/documents/paymentEntry/records/${receiptId}`,
    )
  ).json()) as { data: { status: string } };
  if (sent.status !== 'approved') {
    const context = await page.context().browser()!.newContext();
    const other = await context.newPage();
    await signIn(other, { username: submitter, password: submitterPassword });
    await approveTask(other, receiptId);
    await context.close();
  }

  await page.goto(`${applicationUrl}/sales/sales-invoices/new`);
  await pickCustomer(page);
  await addItem(page, /Laptop Dell/u);
  await mark(page, 'flow D');
  await save(page);
  made.push({ type: 'salesInvoice', id: idOfUrl(page) });

  await drawer(page).getByRole('tab', { name: 'Thanh toán' }).click();
  await drawer(page)
    .getByRole('button', { name: 'Lấy tiền trả trước' })
    .click();
  await expect(drawer(page).getByText('Đã cấn trả trước').first()).toBeVisible({
    timeout: 10_000,
  });
  // The totals show what was taken off, as a negative figure.
  expect(await figure(page, 'Đã cấn trả trước')).toBe(-500_000);
  await shot(page, 'flow-d-advance');
});

// "Quá hạn" is a quick tab of the list (docs/design/accounting-ui.md, "Làm lại 3": Tất cả, Nháp, Chưa trả, Quá hạn, Đã trả), not a
// toggle chip: choosing it narrows the list to the overdue invoices, "Tất cả" brings the rest back.
test('the "Quá hạn" tab narrows the list to the overdue invoices and "Tất cả" brings the rest back', async ({
  page,
}) => {
  await page.goto(`${applicationUrl}/sales/sales-invoices`);
  const rows = page.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const all = await rows.count();
  const tabs = page.locator('[data-slot=quick-tabs]').first();
  await tabs.getByRole('tab', { name: 'Quá hạn' }).click();
  await expect(tabs.getByRole('tab', { name: 'Quá hạn' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(async () => {
    const texts = await rows.allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(text).toContain('Quá hạn');
  }).toPass({ timeout: 10_000 });
  await shot(page, 'tab-overdue');
  await tabs.getByRole('tab', { name: 'Tất cả' }).click();
  await expect(async () => {
    expect(await rows.count()).toBe(all);
  }).toPass({ timeout: 10_000 });
});

for (const [name, path] of [
  ['the sales list', '/sales/sales-invoices'],
  ['the new sales form', '/sales/sales-invoices/new'],
] as const) {
  test(`${name} fits a phone and uses no horizontal scroll`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await signIn(page);
    await page.goto(`${applicationUrl}${path}`);
    await page.waitForTimeout(2500);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await shot(page, `phone-${path.replaceAll('/', '-')}`);
    await context.close();
  });
}
