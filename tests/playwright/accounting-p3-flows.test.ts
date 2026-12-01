/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// P3 patches of the accounting screens, against the running application (each step is shot into SHOTS_DIR when set):
//   1  A statement answers 409 prepared (faked with page.route): its box says it is a background report; "Tạo báo cáo mới" makes a
//      run that "Lần chạy báo cáo" shows done; the run is deleted at the end.
//   2  "Phiếu nhắc nợ" at 390 by touch: "Lấy khoản quá hạn" lists the overdue invoice of an [e2e] customer, it is taken, its row shows.
//      The customer, the invoice and the dunning type are made here and put away at the end.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-p3-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.setTimeout(150_000);

const origin = () => new URL(applicationUrl!).origin;
const headers = () => ({
  origin: origin(),
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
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
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}
async function runIds(page: Page): Promise<string[]> {
  const response = await page.request.get(
    `${applicationUrl}/api/accounting/financial/runs?limit=100`,
    {
      headers: { origin: origin() },
    },
  );
  return ((await response.json()) as { data: { id: string }[] }).data.map(
    (row) => row.id,
  );
}

for (const width of [1440, 390]) {
  test(`background-report box of a prepared statement queues a run (${width})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 1000 },
      hasTouch: width === 390,
      isMobile: width === 390,
    });
    const page = await context.newPage();
    await signIn(page);
    const before = new Set(await runIds(page));
    try {
      await page.route(
        (url) => /\/api\/accounting\/financial\/(?!.*runs)/u.test(url.pathname),
        async (route) => {
          await route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                reason: 'ACCOUNTING_REPORT_PREPARED',
                message: 'prepared',
                status: 'FAILED_PRECONDITION',
              },
            }),
          });
        },
      );
      await page.goto(`${applicationUrl}/accounting/reports/tt99-b01`);
      const box = page.locator('[data-slot=report-prepared]');
      await expect(box).toBeVisible({ timeout: 60_000 });
      await shot(page, `p3-prepared-${width}-box`);
      const button = box.getByRole('button', { name: 'Tạo báo cáo mới' });
      if (width === 390)
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await (width === 390 ? button.tap() : button.click());
      // The run is queued: the toast says so and the button is spent (a second press would be the same run). "Mở" is always in the box (the list of runs, as ERPNext's Prepared Report list).
      await expect(page.getByText('Đã xếp hàng chạy nền').first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(button).toBeDisabled();
      await expect(
        box
          .getByRole('button', { name: 'Mở', exact: true })
          .or(box.getByRole('link', { name: 'Mở', exact: true })),
      ).toBeVisible();
      await shot(page, `p3-prepared-${width}-queued`);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.goto(`${applicationUrl}/accounting/reports/report-runs`);
      await expect(page.getByText('Xong').first()).toBeVisible({
        timeout: 90_000,
      });
      await shot(page, `p3-prepared-${width}-runs`);
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      for (const id of (await runIds(page)).filter((run) => !before.has(run))) {
        await page.request.delete(
          `${applicationUrl}/api/accounting/financial/runs/${id}`,
          { headers: headers() },
        );
      }
      await context.close();
    }
  });
}

type Row = Record<string, any>;
const writeHeaders = () => ({
  ...headers(),
  'content-type': 'application/json',
});
async function write(
  page: Page,
  method: 'post' | 'put',
  path: string,
  data: unknown,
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

test('Phiếu nhắc nợ at 390 by touch fetches the overdue invoice of an [e2e] customer', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const made: { type: string; id: string }[] = [];
  const stamp = Date.now();
  const customerName = `[e2e] Khách nhắc nợ P3 ${stamp}`;
  try {
    await signIn(page);
    const customer = (
      await write(page, 'post', 'documents/customer/records', {
        values: { name: customerName, customerType: 'company' },
      })
    ).id as string;
    made.push({ type: 'customer', id: customer });
    // An item that is not a fixed asset: a sale of an asset item asks for the asset (asset.py:415).
    const items = await page.request.get(
      `${applicationUrl}/api/documents/item/records?limit=100`,
    );
    const item = (
      (await items.json()) as { data: { items: Row[] } }
    ).data.items.find((row) => !row.isFixedAsset && row.active !== false)!.id;
    const invoice = (
      await write(page, 'post', 'documents/salesInvoice/records', {
        values: {
          postingDate: '2026-09-01',
          dueDate: '2026-10-15',
          customer,
          remarks: '[e2e] p3 dunning',
        },
        lines: {
          items: [{ values: { itemCode: item, qty: 1, rate: 2_000_000 } }],
        },
      })
    ).id as string;
    made.push({ type: 'salesInvoice', id: invoice });
    await write(
      page,
      'post',
      `documents/salesInvoice/records/${invoice}/transitions/submit`,
      {},
    );

    await page.goto(`${applicationUrl}/accounting/dunnings/new`);
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    await shot(page, 'p3-dunning-390-1-new');
    await dialog
      .getByText(/Chọn khách hàng/u)
      .first()
      .tap();
    await page.getByPlaceholder(/Gõ mã hoặc tên/u).fill(customerName);
    await shot(page, 'p3-dunning-390-2-picker');
    await page.getByRole('option', { name: customerName }).first().tap();
    const fetch = dialog.locator('[data-action=fetch-overdue]');
    await expect(fetch).toBeEnabled({ timeout: 20_000 });
    expect((await fetch.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await fetch.tap();
    const list = page.getByRole('dialog').last();
    await expect(list.getByText('15/10/2026')).toBeVisible({ timeout: 30_000 });
    await shot(page, 'p3-dunning-390-3-overdue-list');
    await list.getByRole('checkbox').first().tap();
    const take = list.getByRole('button', { name: 'Đưa vào phiếu' });
    expect((await take.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await take.tap();
    await expect(dialog.getByRole('link', { name: /HDB-/u })).toBeVisible({
      timeout: 30_000,
    });
    await shot(page, 'p3-dunning-390-4-taken');
    const width = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(width, 'no sideways scroll').toBeLessThanOrEqual(0);
  } finally {
    for (const item of made.reverse()) {
      const base = `${applicationUrl}/api/documents/${item.type}/records/${item.id}`;
      if (item.type === 'customer')
        await page.request.put(`${base}/active`, {
          data: { active: false },
          headers: writeHeaders(),
        });
      else
        await page.request.post(`${base}/transitions/cancel`, {
          data: { reason: '[e2e] p3 cleanup' },
          headers: writeHeaders(),
        });
    }
    await context.close();
  }
});
