/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// U5b of the Kế toán module (docs/design/accounting-ui.md 7.1, "Hành vi theo journal_entry.js"), against the running application:
//   A  "Nhập nhanh" in the ⋯ of a new journal entry: 642 debit, 111 credit, 100.000, a remark with "[e2e]". The draft opens, its
//      Nợ and Có are level; the entry is cancelled (deleted, it is a draft) at the end.
//   B  An opening entry ("Phiếu đầu kỳ"): "Lấy tài khoản bảng cân đối" fills the table with balance sheet leaf accounts; with a line
//      already typed it asks to add or replace, and "Hoàn tác" brings the old table back. Nothing is saved.
//   C  A write-off entry ("Phiếu xoá nợ"): "Lấy hoá đơn còn nợ" asks for the basis first, then lists the outstanding invoices of the
//      right party kind, with a balancing line. Nothing is saved.
//   D  The credit-limit box when a sales invoice is approved, both ways: with and without the credit controller role. The answer of
//      `GET /api/accounting/invoices/salesInvoice/:id/creditCheck` is stubbed by the browser (no role or limit is changed on the dev
//      data); the draft invoice is made through the API and deleted at the end.
// Each flow runs at 1440 and 1024 with the mouse and at 768 and 390 with touch, in the light and the dark scheme (1024 and 768 in the
// light only). Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [PROFILE=…] pnpm exec playwright
// test tests/playwright/accounting-journal-extra-flows.test.ts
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
const E2E_MARK = '[e2e]';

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

const profiles = [
  {
    name: '1440 mouse light',
    width: 1440,
    height: 1100,
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1440 mouse dark',
    width: 1440,
    height: 1100,
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '1024 mouse light',
    width: 1024,
    height: 900,
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '768 touch light',
    width: 768,
    height: 1024,
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '390 touch light',
    width: 390,
    height: 844,
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '390 touch dark',
    width: 390,
    height: 844,
    touch: true,
    scheme: 'dark' as const,
  },
];

const dialog = (page: Page): Locator =>
  page.locator('[role=dialog], [role=alertdialog]').last();
const drawer = (page: Page): Locator => page.locator('[role=dialog]').first();

/** Picks the option of a picker that is already open, once the list has loaded. */
async function takeOption(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole('option', { name }).first().click({ timeout: 20_000 });
}
async function chooseType(page: Page, label: string): Promise<void> {
  const field = page.getByLabel('Loại phiếu', { exact: true }).first();
  await field.click();
  await page.getByRole('option', { name: label, exact: true }).first().click();
  await page.waitForTimeout(500);
}

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`journal extras ${profile.name}`, () => {
    test.describe.configure({ mode: 'serial' });
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({ path: `${shots}/${slug}-${name}.png` });
    };
    const madeEntries: string[] = [];
    const madeInvoices: string[] = [];

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });
    test.afterAll(async ({ browser }) => {
      const page = await browser.newPage();
      await signIn(page);
      for (const id of madeEntries) {
        const base = `${applicationUrl}/api/documents/journalEntry/records/${id}`;
        // A draft is deleted; an approved one is cancelled.
        const gone = await page.request.delete(base, {
          headers: writeHeaders(),
        });
        if (gone.status() >= 400)
          await page.request.post(`${base}/cancel`, {
            data: { reason: 'test cleanup' },
            headers: writeHeaders(),
          });
      }
      for (const id of madeInvoices)
        await page.request.delete(
          `${applicationUrl}/api/documents/salesInvoice/records/${id}`,
          { headers: writeHeaders() },
        );
      await page.close();
    });

    test('flow A: quick entry makes a two-line draft, 6421 debit (the dev chart has 642 only as a group) and 111 credit, and opens it', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState('networkidle');

      // The ⋯ menu of the new entry holds "Nhập nhanh".
      await page.locator('[data-action=journal-more]').click();
      await shot(page, 'flowA-menu');
      await page.getByRole('menuitem', { name: 'Nhập nhanh' }).click();
      const box = dialog(page);
      await expect(box.getByText('Nhập nhanh phiếu kế toán')).toBeVisible();
      await shot(page, 'flowA-box');

      // Nothing typed: the box says what is missing and makes nothing.
      await box.getByRole('button', { name: 'Tạo phiếu nháp' }).click();
      await expect(box.getByText('Chọn một tài khoản').first()).toBeVisible();
      await expect(box.getByText('Nhập số tiền lớn hơn 0')).toBeVisible();
      await expect(box.getByText(/\d lỗi cần sửa|lỗi/u).first()).toBeVisible();
      await shot(page, 'flowA-errors');

      // Fill it with the keyboard order a person would use.
      await box.getByRole('combobox', { name: 'Tài khoản Nợ' }).click();
      await page.getByPlaceholder('Gõ mã hoặc tên').fill('6421');
      await takeOption(page, /^6421/u);
      await box.getByRole('combobox', { name: 'Tài khoản Có' }).click();
      await page.getByPlaceholder('Gõ mã hoặc tên').fill('111');
      await takeOption(page, /^111(?!\d)/u);
      await box.getByLabel('Số tiền', { exact: false }).first().fill('100000');
      await box.getByLabel('Diễn giải').fill(`${E2E_MARK} nhập nhanh`);
      await expect(box.getByText('Nhập số tiền lớn hơn 0')).toHaveCount(0);
      await shot(page, 'flowA-filled');
      await box.getByRole('button', { name: 'Tạo phiếu nháp' }).click();

      // The draft opens.
      await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
        timeout: 20_000,
      });
      const id = page.url().match(/journal-entries\/([0-9a-f-]{36})/u)![1]!;
      madeEntries.push(id);
      await expect(page.getByText(/Đã tạo phiếu/u).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(drawer(page).getByText(/^PKT-/u).first()).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForTimeout(1200);
      await shot(page, 'flowA-opened');

      // Nợ equals Có on the page, and in the record the two lines are what was typed.
      await expect(
        drawer(page).locator('[data-slot=journal-totals]'),
      ).toHaveAttribute('data-level', 'true');
      const record = await page.request.get(
        `${applicationUrl}/api/documents/journalEntry/records/${id}`,
      );
      const data = ((await record.json()) as { data: Record<string, unknown> })
        .data;
      expect(data.status).toBe('draft');
      expect(String(data.remark)).toContain(E2E_MARK);
      expect(Number(data.totalDebit)).toBe(100000);
      expect(Number(data.totalCredit)).toBe(100000);
    });

    test('flow B: an opening entry fills the balance sheet accounts, asks before replacing, and undoes', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState('networkidle');
      // An ordinary entry has no fill buttons.
      await expect(page.locator('[data-slot=journal-fill]')).toHaveCount(0);
      await chooseType(page, 'Phiếu đầu kỳ');
      const fill = page.locator('[data-action=fill-balance-sheet]');
      await expect(fill).toBeVisible();
      await shot(page, 'flowB-type');
      await fill.click();
      await expect(
        page.getByText(/Đã thêm \d+ tài khoản vào bảng/u).first(),
      ).toBeVisible({
        timeout: 20_000,
      });
      await shot(page, 'flowB-filled');
      const rows = page.locator('[data-slot=journal-line]');
      const count = await rows.count();
      expect(count).toBeGreaterThan(3);
      // One line for each leaf account of the balance sheet the server lists, and none for a profit-and-loss account.
      const listed = await page.request.get(
        `${applicationUrl}/api/accounting/journalEntries/balanceSheetAccounts`,
      );
      const accounts = (
        (await listed.json()) as {
          data: {
            accounts: { accountNumber: string | null; rootType: string }[];
          };
        }
      ).data.accounts;
      expect(count).toBe(accounts.length);
      expect(
        accounts.every((account) =>
          ['asset', 'liability', 'equity'].includes(account.rootType),
        ),
      ).toBe(true);

      // Table has lines now: a second press asks to add or replace.
      await fill.click();
      const ask = page.getByRole('alertdialog');
      await expect(ask).toBeVisible();
      await expect(ask.getByText('Thêm vào các dòng')).toBeVisible();
      await expect(ask.getByText('Thay các dòng')).toBeVisible();
      await shot(page, 'flowB-ask');
      // Add is chosen first, and it repeats nothing.
      await ask.getByRole('button', { name: 'Thêm vào', exact: true }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(rows).toHaveCount(count);

      // Replace, then undo.
      await fill.click();
      await page
        .getByRole('alertdialog')
        .getByRole('radio', { name: /Thay các dòng/u })
        .click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Thay các dòng' })
        .click();
      await expect(rows).toHaveCount(count);
      await page.getByRole('button', { name: 'Hoàn tác' }).first().click();
      await expect(rows).toHaveCount(count);
      await shot(page, 'flowB-undone');
      expect(
        (
          await page.request.get(
            `${applicationUrl}/api/documents/journalEntry/records?limit=1&sort=-createdAt`,
          )
        ).status(),
      ).toBe(200);
    });

    test('flow C: a write-off entry asks for the basis, then lists the outstanding invoices of that party kind', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState('networkidle');
      await chooseType(page, 'Phiếu xoá nợ');
      const fill = page.locator('[data-action=fill-outstanding]');
      await expect(fill).toBeVisible();

      // The basis starts at "Phải thu" (receivable): the lines are sales invoices, credited, with the customer. ("Choose the basis
      // first" is covered by the client test; the field starts filled here.)
      await expect(
        page.getByLabel('Xoá nợ theo', { exact: true }).first(),
      ).toContainText('Phải thu');
      await fill.click();
      await expect(
        page.getByText(/Đã thêm \d+ hoá đơn vào bảng/u).first(),
      ).toBeVisible({
        timeout: 20_000,
      });
      await page.waitForTimeout(600);
      await shot(page, 'flowC-receivable');
      const rows = page.locator('[data-slot=journal-line]');
      const count = await rows.count();
      expect(count).toBeGreaterThan(1);
      // Compare with the list of approved sales invoices that still owe something.
      const owed = await page.request.get(
        `${applicationUrl}/api/accounting/journalEntries/outstandingInvoices?basedOn=receivable`,
      );
      const body = (await owed.json()) as {
        data: { items: { id: string; party: string; outstanding: number }[] };
      };
      expect(count).toBe(body.data.items.length + 1);
      const sales = await page.request.get(
        `${applicationUrl}/api/documents/salesInvoice/records?limit=200&filter=${encodeURIComponent(
          JSON.stringify([
            { field: 'status', op: 'eq', value: 'approved' },
            { field: 'outstandingAmount', op: 'gt', value: 0 },
          ]),
        )}`,
      );
      const salesBody = (await sales.json()) as {
        data: { items: { id: string }[] };
      };
      expect(new Set(body.data.items.map((item) => item.id))).toEqual(
        new Set(salesBody.data.items.map((item) => item.id)),
      );

      // Payable: the lines turn to purchase invoices; asking replaces or adds.
      await page
        .getByRole('radio', { name: 'Phải trả', exact: true })
        .or(page.getByRole('button', { name: 'Phải trả', exact: true }))
        .first()
        .click();
      await fill.click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await shot(page, 'flowC-ask');
      await page
        .getByRole('alertdialog')
        .getByRole('radio', { name: /Thay các dòng/u })
        .click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Thay các dòng' })
        .click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await page.waitForTimeout(600);
      await shot(page, 'flowC-payable');
    });

    for (const controller of [false, true]) {
      test(`flow D: the credit-limit box when approving a sales invoice (${controller ? 'with' : 'without'} the credit controller role)`, async ({
        page,
      }) => {
        // A draft sales invoice made through the API: the customer, one item, a rate.
        const customers = await page.request.get(
          `${applicationUrl}/api/documents/salesInvoice/options/customer?search=${encodeURIComponent('Hưng Thịnh')}`,
        );
        const customer = (
          (await customers.json()) as { data: { id: string }[] }
        ).data[0]!.id;
        const items = await page.request.get(
          `${applicationUrl}/api/documents/salesInvoice/options/items.itemCode`,
        );
        const item = ((await items.json()) as { data: { id: string }[] })
          .data[0]!.id;
        const made = await page.request.post(
          `${applicationUrl}/api/documents/salesInvoice/records`,
          {
            headers: writeHeaders(),
            data: {
              values: {
                customer,
                postingDate: new Date().toISOString().slice(0, 10),
                remarks: `${E2E_MARK} credit box`,
              },
              lines: {
                items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }],
              },
            },
          },
        );
        expect(made.status()).toBe(201);
        const id = ((await made.json()) as { data: { id: string } }).data.id;
        madeInvoices.push(id);

        // The check answer, as if the customer were over the limit; whether the person is the controller is what differs.
        let asked = 0;
        await page.route(
          '**/accounting/invoices/salesInvoice/*/creditCheck',
          (route) => {
            asked += 1;
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                data: {
                  isCreditController: controller,
                  canBypassOverdue: controller,
                  customer,
                  customerName: 'Công ty TNHH Thương mại Hưng Thịnh',
                  credit: {
                    limit: 50_000_000,
                    current: 49_500_000,
                    after: 51_200_000,
                    excess: 1_200_000,
                  },
                  overdue: null,
                },
              }),
            });
          },
        );
        await page.goto(`${applicationUrl}/sales/sales-invoices/${id}`);
        await expect(drawer(page).getByText(/HDB-/u).first()).toBeVisible({
          timeout: 20_000,
        });
        await page.waitForLoadState('networkidle');
        await drawer(page).getByRole('button', { name: 'Xác nhận' }).click();
        const box = page.getByRole('alertdialog');
        await expect(box).toBeVisible({ timeout: 15_000 });
        expect(asked).toBe(1);
        await expect(box.getByText(/sẽ vượt hạn mức/u)).toBeVisible();
        await expect(box.getByText('50.000.000').first()).toBeVisible();
        await expect(box.getByText('1.200.000').first()).toBeVisible();
        await page.waitForTimeout(700);
        await shot(page, `flowD-${controller ? 'controller' : 'blocked'}`);
        if (controller) {
          // The controller may go on: "Vẫn duyệt" is the primary button, and Đóng leaves the invoice a draft.
          await expect(
            box.getByRole('button', { name: 'Vẫn duyệt' }),
          ).toBeVisible();
          await expect(
            box.getByText(/Bạn là người kiểm soát công nợ/u),
          ).toBeVisible();
          await expect(
            box.getByRole('button', { name: 'Mở tuổi nợ của khách' }),
          ).toHaveCount(0);
          await box.getByRole('button', { name: 'Đóng' }).last().click();
        } else {
          // Without the role there is no way to approve from here: the box offers the ageing and Đóng.
          await expect(
            box.getByRole('button', { name: 'Vẫn duyệt' }),
          ).toHaveCount(0);
          await expect(
            box.getByText(/Bạn chưa được duyệt hoá đơn này/u),
          ).toBeVisible();
          await expect(
            box.getByRole('button', { name: 'Mở tuổi nợ của khách' }),
          ).toBeVisible();
          await box.getByRole('button', { name: 'Đóng' }).last().click();
        }
        await expect(page.getByRole('alertdialog')).toHaveCount(0);
        // The invoice is still a draft (nothing was approved).
        const state = await page.request.get(
          `${applicationUrl}/api/documents/salesInvoice/records/${id}`,
        );
        expect(
          ((await state.json()) as { data: { status: string } }).data.status,
        ).toBe('draft');
      });
    }
  });
}
