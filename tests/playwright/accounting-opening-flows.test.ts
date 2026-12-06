/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// Flows 1 to 4 of U8 (docs/design/accounting-ui.md 7.5, 7.7 and "Hạn mức công nợ"; accounting-fields/so-va-thanh-toan.md 7.1, 7.2),
// against the running application:
//   1  Opening balances, Bán, 3 rows: one typed, two pasted from the clipboard (one without a party). "Tạo hoá đơn" makes 2 invoices
//      and leaves the refused row with its reason; the row is fixed and made; an invoice opens as a drawer and still owes right.
//   2  Opening balances, Mua: the supplier invoice date column; changing to Bán with rows in the table asks, "Giữ nguyên" keeps
//      the table whole.
//   3  Closing date: the books closed up to 31/10/2026 (the answer of `GET /api/accounting/controls` is stubbed by the browser, the
//      dev books have no closing date): a new invoice with a date before it says so at the date field, for a person without the
//      role and for one with it.
//   4  A receipt: "Tiền vào tài khoản" offers only cash and bank accounts, the customer's account only receivable ones.
// Each flow runs at 1440 with the mouse and at 390 with touch, in the light and the dark scheme. Everything the flows make is
// marked "[e2e]" (the invoice number goes into `remarks`) and cancelled at the end. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [PROFILE=…] pnpm exec playwright test
// tests/playwright/accounting-opening-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const only = process.env.PROFILE;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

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

interface Made {
  readonly type: string;
  readonly id: string;
}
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
async function recordOf(
  page: Page,
  { type, id }: Made,
): Promise<Record<string, unknown>> {
  const response = await page.request.get(
    `${applicationUrl}/api/documents/${type}/records/${id}`,
  );
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

const profiles = [
  {
    name: '1024 mouse light',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '768 touch light',
    viewport: { width: 768, height: 1024 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '1440 mouse light',
    viewport: { width: 1440, height: 1100 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1440 mouse dark',
    viewport: { width: 1440, height: 1100 },
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '390 touch light',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '390 touch dark',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'dark' as const,
  },
];

const E2E_MARK = '[e2e]';
const stamp = String(Date.now()).slice(-7);
const CUSTOMER = /Hưng Thịnh/u;
const SECOND_CUSTOMER = 'Công ty TNHH Siêu thị Mini Đà Thành';
const SUPPLIER = /Hồng Hà/u;

const opening = () => `${applicationUrl}/accounting/opening-invoices`;
// R2-D: the cells are named "Khách hàng 1", the rows are `DocLines` rows (`data-doc-row`), the main button is the bar's.
const rowCell = (page: Page, label: string, line: number): Locator =>
  page.getByLabel(`${label} ${line}`, { exact: true }).first();
const comboCell = (page: Page, label: string, line: number): Locator =>
  page.getByRole('combobox', { name: `${label} ${line}`, exact: true }).first();
const makeButton = (page: Page): Locator =>
  page.locator('[data-slot=doc-bar-primary]');
const rows = (page: Page): Locator => page.locator('[data-doc-row]');
const kind = (page: Page, name: 'Bán' | 'Mua'): Locator =>
  page.getByRole('radio', { name: new RegExp(`^${name}`, 'u') });

/** Picks the option of a picker that is already open, once the list has loaded. */
async function takeOption(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole('option', { name }).first().click({ timeout: 20_000 });
}
async function pickIn(
  page: Page,
  combo: Locator,
  name: string | RegExp,
): Promise<void> {
  await combo.click();
  // The list is paged: the record is found by its name, as a person types it.
  // On a phone the list is a sheet whose search box takes no focus by itself; with the mouse the typing lands in the list.
  const text = typeof name === 'string' ? name : name.source;
  await page.waitForTimeout(600); // the list mounts and takes focus a moment after the click
  const search = page.getByPlaceholder('Gõ mã hoặc tên');
  if (await search.isVisible().catch(() => false)) await search.fill(text);
  else await page.keyboard.type(text);
  await page.waitForTimeout(1000);
  await takeOption(page, name);
  await page.waitForTimeout(400);
}
async function typeAmount(
  page: Page,
  input: Locator,
  value: string,
): Promise<void> {
  await input.fill(value);
  await input.blur();
  await page.waitForTimeout(300);
}

/** Pastes `text` into the paste dialog from the real clipboard (the way a person does), and falls back to typing it. */
async function pasteRows(page: Page, text: string): Promise<void> {
  await page.locator('[data-action=paste-rows]').click();
  const box = page.getByLabel('Nội dung đã sao chép');
  await expect(box).toBeVisible();
  await box.focus();
  let pasted: boolean;
  try {
    await page.evaluate(
      async (value) => navigator.clipboard.writeText(value),
      text,
    );
    await page.keyboard.press('Control+V');
    pasted = (await box.inputValue()).length > 0;
  } catch {
    pasted = false;
  }
  if (!pasted) await box.fill(text);
}

const idsOfLinks = async (page: Page): Promise<string[]> =>
  (
    await page
      .locator('[data-slot=created-link]')
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute('href') ?? ''),
      )
  ).map((href) => href.split('/').pop() ?? '');

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`opening ${profile.name}`, () => {
    test.describe.configure({ mode: 'serial' });
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({ path: `${shots}/${slug}-${name}.png` });
    };
    const made: Made[] = [];

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });
    test.afterAll(async ({ browser }) => {
      const page = await browser.newPage();
      await signIn(page);
      for (const item of [...made].reverse()) await undo(page, item);
      await page.close();
    });

    test('flow 1: sales opening balances, one typed and two pasted, a row without a customer turns the bar red and is fixed', async ({
      page,
    }) => {
      const numbers = [1, 2, 3].map((n) => `${E2E_MARK} OB-${stamp}-${n}`);
      await page.goto(opening());
      await expect(
        page.getByRole('heading', { name: 'Công nợ đầu kỳ' }),
      ).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      // The empty table: the main button is not grey, it says what to do.
      await expect(makeButton(page)).toBeEnabled();
      await expect(makeButton(page)).toContainText('Thêm dòng');
      await shot(page, 'flow1-open');

      // Row 1 by hand.
      await pickIn(page, comboCell(page, 'Khách hàng', 1), CUSTOMER);
      await typeAmount(page, rowCell(page, 'Số hoá đơn', 1), numbers[0]!);
      await typeAmount(page, rowCell(page, 'Số còn nợ', 1), '1500000');

      // Rows 2 and 3 pasted from the clipboard; row 3 has no customer.
      await pasteRows(
        page,
        [
          `${SECOND_CUSTOMER}\t${numbers[1]}\t01/01/2026\t31/01/2026\t2.000.000`,
          `\t${numbers[2]}\t01/01/2026\t31/01/2026\t3.000.000`,
        ].join('\n'),
      );
      await expect(page.locator('[data-slot=paste-read]')).toContainText(
        'Đọc được 2 dòng',
      );
      await shot(page, 'flow1-paste');
      await page.getByRole('button', { name: /Thêm 2 dòng vào bảng/u }).click();
      await expect(page.locator('[data-slot=opening-summary]')).toContainText(
        '2 dòng đủ, tổng',
      );
      await expect(rows(page)).toHaveCount(3);
      await shot(page, 'flow1-three-rows');

      // Make them: nothing is made while a row lacks the customer; the bar turns red and says which row and what.
      await makeButton(page).click();
      const missing = page.locator('[data-slot=opening-bar-missing]');
      await expect(missing).toContainText('Dòng 3 thiếu khách hàng');
      await expect(
        page.locator('[data-slot=opening-foot] [data-slot=doc-bar]'),
      ).toHaveClass(/border-destructive/u);
      await expect(makeButton(page)).toBeEnabled();
      await expect(page.locator('[data-slot=opening-created]')).toHaveCount(0);
      await shot(page, 'flow1-red');

      // Fix the row (the bar's link goes to its customer cell) and make all three.
      await missing.click();
      await pickIn(page, comboCell(page, 'Khách hàng', 3), CUSTOMER);
      await expect(missing).toHaveCount(0);
      await expect(makeButton(page)).toContainText('Tạo 3 hoá đơn');
      await makeButton(page).click();
      await expect(page.locator('[data-slot=opening-created]')).toContainText(
        'Đã tạo 3 hoá đơn',
        { timeout: 30_000 },
      );
      await expect(page.locator('[data-slot=opening-failed]')).toHaveCount(0);
      for (const id of await idsOfLinks(page))
        made.push({ type: 'salesInvoice', id });
      expect(made.length).toBe(3);
      await shot(page, 'flow1-done');
      // The gear never stands on a heading: the last heading of the created table ends clear of the gear and its 8px backing,
      // and no heading text is cut by its own cell.
      const heads = await page.evaluate(() => {
        const table = document.querySelector('[data-slot=opening-created]');
        const gear = table
          ?.querySelector('[data-slot=data-table-settings]')
          ?.getBoundingClientRect();
        return [...(table?.querySelectorAll('th[data-column]') ?? [])].map(
          (cell) => {
            const label = cell.querySelector<HTMLElement>(
              '[data-slot=data-table-sort], [data-slot=data-table-heading]',
            );
            const box = label?.getBoundingClientRect();
            return {
              column: (cell as HTMLElement).dataset.column,
              cellWidth: Math.round(cell.getBoundingClientRect().width),
              labelRight: box ? Math.round(box.right) : 0,
              labelCut: label ? label.scrollWidth - label.clientWidth : 0,
              gearLeft: gear ? Math.round(gear.left - 8) : 0,
            };
          },
        );
      });
      console.log(`HEADS ${JSON.stringify(heads)}`);
      const lastHead = heads[heads.length - 1]!;
      expect(lastHead.labelCut).toBeLessThanOrEqual(1);
      expect(lastHead.labelRight).toBeLessThanOrEqual(lastHead.gearLeft);

      // One invoice opens in a drawer and owes what the row said.
      const last = page.locator('[data-slot=created-link]').last();
      await last.click();
      await expect(page).toHaveURL(/opening-invoices\/sales-invoices\//u);
      await expect(page.locator('[role=dialog]').first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        page
          .locator('[role=dialog]')
          .getByText(/Chưa trả|Quá hạn/u)
          .first(),
      ).toBeVisible({ timeout: 15_000 });
      await shot(page, 'flow1-drawer');
      const record = await recordOf(page, made[2]!);
      expect(Number(record.outstandingAmount)).toBe(3_000_000);
      expect(record.isOpening).toBe(true);
      expect(String(record.remarks)).toContain(E2E_MARK);
    });

    test('flow 2: purchase opening balances, the supplier invoice date, and a type change asks first', async ({
      page,
    }) => {
      await page.goto(opening());
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await kind(page, 'Mua').click();
      const number = `${E2E_MARK} OB-${stamp}-P`;
      await pickIn(page, comboCell(page, 'Nhà cung cấp', 1), SUPPLIER);
      await typeAmount(page, rowCell(page, 'Số hoá đơn', 1), number);
      await typeAmount(page, rowCell(page, 'Số còn nợ', 1), '2500000');
      // On a phone the line is a card and the less used cells sit under "Mở chi tiết dòng", a modal sheet: the card's own cells come first.
      const details = page
        .getByRole('button', { name: /Mở chi tiết dòng/u })
        .first();
      const sheet = await details.isVisible().catch(() => false);
      if (sheet) await details.click();
      await expect(
        page.getByText('Ngày hoá đơn nhà cung cấp').first(),
      ).toBeVisible();
      await page
        .getByRole('button', {
          name: /^Ngày hoá đơn nhà cung cấp 1/u,
        })
        .first()
        .click();
      await page
        .locator('[data-today="true"] button, .rdp-today button')
        .first()
        .click();
      // The sheet keeps the bar behind it: close it, as a person does, before pressing the bar's button.
      if (sheet) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
      }
      await shot(page, 'flow2-purchase');
      await makeButton(page).click();
      await expect(page.locator('[data-slot=opening-created]')).toContainText(
        'Đã tạo 1 hoá đơn',
        { timeout: 30_000 },
      );
      const [id] = await idsOfLinks(page);
      made.push({ type: 'purchaseInvoice', id: id! });
      const record = await recordOf(page, made.at(-1)!);
      expect(record.billDate).toBeTruthy();
      expect(Number(record.outstandingAmount)).toBe(2_500_000);

      // A row typed in, then the type changes: the box asks, Cancel keeps the table whole.
      await typeAmount(page, rowCell(page, 'Số còn nợ', 1), '1000');
      await kind(page, 'Bán').click();
      await page.waitForTimeout(600);
      await shot(page, 'flow2-after-click');
      const ask = page
        .locator('[role=dialog],[role=alertdialog]')
        .filter({ hasText: 'Đổi sang hoá đơn Bán?' });
      await expect(ask).toBeVisible();
      await shot(page, 'flow2-ask');
      await ask.getByRole('button', { name: 'Giữ nguyên' }).click();
      await expect(ask).toHaveCount(0);
      await expect(rowCell(page, 'Số còn nợ', 1)).toHaveValue(/1.000/u);
      await expect(kind(page, 'Mua')).toHaveAttribute('aria-checked', 'true');

      // Confirming clears the table and switches.
      await kind(page, 'Bán').click();
      await ask.getByRole('button', { name: 'Xoá bảng và đổi loại' }).click();
      await expect(kind(page, 'Bán')).toHaveAttribute('aria-checked', 'true');
      await expect(rowCell(page, 'Số còn nợ', 1)).toHaveValue('');
    });

    for (const allowed of [false, true]) {
      test(`flow 3: a date inside the closed period says so (${allowed ? 'role allowed' : 'no role'})`, async ({
        page,
      }) => {
        await page.route('**/api/accounting/controls', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              data: {
                frozenTillDate: '2026-10-31',
                mayWriteFrozen: allowed,
                isCreditController: false,
              },
            }),
          }),
        );
        await page.goto(`${applicationUrl}/sales/sales-invoices/new`);
        const date = page.locator('[data-doc-field=postingDate]').first();
        await expect(date).toBeVisible({ timeout: 20_000 });
        // Today is after the closing day: nothing is said yet.
        await expect(page.locator('[data-slot=frozen-date-note]')).toHaveCount(
          0,
        );
        // The posting date is locked until the padlock ("Sửa ngày giờ hạch toán") is pressed, as for any person who may back-date.
        await date
          .getByRole('button', { name: 'Sửa ngày giờ hạch toán' })
          .click();
        // The relock padlock lies over the end of the day box and, on a phone, the sticky heading over its top: the day box is
        // opened from the keyboard, which needs neither.
        const day = date
          .getByRole('button', { name: /^Ngày hạch toán/u })
          .first();
        await day.focus();
        await page.keyboard.press('Enter');
        const typed = page
          .getByRole('textbox', { name: 'Ngày hạch toán' })
          .last();
        await typed.fill('15/10/2026');
        await typed.press('Enter');
        await page.waitForTimeout(500);
        const note = page.locator('[data-slot=frozen-date-note]');
        await expect(note).toBeVisible();
        await expect(note).toContainText('Kỳ đã khoá sổ đến 31/10/2026');
        await expect(note).toContainText(
          allowed ? 'Bạn có vai trò được phép' : 'chưa duyệt (ghi sổ) được',
        );
        await shot(page, `flow3-${allowed ? 'allowed' : 'blocked'}`);
      });
    }

    test('flow 4: a receipt offers only cash and bank accounts, and receivable accounts for the customer', async ({
      page,
    }) => {
      const accountsResponse = await page.request.get(
        `${applicationUrl}/api/documents/account/records?limit=200`,
      );
      const accounts = (
        (await accountsResponse.json()) as {
          data: { items: Record<string, unknown>[] };
        }
      ).data.items;
      const named = (types: string[]) =>
        accounts
          .filter((item) => types.includes(String(item.accountType)))
          .map((item) => String(item.name));
      const money = named(['cash', 'bank']);
      const receivable = named(['receivable']);
      const other = accounts
        .filter(
          (item) =>
            !['cash', 'bank', 'receivable'].includes(
              String(item.accountType),
            ) && !item.isGroup,
        )
        .map((item) => String(item.name));
      expect(money.length).toBeGreaterThan(0);
      expect(receivable.length).toBeGreaterThan(0);
      expect(other.length).toBeGreaterThan(0);

      await page.goto(`${applicationUrl}/accounting/payment-entries/new`);
      const drawerBox = page.locator('[role=dialog]').first();
      await expect(drawerBox).toBeVisible({ timeout: 20_000 });
      await drawerBox.locator('[data-doc-field=party]').first().waitFor();
      await shot(page, 'flow4-form');
      const optionNames = async (field: string): Promise<string[]> => {
        await drawerBox
          .locator(`[data-doc-field=${field}]`)
          .getByRole('combobox')
          .click();
        await page.getByRole('option').first().waitFor({ timeout: 20_000 });
        const texts = (await page.getByRole('option').allInnerTexts()).filter(
          (text) => !text.startsWith('Tạo '),
        );
        await shot(page, `flow4-${field}`);
        await page.keyboard.press('Escape');
        return texts;
      };
      const into = await optionNames('paidTo');
      expect(into.length).toBeGreaterThan(0);
      for (const text of into) {
        expect(
          money.some((name) => text.includes(name)),
          `"${text}" is cash or bank`,
        ).toBe(true);
        expect(
          other.some((name) => text.includes(name) && !money.includes(name)),
        ).toBe(false);
      }
      // The customer's own account: the party must be chosen for the field to show; a receipt shows it once a party is picked.
      await pickIn(
        page,
        drawerBox.locator('[data-doc-field=party]').getByRole('combobox'),
        CUSTOMER,
      );
      await page.waitForTimeout(1500);
      // The customer's own account sits in the "Kế toán" fold of the form once a party is picked.
      const fold = drawerBox.getByRole('button', { name: /^Mở Kế toán/u });
      if (await fold.isVisible().catch(() => false)) await fold.click();
      const from = await optionNames('paidFrom');
      expect(from.length).toBeGreaterThan(0);
      for (const text of from)
        expect(
          receivable.some((name) => text.includes(name)),
          `"${text}" is receivable`,
        ).toBe(true);
    });
  });
}
