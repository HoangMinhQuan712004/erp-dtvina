/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// U-B19 flow against the running application (ERPNext deferred revenue):
//   1  A sales invoice "[e2e]" with one service line of 36.000.000 is typed in the form; picking the item turns the deferral on.
//   2  The service runs 01/01/2026 to 31/12/2026 and the holding account is picked in the row.
//   3  The invoice is saved and approved.
//   4  (The invoice's "Lịch phân bổ" tab was removed to follow ERPNext, commit 2b080858.)
//   5  A "Chạy phân bổ" document for January is made and approved: it books 3.057.534 (the run's result says so).
//   6  The run is cancelled, then the invoice. The same first three steps are done at 390 with touch.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-ub19-flows.test.ts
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
const SHOTS = '/tmp/erp2-ub19';
const ITEM = '[e2e] Hosting B19';
const CUSTOMER = 'Công ty TNHH Thương mại An Phát';

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: origin() },
    },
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
  method: 'post' | 'put' | 'patch',
  path: string,
  data?: unknown,
) {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  return {
    status: response.status(),
    body: (await response.json().catch(() => ({}))) as Row,
  };
}
const step = (page: Page, type: string, id: string, name: string) =>
  send(
    page,
    'post',
    `documents/${type}/records/${id}/transitions/${name}`,
    name === 'cancel' ? { reason: '[e2e]' } : {},
  );

const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({
      has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]'),
    })
    .first();

/** The item the flow sells: a service that defers its revenue over 12 months (made once, kept for the next run). */
async function ensureItem(page: Page): Promise<void> {
  const found = (await get(page, 'documents/item/records?limit=100'))
    .items as Row[];
  const kept = found.find((item) => item.name === ITEM);
  if (kept) {
    // A cleaned-up database keeps the item turned off (it cannot be removed once sold): the picker lists only active items.
    if (kept.active === false)
      expect(
        (
          await send(page, 'put', `documents/item/records/${kept.id}/active`, {
            active: true,
          })
        ).status,
      ).toBeLessThan(300);
    return;
  }
  const ref = found[0]!;
  const made = await send(page, 'post', 'documents/item/records', {
    code: `E2E-${crypto.randomUUID().slice(0, 8)}`, // Item Code naming: the code is required (item.py:185)
    values: {
      name: ITEM,
      itemGroup: ref.itemGroup,
      uom: ref.uom,
      itemType: 'service',
      standardPrice: 36_000_000,
      isSalesItem: true,
      enableDeferredRevenue: true,
      noOfMonths: 12,
    },
  });
  expect(made.status).toBe(201);
}

/** A date cell opens a calendar whose first box takes the typed day ("01/01/2026"). */
async function typeDate(
  page: Page,
  scope: Locator,
  label: RegExp,
  text: string,
): Promise<void> {
  await scope.getByRole('button', { name: label }).first().click();
  const box = page.locator('[data-slot=popover-content] input').first();
  await box.fill(text);
  await box.press('Enter');
  // Enter picks the day and closes the calendar; Escape would close the row detail too.
  await page.waitForTimeout(500);
}

/** Types the invoice up to the point before saving: customer, the service line, its dates and the holding account. */
async function fillInvoice(page: Page, shot: string): Promise<void> {
  await page.goto(`${applicationUrl}/sales/sales-invoices/new`, {
    waitUntil: 'networkidle',
  });
  const dlg = drawer(page);
  await dlg.getByText('Chọn khách hàng').first().click();
  await page.getByRole('option', { name: CUSTOMER }).first().click();
  await page.waitForTimeout(1500);
  await dlg.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
  const row = dlg.locator('[data-doc-row]').last();
  await row.getByRole('combobox').first().click();
  // On a phone the list is a bottom sheet whose search box takes no focus by itself.
  const search = page.getByPlaceholder('Gõ mã hoặc tên');
  if (await search.isVisible()) await search.fill('Hosting B19');
  else await page.keyboard.type('Hosting B19');
  await page.waitForTimeout(1200);
  await page
    .getByRole('option', { name: /Hosting B19/u })
    .first()
    .click();
  await page.waitForTimeout(2000);
  // The item keeps no price (the price list does, data-3): a row of an item the price list has no line for starts at 0, and a run books nothing for 0.
  const rate = row.locator('[id$="-rate"]').first();
  await rate.fill('36000000');
  await rate.blur();
  await page.waitForTimeout(900);
  const open = row.getByRole('button', { name: /Mở chi tiết dòng/u });
  if (await open.count()) await open.click();
  await page.waitForTimeout(600);
  // The item turned the deferral on and filled the dates; the flow sets the year it is about.
  await expect(
    dlg.getByRole('switch', { name: /Phân bổ doanh thu/u }),
  ).toBeChecked();
  await typeDate(page, dlg, /Ngày bắt đầu dịch vụ/u, '01/01/2026');
  await typeDate(page, dlg, /Ngày kết thúc dịch vụ/u, '31/12/2026');
  await expect(dlg.getByText('31/12/2026').first()).toBeVisible();
  const holding = dlg
    .getByRole('combobox', { name: /doanh thu chờ phân bổ/u })
    .first();
  if (await holding.isVisible()) {
    await holding.click();
    const find = page.getByPlaceholder(/^Gõ/u);
    if (await find.isVisible()) await find.fill('3387');
    else await page.keyboard.type('3387');
    await page.waitForTimeout(1000);
    const option = page.getByRole('option', { name: /3387/u }).first();
    if (await option.isVisible()) await option.click();
    else await page.keyboard.press('Escape');
  }
  // The remarks say the invoice is test data.
  const fold = dlg
    .locator('[data-slot=doc-fold]')
    .filter({ has: page.getByText('Kế toán', { exact: true }) })
    .first()
    .getByRole('button')
    .first();
  if ((await fold.getAttribute('data-panel-open')) === null) await fold.click();
  await dlg.locator('[data-doc-field=remarks] textarea').fill('[e2e] U-B19');
  await page.screenshot({ path: `${SHOTS}/${shot}-form.png` });
}

async function saveAndApprove(page: Page): Promise<string> {
  const dlg = drawer(page);
  await dlg
    .getByRole('button', { name: /Lưu hoá đơn/u })
    .last()
    .click();
  await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}/u, {
    timeout: 15_000,
  });
  const id = /sales-invoices\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
  // The saved draft shows its own "Xác nhận" (on a phone the form's bar may stay beneath it).
  await expect(
    page.getByRole('button', { name: 'Xác nhận', exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: 'Duyệt', exact: true })
    .click();
  await expect(
    drawer(page)
      .getByText(/^(Chưa trả|Trả một phần|Đã trả)$/u)
      .first(),
  ).toBeVisible({ timeout: 15_000 });
  return id;
}

const made: { type: string; id: string }[] = [];
test.use({ actionTimeout: 15_000 });

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const item of made.reverse()) {
    const record = await page.request.get(
      `${applicationUrl}/api/documents/${item.type}/records/${item.id}`,
    );
    const status = record.ok()
      ? ((await record.json()) as { data: Row }).data.status
      : '';
    if (status === 'approved') await step(page, item.type, item.id, 'cancel');
  }
  await page.close();
});

test('a year of deferred revenue: the row and a January run (1440 mouse)', async ({
  browser,
}) => {
  test.setTimeout(480_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  let automatic = false;
  const page = await context.newPage();
  try {
    await signIn(page);
    await ensureItem(page);
    await fillInvoice(page, '1440');
    const id = await saveAndApprove(page);
    made.push({ type: 'salesInvoice', id });

    // 4: (the "Lịch phân bổ" tab of the invoice was removed to follow ERPNext, which has none: remove-5, commit 2b080858.)

    // 5: the run for January. ERPNext refuses a hand-made run while the automatic setting is on, so it goes off for the step and back after.
    const before = await get(page, 'accounting/settings');
    automatic = before.automaticallyProcessDeferredAccountingEntry === true;
    if (automatic)
      expect(
        (
          await send(page, 'put', 'accounting/settings', {
            automaticallyProcessDeferredAccountingEntry: false,
          })
        ).status,
      ).toBe(200);
    await page.goto(`${applicationUrl}/accounting/process-deferred/new`, {
      waitUntil: 'networkidle',
    });
    const dlg = drawer(page);
    await dlg.getByRole('combobox', { name: /Loại/u }).first().click();
    await page
      .getByRole('option', { name: /Doanh thu chờ phân bổ/u })
      .first()
      .click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/1440-run-form.png` });
    await typeDate(page, dlg, /Từ ngày/u, '01/01/2026');
    await typeDate(page, dlg, /Đến ngày/u, '31/01/2026');
    await dlg
      .getByRole('button', { name: /Lưu nháp/u })
      .first()
      .click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${SHOTS}/1440-run-saved.png` });
    await expect(page).toHaveURL(/process-deferred\/[0-9a-f-]{36}/u, {
      timeout: 15_000,
    });
    const runId = /process-deferred\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
    made.push({ type: 'processDeferredAccounting', id: runId });
    await drawer(page).getByRole('button', { name: 'Xác nhận' }).click();
    // This document is approved at once, with no confirm dialog (it has no lines to preview).
    await expect(
      drawer(page).locator('[data-slot=deferred-run-result]'),
    ).toBeVisible({ timeout: 20_000 });
    await expect(drawer(page).getByText('3.057.534').first()).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({ path: `${SHOTS}/1440-run.png` });

    // 6: cancel the run, then the invoice
    expect(
      (await step(page, 'processDeferredAccounting', runId, 'cancel')).status,
    ).toBe(200);
    expect((await step(page, 'salesInvoice', id, 'cancel')).status).toBe(200);
  } finally {
    if (automatic)
      await send(page, 'put', 'accounting/settings', {
        automaticallyProcessDeferredAccountingEntry: true,
      });
    await context.close();
  }
});

test('the same invoice on a phone: row cells, dates and approval (390 touch)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  try {
    await signIn(page);
    await ensureItem(page);
    await fillInvoice(page, '390');
    // every control of the row detail is at least 44px high
    const small = await drawer(page)
      .locator(
        '[data-doc-row] button, [data-doc-row] [role=combobox], [data-doc-row] [role=switch]',
      )
      .evaluateAll((els) =>
        els
          // A switch is tapped through its label, which is the 44px target.
          .map((el) => ({
            label:
              el.getAttribute('aria-label') ??
              el.textContent?.trim().slice(0, 20),
            h: (el.closest('label') ?? el).getBoundingClientRect().height,
          }))
          .filter((el) => el.h > 0 && el.h < 44),
      );
    expect(small, JSON.stringify(small)).toEqual([]);
    const id = await saveAndApprove(page);
    made.push({ type: 'salesInvoice', id });
    await page.screenshot({ path: `${SHOTS}/390-approved.png` });
    expect((await step(page, 'salesInvoice', id, 'cancel')).status).toBe(200);
  } finally {
    await context.close();
  }
});
