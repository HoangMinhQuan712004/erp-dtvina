/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// Imported goods on the purchase invoice (docs/design/nhap-khau.md), example A, against the running application, at the
// four widths: the draft with the switch, the declaration and the import taxes; saved; approved; the ledger; the VAT payment
// date filled after approval. The supplier and the two items are made through the API when they are missing; every invoice a
// run makes carries "[e2e]" and is cancelled (or deleted while a draft) at the end. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-import-purchase-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
const expect = baseExpect.configure({ timeout: 20_000 });

const SUPPLIER = '[e2e] Shanghai Pump Co., Ltd';
const PUMP = '[e2e] Máy bơm ly tâm CP-80';
const SEALS = '[e2e] Bộ phớt và vòng bi thay thế';
const PAYABLE_USD = '[e2e] Phải trả người bán USD';

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
interface Found {
  readonly id: string;
  readonly name?: string;
  readonly code?: string;
  readonly accountNumber?: string;
  readonly uom?: string;
  readonly itemGroup?: string;
}
async function records(page: Page, type: string, q: string): Promise<Found[]> {
  const response = await page.request.get(
    `${applicationUrl}/api/documents/${type}/records?q=${encodeURIComponent(q)}`,
  );
  return ((await response.json()) as { data: { items: Found[] } }).data.items;
}
async function ensure(
  page: Page,
  type: string,
  name: string,
  body: Record<string, unknown>,
): Promise<void> {
  if ((await records(page, type, name)).some((item) => item.name === name))
    return;
  const response = await page.request.post(
    `${applicationUrl}/api/documents/${type}/records`,
    { data: body, headers: writeHeaders() },
  );
  expect(response.status(), await response.text()).toBeLessThan(300);
}
async function seed(page: Page): Promise<void> {
  await ensure(page, 'supplier', SUPPLIER, {
    values: { name: SUPPLIER, supplierType: 'company' },
  });
  const [like] = await records(page, 'item', 'SMOKE-001');
  const goods = (await records(page, 'account', '156')).find(
    (item) => item.accountNumber === '156',
  );
  // A foreign currency invoice is owed on a payable account in that currency, beside 331.
  const payable = (await records(page, 'account', '331')).find(
    (item) => item.accountNumber === '331',
  );
  const detail = (await (
    await page.request.get(
      `${applicationUrl}/api/documents/account/records/${payable?.id}`,
    )
  ).json()) as { data: Record<string, unknown> };
  if (
    !(await records(page, 'account', '331993')).some(
      (item) => item.accountNumber === '331993',
    )
  )
    await ensure(page, 'account', PAYABLE_USD, {
      values: {
        name: PAYABLE_USD,
        accountNumber: '331993',
        parentAccount: detail.data.parentAccount,
        accountCurrency: 'USD',
        accountType: 'payable',
        rootType: detail.data.rootType,
        reportType: detail.data.reportType,
        isGroup: false,
      },
    });
  for (const [name, code] of [
    [PUMP, '[e2e]CP-80'],
    [SEALS, '[e2e]PHOT-01'],
  ] as const)
    await ensure(page, 'item', name, {
      code,
      values: {
        name,
        uom: like?.uom,
        itemGroup: like?.itemGroup,
        itemType: 'goods',
      },
      lines: { itemDefaults: [{ values: { expenseAccount: goods?.id } }] },
    });
}

const made: string[] = [];
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const id of [...made].reverse()) {
    const base = `${applicationUrl}/api/documents/purchaseInvoice/records/${id}`;
    const response = await page.request.get(`${base}/process`);
    if (response.status() !== 200) continue;
    const { status } = ((await response.json()) as { data: { status: string } })
      .data;
    if (status === 'approved')
      await page.request.post(`${base}/cancel`, {
        data: { reason: 'test cleanup' },
        headers: writeHeaders(),
      });
    else if (status === 'draft')
      await page.request.delete(base, { headers: writeHeaders() });
  }
  await page.close();
});

const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({ has: page.locator('[data-slot=document-frame]') })
    .first();
const shot = async (page: Page, name: string) => {
  if (!shots) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${name}.png` });
};
const field = (page: Page, name: string): Locator =>
  drawer(page).locator(`[data-doc-field="${name}"]`).first();
async function fill(input: Locator, value: string): Promise<void> {
  await input.scrollIntoViewIfNeeded();
  await input.fill(value);
  await input.press('Tab');
}
/** A date picker: the button opens the calendar, whose box takes the day typed. */
async function pickDay(page: Page, trigger: Locator, day: string) {
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const box = page.locator('[data-slot=popover-content] input').first();
  await box.fill(day);
  await box.press('Enter');
  await page.waitForTimeout(300);
}

async function addItem(page: Page, index: number, name: string) {
  const rows = drawer(page)
    .locator('[data-slot=doc-lines]')
    .first()
    .locator('[data-doc-row]');
  if ((await rows.count()) <= index)
    await drawer(page)
      .getByRole('button', { name: 'Thêm dòng hàng' })
      .first()
      .click();
  await rows.nth(index).getByRole('combobox').first().click();
  await page.getByPlaceholder('Gõ mã hoặc tên').fill(name);
  await page.getByRole('option', { name }).first().click();
  await page.waitForTimeout(1500);
  return rows.nth(index);
}

for (const [width, height] of [
  [1440, 1000],
  [1024, 800],
  [768, 1024],
  [390, 844],
] as const) {
  test.describe(`${width}`, () => {
    test.use({
      viewport: { width, height },
      hasTouch: width < 1100,
      isMobile: width < 500,
    });

    test(`an invoice of imported goods: entered, approved, the VAT payment filled (${width})`, async ({
      page,
    }) => {
      await signIn(page);
      await seed(page);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${applicationUrl}/purchasing/purchase-invoices`);
      await page
        .getByRole('button', { name: 'Nhập hoá đơn mua' })
        .first()
        // The development server compiles the page on its first visit.
        .click({ timeout: 90_000 });
      await expect(drawer(page)).toBeVisible();

      await drawer(page).getByText('Chọn nhà cung cấp').first().click();
      await page.getByPlaceholder('Gõ mã hoặc tên').fill(SUPPLIER);
      await page.getByRole('option', { name: SUPPLIER }).first().click();
      await page.waitForTimeout(1500);

      await drawer(page)
        .getByRole('switch', { name: 'Hàng nhập khẩu' })
        .click();
      await field(page, 'currency').getByRole('combobox').first().click();
      await page.getByRole('option', { name: /USD/u }).first().click();
      await page.waitForTimeout(1500);
      await fill(field(page, 'conversionRate').locator('input'), '26300');

      for (const [index, name, qty, rate] of [
        [0, PUMP, '10', '800'],
        [1, SEALS, '200', '10'],
      ] as const) {
        const row = await addItem(page, index, name);
        await fill(row.getByRole('textbox', { name: /Số lượng/u }), qty);
        await fill(row.getByRole('textbox', { name: /Đơn giá/u }), rate);
      }

      await field(page, 'creditTo').scrollIntoViewIfNeeded();
      await field(page, 'creditTo').getByRole('combobox').first().click();
      await page.getByPlaceholder(/Gõ/u).last().fill('331993');
      await page
        .getByRole('option', { name: /331993/u })
        .first()
        .click();
      await page.waitForTimeout(500);

      await fill(
        field(page, 'customsDeclarationNo').locator('input'),
        '106523418840',
      );
      await pickDay(
        page,
        field(page, 'customsDeclarationDate').locator('button').first(),
        '09/12/2026',
      );
      await fill(field(page, 'customsExchangeRate').locator('input'), '26150');
      const table = drawer(page).locator('[data-slot=import-taxes]');
      for (const line of [1, 2])
        await fill(
          table.getByRole('textbox', {
            name: `Thuế suất nhập khẩu ${line}`,
          }),
          '10',
        );

      const state = drawer(page).locator('[data-slot=state-taxes]');
      await expect(state).toContainText('26.150.000');
      await expect(state).toContainText('28.765.000');
      await expect(state).toContainText('54.915.000');
      await expect(
        drawer(page)
          .locator('[data-doc-field=goodsCost], [data-total=goodsCost]')
          .first(),
      ).toHaveText('289.150.000');
      await table.scrollIntoViewIfNeeded();
      await shot(page, `a-lap-${width}`);
      // Every column of the table is inside it: nothing is cut at the right edge.
      expect(
        await table
          .locator('[data-slot=doc-lines]')
          .evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
      await state.scrollIntoViewIfNeeded();
      await shot(page, `a-lap-tien-${width}`);
      await field(page, 'remarks')
        .locator('textarea')
        .fill(`[e2e] nhập khẩu ví dụ A ${width}`);

      await drawer(page)
        .getByRole('button', { name: /Lưu hoá đơn/u })
        .last()
        .click();
      await expect(page).toHaveURL(/purchase-invoices\/[0-9a-f-]{36}/u);
      made.push(new URL(page.url()).pathname.split('/').filter(Boolean).pop()!);
      await expect(
        page.getByRole('button', { name: /Lưu hoá đơn/u }),
      ).toHaveCount(0);
      await drawer(page).getByRole('button', { name: 'Xác nhận' }).click();
      await page
        .getByRole('dialog')
        .last()
        .getByRole('button', { name: 'Duyệt', exact: true })
        .click();
      await expect(drawer(page).getByText('Chưa trả').first()).toBeVisible();
      await page.waitForTimeout(1500);
      await shot(page, `a-duyet-${width}`);

      await page.getByRole('tab', { name: /Sổ cái|Bút toán/u }).click();
      for (const figure of ['263.000.000', '33312', '28.765.000'])
        await expect(drawer(page)).toContainText(figure);
      await shot(page, `a-so-cai-${width}`);
      await page.getByRole('tab', { name: /Hàng hoá|Dòng hàng/u }).click();

      const paid = field(page, 'importVatPaidDate');
      await paid.scrollIntoViewIfNeeded();
      await shot(page, `a-chua-nop-${width}`);
      await paid.locator('button').first().click();
      await pickDay(
        page,
        field(page, 'importVatPaidDate').locator('button').first(),
        '10/12/2026',
      );
      const receipt = field(page, 'importTaxReceiptNo');
      await receipt.locator('button').first().click();
      await receipt.locator('input, textarea').first().fill('0012345');
      await receipt.locator('input, textarea').first().press('Tab');
      await drawer(page)
        .getByRole('button', { name: 'Cập nhật' })
        .last()
        .click();
      await expect(
        drawer(page).locator('[data-slot=import-unpaid]'),
      ).toHaveCount(0);
      await page.waitForTimeout(1000);
      await shot(page, `a-da-nop-${width}`);
      expect(errors).toEqual([]);
    });

    test(`typing in the import taxes, a row's other taxes, and the switch off asks first (${width})`, async ({
      page,
    }) => {
      await signIn(page);
      await seed(page);
      await page.goto(`${applicationUrl}/purchasing/purchase-invoices/new`);
      await expect(drawer(page)).toBeVisible({ timeout: 90_000 });
      // An ordinary invoice shows nothing of the import.
      await expect(
        drawer(page).getByRole('switch', { name: 'Hàng nhập khẩu' }),
      ).toBeVisible();
      await expect(drawer(page).locator('[data-slot=state-taxes]')).toHaveCount(
        0,
      );
      await expect(
        drawer(page).locator('[data-slot=customs-fields]'),
      ).toHaveCount(0);
      await shot(page, `e-hoa-don-thuong-${width}`);

      const toggle = drawer(page).getByRole('switch', {
        name: 'Hàng nhập khẩu',
      });
      await toggle.click();
      const row = await addItem(page, 0, PUMP);
      await fill(row.getByRole('textbox', { name: /Số lượng/u }), '10');
      await fill(row.getByRole('textbox', { name: /Đơn giá/u }), '8000000');
      const table = drawer(page).locator('[data-slot=import-taxes]');
      const value = table.getByRole('textbox', { name: /Trị giá tính thuế/u });
      await value.scrollIntoViewIfNeeded();
      await value.click();
      await value.press('ControlOrMeta+a');
      // From the key to the frame that shows it.
      await page.evaluate(() => {
        const times: number[] = [];
        (window as unknown as { typed: number[] }).typed = times;
        document.addEventListener(
          'keydown',
          (event) =>
            requestAnimationFrame(() =>
              setTimeout(() => times.push(performance.now() - event.timeStamp)),
            ),
          true,
        );
      });
      await value.pressSequentially('123456789', { delay: 120 });
      await page.waitForTimeout(500);
      const times = (
        await page.evaluate(
          () => (window as unknown as { typed: number[] }).typed,
        )
      ).sort((a, b) => a - b);
      const median = times[Math.floor(times.length / 2)] ?? Infinity;
      console.log(
        `typing ${width}: median ${Math.round(median)} ms, worst ${Math.round(times.at(-1) ?? 0)} ms`,
      );
      expect(median).toBeLessThan(100);
      await value.press('Tab');

      await table
        .locator('[data-doc-row]')
        .first()
        .getByRole('button')
        .first()
        .click();
      const excise = page.getByRole('textbox', {
        name: /Thuế suất tiêu thụ đặc biệt/u,
      });
      await fill(excise.last(), '50');
      await shot(page, `d-chi-tiet-dong-${width}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      await expect(
        drawer(page).locator('[data-slot=state-taxes]'),
      ).toContainText('Thuế tiêu thụ đặc biệt');

      await toggle.scrollIntoViewIfNeeded();
      await toggle.click();
      const ask = page.getByRole('alertdialog');
      await expect(ask).toBeVisible();
      await shot(page, `e-tat-cong-tac-${width}`);
      await ask.getByRole('button').first().click();
      await expect(toggle).toBeChecked();
      await toggle.click();
      await page.getByRole('alertdialog').getByRole('button').last().click();
      await expect(toggle).not.toBeChecked();
      await expect(drawer(page).locator('[data-slot=state-taxes]')).toHaveCount(
        0,
      );
    });
  });
}
