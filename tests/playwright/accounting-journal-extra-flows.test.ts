/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// U5b of the Kế toán module (docs/design/accounting-ui.md 7.1, "Hành vi theo journal_entry.js"), against the running application:
//   A  "Nhập nhanh" in the ⋯ of a new journal entry: 642 debit, 111 credit, 100.000, a remark with "[e2e]". The draft opens, its
//      Nợ and Có are level; the entry is cancelled (deleted, it is a draft) at the end.
//   C  A write-off entry ("Phiếu xoá nợ"): "Lấy hoá đơn còn nợ" replaces the table at once with the outstanding invoices of the
//      right party kind and a balancing line, with no question and no undo (journal_entry.py get_outstanding_invoices). Nothing is saved.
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
// The drawer comes after the toast that announces "Đã tạo phiếu …" (also a dialog) in the page.
const drawer = (page: Page): Locator => page.locator('[role=dialog]').last();

/** Picks the option of a picker that is already open, once the list has loaded. */
async function takeOption(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole('option', { name }).first().click({ timeout: 20_000 });
}
async function chooseType(page: Page, label: string): Promise<void> {
  // The kind picker of the document frame: five kinds as radios from 40rem of pane; under it all kinds are one select, as ERPNext's voucher_type.
  const radio = page.getByRole('radio', { name: label, exact: true });
  if (await radio.isVisible().catch(() => false)) await radio.click();
  else {
    await page
      .locator('[data-slot=journal-kind-select]')
      .getByRole('combobox')
      .click();
    await page
      .getByRole('option', { name: new RegExp(`^Phiếu ${label}$`, 'iu') })
      .click({ timeout: 20_000 });
  }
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

      // "Nhập nhanh" is a secondary button at the head of the lines.
      await page.locator('[data-action=journal-quick]').click();
      const box = dialog(page);
      await expect(box.getByText('Nhập nhanh phiếu kế toán')).toBeVisible();
      await shot(page, 'flowA-box');

      // Nothing typed: the box says what is missing and makes nothing.
      await box.getByRole('button', { name: 'Tạo phiếu nháp' }).click();
      await expect(box.getByText('Chọn một tài khoản').first()).toBeVisible();
      await expect(box.getByText('Nhập số tiền lớn hơn 0')).toBeVisible();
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
        drawer(page).locator('[data-slot=doc-totals] [data-total=difference]'),
      ).toContainText('Cân');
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

    test('flow C: a write-off entry lists the outstanding invoices of its party kind at once, replacing the table with no question', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState('networkidle');
      await chooseType(page, 'Xoá nợ');
      const fill = page.locator('[data-action=fill-outstanding]');
      await expect(fill).toBeVisible();

      // The basis starts at "Phải thu" (receivable): the lines are sales invoices, credited, with the customer. ("Choose the basis
      // first" is covered by the client test; the field starts filled here.)
      await expect(
        page.getByLabel('Xoá nợ theo', { exact: true }).first(),
      ).toContainText('Phải thu');
      await fill.click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(page.locator('[data-doc-row]').nth(1)).toBeVisible({
        timeout: 20_000,
      });
      await page.waitForTimeout(600);
      await shot(page, 'flowC-receivable');
      const rows = page.locator('[data-doc-row]');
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

      // Payable: the lines turn to purchase invoices; the table is replaced at once, with no question and no undo.
      await page
        .getByRole('radio', { name: 'Phải trả', exact: true })
        .or(page.getByRole('button', { name: 'Phải trả', exact: true }))
        .first()
        .click();
      await fill.click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(page.getByText('Hoàn tác')).toHaveCount(0);
      await page.waitForTimeout(600);
      await shot(page, 'flowC-payable');
    });
  });
}
