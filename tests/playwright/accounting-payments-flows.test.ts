/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// Flows 1 to 4 of the payment screens (docs/design/accounting-ui.md sections 6 and 7), against the running application:
//   1  A sales invoice is approved; "Ghi nhận thanh toán" opens the payment form filled from it; a part is paid through the bank
//      with a reference number; the payment is approved, the person returns to the invoice ("Trả một phần", the right amount
//      still owed) and the receipt's Bút toán tab shows Nợ 112 / Có 131.
//   2  A prepaid receipt (no allocation) for the same customer; "Đối trừ công nợ": choosing the customer reads the tables, then Ghép, Đối trừ; the invoice is paid.
//   3  The invoice's "Gỡ đối trừ": the dialog warns that the document cannot be cancelled; confirmed, the invoice owes again.
//   4  A payment voucher made from a purchase invoice with a bank-fee deduction row (paid = owed + fee); the totals agree.
// Each flow runs at 1440 with the mouse and at 390 with touch, in the light and the dark scheme. Everything the flows make is
// marked "[e2e]" and cancelled in reverse order at the end (An Phát's credit limit is 50,000,000: an approved invoice left
// behind would count against it). The unreconcile document of flow 3 cannot be cancelled by design and stays on dev. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-payments-flows.test.ts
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
    name: '1024 mouse light',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1024 mouse dark',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '768 touch light',
    viewport: { width: 768, height: 1024 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '768 touch dark',
    viewport: { width: 768, height: 1024 },
    touch: true,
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
const CUSTOMER = 'Công ty TNHH Thương mại An Phát';
const SUPPLIER = /Màu Sắc Việt/u;

// The drawer of a form or of a record: the dialog with the number as its heading, or the form's fields.
const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({
      has: page.locator(
        'h1, [data-slot=document-frame], [data-slot=invoice-fields], [data-slot=payment-fields]',
      ),
    })
    .first();
const field = (page: Page, name: string): Locator =>
  drawer(page).locator(`[data-doc-field=${name}]`).first();
const total = (page: Page, name: string): Locator =>
  drawer(page).locator(`[data-total=${name}]`);
// The totals card shows a secondary line only when it says something the head figure does not (R4 step 0): "Tổng đã phân bổ"
// equal to the amount and "Chênh lệch 0" are left out, so "all allocated, nothing left" is the head figure and no such line.
const totalsHead = (page: Page): Locator =>
  drawer(page).locator('[data-slot=doc-totals-head]');
const numberOf = async (page: Page, pattern: RegExp): Promise<string> => {
  const text = await drawer(page).getByText(pattern).first().innerText();
  return pattern.exec(text)![0];
};

async function typeInto(page: Page, input: Locator, value: string) {
  await input.fill(value);
  await input.blur();
  await page.waitForTimeout(900);
}
async function menu(page: Page, item: string | RegExp): Promise<void> {
  await drawer(page).getByRole('button', { name: 'Thao tác khác' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}
/** The U5 confirm dialog: "Xác nhận" in the drawer, then "Duyệt" in the "Duyệt vĩnh viễn?" question. */
async function approve(page: Page): Promise<void> {
  // A toast of an earlier step can sit over the confirm button on a phone; let it go first.
  await page
    .locator('[data-slot=toast-content]')
    .first()
    .waitFor({ state: 'detached', timeout: 12_000 })
    .catch(() => undefined);
  await drawer(page).getByRole('button', { name: 'Xác nhận' }).click();
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: 'Duyệt', exact: true })
    .click();
}
// An approved invoice offers "Ghi nhận thanh toán" (the invoice view no longer carries a status chip).
const invoiceApproved = (page: Page): Locator =>
  page.locator('[data-action=record-payment]').first();
const approvedChip = (page: Page): Locator =>
  page.getByRole('button', { name: /Trạng thái Đã duyệt/u });

/** Opens the party picker, takes the option, and waits until the picker shows it (the lists load a moment after the page). */
async function pickParty(
  page: Page,
  placeholder: string,
  name: string | RegExp,
): Promise<void> {
  const picker = drawer(page)
    .getByRole('combobox')
    .filter({ hasText: placeholder })
    .first();
  await picker.click();
  await page.getByRole('option', { name }).first().click({ timeout: 20_000 });
  await expect(
    drawer(page).getByRole('combobox').filter({ hasText: placeholder }),
  ).toHaveCount(0, {
    timeout: 10_000,
  });
  await page.waitForTimeout(1800);
}
async function pickToday(page: Page, trigger: Locator): Promise<void> {
  await trigger.click();
  await page
    .locator('[data-today="true"] button, .rdp-today button')
    .first()
    .click();
}
async function markRemarks(page: Page, flow: string): Promise<void> {
  // The note stands in a fold, closed until opened.
  const fold = drawer(page).getByRole('button', {
    name: /(Mở|Thu gọn) Ghi chú/u,
  });
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await field(page, 'customRemarks').getByRole('switch').click();
  await field(page, 'remarks').locator('textarea').fill(`${E2E_MARK} ${flow}`);
}

// ---- Invoices (the same steps as the invoice flows, kept small).
async function newSalesInvoice(page: Page): Promise<Made> {
  await page.goto(`${applicationUrl}/sales/sales-invoices`);
  await page.getByRole('button', { name: 'Lập hoá đơn bán' }).first().click();
  await expect(drawer(page)).toBeVisible();
  await pickParty(page, 'Chọn khách hàng', CUSTOMER);
  await drawer(page)
    .getByRole('button', { name: 'Thêm dòng hàng' })
    .first()
    .click();
  // The item picker stands in the new row itself (the document frame's line table).
  await drawer(page)
    .locator('[data-doc-row]')
    .first()
    .locator('[id$="-itemCode"]')
    .first()
    .click();
  // The list is paged: the item is found by its name, as a person types it.
  await page.getByPlaceholder('Gõ mã hoặc tên').fill('Chuột không dây');
  await page.waitForTimeout(1000);
  await page
    .getByRole('option', { name: /Chuột không dây/u })
    .first()
    .click();
  await page.waitForTimeout(1800);
  // The item keeps no price (the price list does, data-3): the rate is typed.
  await typeInto(
    page,
    drawer(page)
      .locator('[data-doc-row]')
      .first()
      .locator('[id$="-rate"]')
      .first(),
    '1000000',
  );
  const fold = drawer(page).getByRole('button', {
    name: /(Mở|Thu gọn) Kế toán/u,
  });
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await drawer(page)
    .locator('[data-doc-field=remarks] textarea')
    .fill(`${E2E_MARK} payments flow`);
  await drawer(page).getByRole('button', { name: 'Lưu hoá đơn' }).click();
  await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}/u, {
    timeout: 15_000,
  });
  await expect(page.getByRole('button', { name: 'Lưu hoá đơn' })).toHaveCount(
    0,
    { timeout: 10_000 },
  );
  const made = { type: 'salesInvoice', id: idOfUrl(page) };
  await approve(page);
  await expect(invoiceApproved(page)).toBeVisible({ timeout: 15_000 });
  return made;
}

async function newPurchaseInvoice(page: Page): Promise<Made> {
  await page.goto(`${applicationUrl}/purchasing/purchase-invoices/new`);
  const dlg = drawer(page);
  await pickParty(page, 'Chọn nhà cung cấp', SUPPLIER);
  await dlg.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
  // The item picker stands in the new row itself (the document frame's line table), not in a pop-up.
  const row = dlg.locator('[data-doc-row]').first();
  await row.locator('[id$="-itemCode"]').first().click();
  await page.getByRole('option').first().click();
  await page.waitForTimeout(1800);
  await typeInto(page, row.locator('[id$="-qty"]').first(), '4');
  await typeInto(page, row.locator('[id$="-rate"]').first(), '1000000');
  const fold = dlg.getByRole('button', { name: /(Mở|Thu gọn) Kế toán/u });
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  await dlg
    .locator('[data-doc-field=remarks] textarea')
    .fill(`${E2E_MARK} payments flow 4`);
  await dlg.getByRole('button', { name: 'Lưu hoá đơn' }).click();
  await expect(page).toHaveURL(
    /\/purchasing\/purchase-invoices\/[0-9a-f-]{36}/u,
    {
      timeout: 15_000,
    },
  );
  await expect(page.getByRole('button', { name: 'Lưu hoá đơn' })).toHaveCount(
    0,
    { timeout: 10_000 },
  );
  const made = { type: 'purchaseInvoice', id: idOfUrl(page) };
  await approve(page);
  await expect(invoiceApproved(page)).toBeVisible({ timeout: 15_000 });
  return made;
}

/** Bank reference of a payment through a bank account (required then). */
async function bankReference(page: Page, ref: string): Promise<void> {
  await typeInto(page, field(page, 'chequeNo').locator('input'), ref);
  await pickToday(page, field(page, 'chequeDate').locator('button').first());
}

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`payments ${profile.name}`, () => {
    test.describe.configure({ mode: 'serial' });
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({ path: `${shots}/${slug}-${name}.png` });
    };
    const made: Made[] = [];
    let invoice: Made;
    let receipt: Made;
    let prepaid: Made;
    let prepaidNumber = '';
    let invoiceNumber = '';

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });
    test.afterAll(async ({ browser }) => {
      // Whatever a failed flow left behind goes back to what it was: payments first, then the invoices.
      const page = await browser.newPage();
      await signIn(page);
      for (const item of [...made].reverse()) await undo(page, item);
      await page.close();
    });

    test('flow 1: pay part of a sales invoice through the bank, back to the invoice', async ({
      page,
    }) => {
      invoice = await newSalesInvoice(page);
      made.push(invoice);
      invoiceNumber = await numberOf(page, /HDB-\d{4}-\d{5}/u);
      const owed = Number((await recordOf(page, invoice)).outstandingAmount);
      expect(owed).toBeGreaterThan(0);
      const part = Math.floor(owed / 2 / 1000) * 1000;

      await expect(drawer(page).getByText('Chưa trả').first()).toBeVisible();
      await shot(page, 'flow1-invoice-approved');
      // The invoice's own "Ghi nhận thanh toán" opens the full payment form, filled from the invoice (Create > Payment).
      await invoiceApproved(page).click();
      await expect(page).toHaveURL(/payment-entries\/new\?fromInvoice=/u);
      await expect(page.locator('[data-slot=from-note]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(totalsHead(page)).toContainText(
        new Intl.NumberFormat('vi-VN').format(owed),
      );
      await expect(total(page, 'allocated')).toHaveCount(0);
      await expect(total(page, 'difference')).toHaveCount(0);
      await shot(page, 'flow1-prefilled');
      await page
        .locator('[data-slot=payment-allocation]')
        .scrollIntoViewIfNeeded();
      await shot(page, 'flow1-allocation');
      // The party, the receivable account and one allocation row for what is owed came from the invoice.
      await expect(
        page.locator('[data-slot=payment-allocation] [data-doc-row]'),
      ).toHaveCount(1);

      // Pay only part: the amount and the allocation row go down together; the difference stays 0.
      await typeInto(
        page,
        field(page, 'paidAmount').locator('input'),
        String(part),
      );
      await typeInto(
        page,
        page
          .locator(
            '[data-slot=payment-allocation] [data-doc-row] [data-part=allocatedAmount] input',
          )
          .first(),
        String(part),
      );
      await expect(totalsHead(page)).toContainText(
        new Intl.NumberFormat('vi-VN').format(part),
      );
      await expect(total(page, 'difference')).toHaveCount(0);
      await bankReference(page, 'e2e-ref-1');
      await markRemarks(page, 'payments flow 1');
      await shot(page, 'flow1-form');
      await drawer(page).getByRole('button', { name: 'Lưu nháp' }).click();
      await expect(page).toHaveURL(
        /\/accounting\/payment-entries\/[0-9a-f-]{36}/u,
        {
          timeout: 15_000,
        },
      );
      await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(
        0,
        { timeout: 10_000 },
      );
      receipt = { type: 'paymentEntry', id: idOfUrl(page) };
      made.push(receipt);
      await shot(page, 'flow1-receipt-draft');

      await approve(page);
      // Back to the invoice, which says what is paid and what is still owed.
      await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}/u, {
        timeout: 20_000,
      });
      await expect(drawer(page).getByText('Trả một phần').first()).toBeVisible({
        timeout: 15_000,
      });
      const left = owed - part;
      await expect(
        drawer(page)
          .getByText(new Intl.NumberFormat('vi-VN').format(left))
          .first(),
      ).toBeVisible();
      await shot(page, 'flow1-invoice-part-paid');

      // The receipt's entries: Nợ 112 (the bank) and Có 131 (the receivable).
      await page.goto(
        `${applicationUrl}/accounting/payment-entries/${receipt.id}`,
      );
      await page.getByRole('tab', { name: 'Bút toán' }).click();
      const ledger = drawer(page).locator('[data-slot=ledger-lines]');
      await expect(ledger).toBeVisible({ timeout: 15_000 });
      const text = (await ledger.innerText()).replace(/\s+/gu, ' ');
      const amount = new Intl.NumberFormat('vi-VN').format(part);
      // The receivable (131) is credited ("–" in Nợ, the amount in Có); the bank (112…) is debited (the amount in Nợ, "–" in Có).
      const pay = amount.replaceAll('.', '\\.');
      expect(text).toMatch(new RegExp(`\\b131\\b.*–\\s(?:Có\\s)?${pay}`, 'u'));
      expect(text).toMatch(
        new RegExp(`\\b112\\d?\\b.*(?:Nợ\\s)?${pay}\\s(?:Có\\s)?–`, 'u'),
      );
      await expect(
        drawer(page).locator('[data-slot=ledger-entries]'),
      ).toContainText('Nợ');
      await expect(
        drawer(page).locator('[data-slot=ledger-entries]'),
      ).toContainText('Có');
      await shot(page, 'flow1-receipt-ledger');
    });

    test('flow 2: a prepaid receipt is reconciled against the invoice', async ({
      page,
    }) => {
      test.skip(!invoice, 'Flow 1 made no invoice.');
      const owed = Number((await recordOf(page, invoice)).outstandingAmount);
      await page.goto(`${applicationUrl}/accounting/payment-entries/new`);
      await expect(drawer(page)).toBeVisible();
      await pickParty(page, 'Chọn khách hàng', CUSTOMER);
      // The outstanding box lists the invoice of flow 1 (approved, with a balance), ticked it gives a row; shown, then closed.
      await drawer(page)
        .getByRole('button', { name: 'Lấy chứng từ còn nợ' })
        .click();
      const box = page.locator('[role=dialog]').last();
      await expect(box.getByText(invoiceNumber).first()).toBeVisible({
        timeout: 15_000,
      });
      await shot(page, 'flow2-outstanding-box');
      await box.getByRole('button', { name: /^Huỷ/u }).click();
      await expect(box.getByText(invoiceNumber)).toHaveCount(0);
      await typeInto(
        page,
        field(page, 'paidAmount').locator('input'),
        String(owed),
      );
      await bankReference(page, 'e2e-ref-2');
      await markRemarks(page, 'payments flow 2');
      // No allocation: the whole amount waits as an advance.
      await expect(total(page, 'unallocated')).toContainText(
        new Intl.NumberFormat('vi-VN').format(owed),
      );
      await drawer(page).getByRole('button', { name: 'Lưu nháp' }).click();
      await expect(page).toHaveURL(
        /\/accounting\/payment-entries\/[0-9a-f-]{36}/u,
        {
          timeout: 15_000,
        },
      );
      await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(
        0,
        { timeout: 10_000 },
      );
      prepaid = { type: 'paymentEntry', id: idOfUrl(page) };
      made.push(prepaid);
      prepaidNumber = await numberOf(page, /PT-\d{4}-\d{5}/u);
      await approve(page);
      await expect(approvedChip(page)).toBeVisible({ timeout: 15_000 });

      // Đối trừ công nợ.
      await page.goto(`${applicationUrl}/accounting/reconciliation`);
      await page.locator('#recon-party').click();
      await page.getByRole('option', { name: CUSTOMER }).first().click();
      // As ERPNext: nothing is read until "Lấy chứng từ chưa đối trừ" is pressed.
      await page.locator('[data-action=get-entries]').click();
      const invoiceRow = page
        .locator('[data-line-slot=invoice-row]')
        .filter({ hasText: invoiceNumber });
      await expect(invoiceRow).toBeVisible({ timeout: 15_000 });
      await shot(page, 'flow2-tables');
      await invoiceRow.click();
      // A phone shows one table at a time behind tabs; a tablet and wider show both side by side.
      const paymentsTab = page.getByRole('tab', {
        name: /^Thanh toán$/u,
      });
      if (await paymentsTab.count()) await paymentsTab.click();
      const paymentRow = page
        .locator('[data-line-slot=payment-row]')
        .filter({ hasText: prepaidNumber });
      await expect(paymentRow).toBeVisible();
      await paymentRow.click();
      await page.locator('[data-action=pair]').click();
      await expect(page.locator('[data-slot=pair-row]')).toHaveCount(1);
      // The amount box is the money box of every form: "100.000" when it is not being typed in (owner's review, 2026-11-29).
      await expect
        .poll(async () =>
          (await page.locator('#pair-amount-0').inputValue()).replace(
            /\D/gu,
            '',
          ),
        )
        .toBe(String(owed));
      await shot(page, 'flow2-pair');
      await page.locator('[data-action=apply]').click();
      await expect(page.getByText(/Đã đối trừ 1 dòng/u)).toBeVisible({
        timeout: 20_000,
      });
      expect(Number((await recordOf(page, invoice)).outstandingAmount)).toBe(0);
      await page.goto(`${applicationUrl}/sales/sales-invoices/${invoice.id}`);
      await expect(drawer(page).getByText('Đã trả').first()).toBeVisible({
        timeout: 15_000,
      });
      await shot(page, 'flow2-invoice-paid');
    });

    test('flow 3: the invoice is unreconciled after the warning', async ({
      page,
    }) => {
      test.skip(!prepaid, 'Flow 2 made no receipt.');
      const owed = Number((await recordOf(page, prepaid)).totalAllocatedAmount);
      expect(owed).toBeGreaterThan(0);
      await page.goto(`${applicationUrl}/sales/sales-invoices/${invoice.id}`);
      await menu(page, 'Gỡ đối trừ');
      const dialog = page.getByRole('dialog').last();
      await expect(
        dialog.locator('[data-slot=unreconcile-warning]'),
      ).toHaveCount(0);
      // The invoice was paid by the first receipt (flow 1) and by the prepaid one (flow 2): both are listed, by the payment's number.
      await expect(dialog.locator('[data-slot=unreconcile-row]')).toHaveCount(
        2,
        {
          timeout: 15_000,
        },
      );
      await shot(page, 'flow3-dialog');
      await dialog
        .locator('[data-slot=unreconcile-row]')
        .filter({ hasText: prepaidNumber })
        .click();
      await dialog.getByRole('button', { name: 'Gỡ đã chọn' }).click();
      await expect(page.getByText(/Đã gỡ đối trừ/u)).toBeVisible({
        timeout: 20_000,
      });
      // The invoice owes again what the prepaid receipt had paid.
      expect(Number((await recordOf(page, invoice)).outstandingAmount)).toBe(
        owed,
      );
      await expect(drawer(page).getByText('Trả một phần').first()).toBeVisible({
        timeout: 15_000,
      });
      await shot(page, 'flow3-invoice-owes-again');
    });

    test('flow 4: a payment voucher from a purchase invoice with a bank-fee deduction', async ({
      page,
    }) => {
      const bill = await newPurchaseInvoice(page);
      made.push(bill);
      const owed = Number((await recordOf(page, bill)).outstandingAmount);
      expect(owed).toBeGreaterThan(0);
      await page.goto(
        `${applicationUrl}/accounting/payment-entries/new?fromInvoice=${bill.type}:${bill.id}&back=/purchasing/purchase-invoices/${bill.id}`,
      );
      await expect(page.locator('[data-slot=from-note]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        drawer(page).getByRole('heading', { name: 'Ghi nhận chi tiền' }).last(),
      ).toBeVisible();
      const fee = 50_000;
      // A deduction row for the bank fee: out of the bank goes what is owed plus the fee (the paid amount covers the allocation and the
      // deductions, as in ERPNext).
      await drawer(page)
        .getByRole('button', { name: /Mở Khấu trừ/u })
        .click();
      await drawer(page)
        .getByRole('button', { name: 'Thêm dòng khấu trừ' })
        .first()
        .click();
      // On a phone a new row opens its account picker at once: take the company's bank charges account it starts with.
      await page.waitForTimeout(700);
      const search = page.getByPlaceholder('Gõ mã hoặc tên');
      if (await search.isVisible()) {
        await search.fill('dịch vụ mua ngoài');
        // Enter takes the first match; a toast of the approval may still cover the option on a phone.
        await page.waitForTimeout(800);
        await search.press('Enter');
        await page.waitForTimeout(700);
      }
      const row = page
        .locator('[data-slot=payment-deductions] [data-doc-row]')
        .first();
      // The row starts with the company's bank charges account and cost centre.
      await expect(row.locator('[data-part=account]')).toContainText(
        'Chi phí dịch vụ mua ngoài',
      );
      await typeInto(
        page,
        row.locator('[data-part=amount] input').first(),
        String(fee),
      );
      await typeInto(
        page,
        field(page, 'paidAmount').locator('input'),
        String(owed + fee),
      );
      await expect(total(page, 'difference')).toHaveCount(0);
      await bankReference(page, 'e2e-ref-4');
      await markRemarks(page, 'payments flow 4');
      await shot(page, 'flow4-form');
      await drawer(page).getByRole('button', { name: 'Lưu nháp' }).click();
      await expect(page).toHaveURL(
        /\/accounting\/payment-entries\/[0-9a-f-]{36}/u,
        {
          timeout: 15_000,
        },
      );
      await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(
        0,
        { timeout: 10_000 },
      );
      const voucher = { type: 'paymentEntry', id: idOfUrl(page) };
      made.push(voucher);
      await approve(page);
      await expect(page).toHaveURL(
        /\/purchasing\/purchase-invoices\/[0-9a-f-]{36}/u,
        {
          timeout: 20_000,
        },
      );
      await expect(drawer(page).getByText('Đã trả').first()).toBeVisible({
        timeout: 15_000,
      });
      // The totals agree: allocated = owed, paid = owed + fee, deduction = fee, nothing left over.
      const saved = await recordOf(page, voucher);
      expect(Number(saved.totalAllocatedAmount)).toBe(owed);
      expect(Number(saved.paidAmount)).toBe(owed + fee);
      expect(Number(saved.differenceAmount)).toBe(0);
      expect(Number(saved.unallocatedAmount)).toBe(0);
      expect(Number((await recordOf(page, bill)).outstandingAmount)).toBe(0);
      await shot(page, 'flow4-invoice-paid');
    });
  });
}
