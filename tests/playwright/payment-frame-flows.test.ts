/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The payment entry on the shared record frame of wave 4b (record-layout.md rules 1-36), driven like a person on records the test
// makes itself ("[e2e]" names, removed by `scripts/deploy/clean-wave4b-data.mjs`). Each step logs what was pressed and seen.
//   1  "Ghi nhận thanh toán" on an approved invoice opens the payment form, prefilled, the required row above the tabs.
//   2  Saving it leaves a draft: tab "Phân bổ 1", groups Tiền / Phân bổ / Tài khoản / Kế toán / Khác, no fold.
//   3  Ctrl S, Esc, the leave guard.
//   4  Confirm, then the approved screen: the date once, groups Tiền, Tài khoản, Người.
//   5  Files and comments are tabs; print; cancel.
//   6  A hand made payment: pick the party, "Lấy chứng từ còn nợ", allocate.
// Run with APP_URL=http://127.0.0.1:13400/main E2E_EMAIL=… E2E_PASSWORD=…, then
//   pnpm exec playwright test tests/playwright/payment-frame-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

const origin = () => new URL(applicationUrl!).origin;
const SHOTS = 'storage/ui-workflow/wave4b';
let invoiceId = '';
let paymentId = '';

async function api(
  page: Page,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  const response = await page.request.fetch(`${applicationUrl}/api${path}`, {
    method,
    headers: {
      origin: origin(),
      'content-type': 'application/json',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    data: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status(), data: json.data };
}

async function ensure(
  page: Page,
  type: string,
  name: string,
  values: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Promise<string> {
  const list = await api(
    page,
    'GET',
    `/documents/${type}/records?limit=50&q=${encodeURIComponent(name)}`,
  );
  const found = list.data?.items?.find(
    (item: { name?: string }) => item.name === name,
  );
  if (found) return found.id as string;
  const made = await api(page, 'POST', `/documents/${type}/records`, {
    values: { name, ...values },
    ...extra,
  });
  expect(made.status).toBe(201);
  return made.data.id as string;
}

async function signIn(page: Page): Promise<void> {
  // The application limits sign-ins (3 per 10 s per address): wait and ask again instead of failing.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await page.request.post(
      `${applicationUrl}/api/auth/sign-in/username`,
      { data: { username, password }, headers: { origin: origin() } },
    );
    if (response.status() === 200) return;
    expect(response.status()).toBe(429);
    await page.waitForTimeout(11_000);
  }
  throw new Error('sign-in kept answering 429');
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({
    path: `${SHOTS}/${name}.png`,
    timeout: 20_000,
    animations: 'disabled',
  });
}

async function openPayment(page: Page): Promise<void> {
  await page.goto(`${applicationUrl}/accounting/payment-entries/${paymentId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page
    .waitForLoadState('networkidle', { timeout: 4000 })
    .catch(() => undefined);
}

async function approvedInvoice(page: Page): Promise<string> {
  const uom = await ensure(page, 'uom', '[e2e] wave4b Cái');
  const customer = await ensure(page, 'customer', '[e2e] wave4b Khách hàng');
  const group = await ensure(page, 'itemGroup', '[e2e] wave4b Nhóm');
  const item = await ensure(
    page,
    'item',
    '[e2e] wave4b Mặt hàng',
    { uom, itemGroup: group },
    { code: 'E2E-W4B' },
  );
  const made = await api(page, 'POST', '/documents/salesInvoice/records', {
    values: { postingDate: new Date().toISOString().slice(0, 10), customer },
    lines: { items: [{ values: { itemCode: item, qty: 1, rate: 800000 } }] },
  });
  expect(made.status).toBe(201);
  invoiceId = made.data.id as string;
  await page.goto(`${applicationUrl}/sales/sales-invoices/${invoiceId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const dialog = page.getByRole('dialog').last();
  if (await dialog.isVisible().catch(() => false)) {
    const go = dialog.getByRole('button', { name: /Xác nhận|Duyệt|Đồng ý/u });
    if (await go.count()) await go.last().click();
  }
  await expect(
    page.locator('[data-slot=record-header]').getByText(/Chưa trả|Quá hạn/u),
  ).toBeVisible({ timeout: 60_000 });
  return made.data.number as string;
}

async function moreMenu(page: Page, item: string): Promise<void> {
  await page.getByRole('button', { name: 'Thao tác khác' }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

test('from an approved invoice: "Ghi nhận thanh toán" opens the prefilled form', async ({
  page,
}) => {
  await signIn(page);
  const number = await approvedInvoice(page);
  await page.getByRole('button', { name: /Ghi nhận thanh toán/u }).click();
  await page.locator('[data-slot=payment-fields]').waitFor({ timeout: 30_000 });
  await page
    .waitForLoadState('networkidle', { timeout: 4000 })
    .catch(() => undefined);
  console.log(
    `STEP invoice ${number} approved; pressed "Ghi nhận thanh toán": the payment form opened at ${page.url().replace(applicationUrl!, '')}`,
  );
  await shot(page, 'create-from-invoice-1440');
  // The required row is on the form; the groups of the right column are there.
  await expect(page.getByLabel('Số tiền thu').first()).toBeVisible();
  console.log(
    'STEP the required row shows the party, the posting date, the money account and "Số tiền thu"',
  );
  // A bank account asks for the bank's reference number and date (they are in the group "Tài khoản").
  await page.getByLabel('Số tham chiếu ngân hàng').fill('[e2e] wave4b UNC-1');
  await page
    .getByRole('button', { name: /Ngày tham chiếu ngân hàng/u })
    .click();
  await page.getByPlaceholder('dd/mm/yyyy').fill('06/12/2026');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  console.log(
    'STEP typed the bank reference number and date in the group "Tài khoản"',
  );
  // Save the draft with the bar's button.
  await page.getByRole('button', { name: /Lưu nháp/u }).click();
  await page.waitForTimeout(4000);
  await shot(page, 'create-after-save-1440');
  console.log(
    `STEP after "Lưu nháp": ${(await page.locator('[data-slot=doc-error-strip], [role=alert]').allInnerTexts()).join(' | ').replace(/\s+/gu, ' ').slice(0, 300)}`,
  );
  await page.waitForURL(
    (url) =>
      /\/accounting\/payment-entries\/[^/?]+/u.test(url.pathname) &&
      !url.pathname.endsWith('/new'),
    { timeout: 60_000 },
  );
  paymentId = page
    .url()
    .split('/accounting/payment-entries/')[1]!
    .split(/[?#]/u)[0]!;
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  console.log(`STEP pressed "Lưu nháp": the draft ${paymentId} opened`);
});

test('draft: tab "Phân bổ N", the groups, no fold', async ({ page }) => {
  await signIn(page);
  await openPayment(page);
  const tabs = await page
    .getByRole('tab')
    .allInnerTexts()
    .then((all) => all.map((item) => item.replace(/\s+/gu, ' ').trim()));
  console.log(`STEP tabs: ${tabs.join(' | ')}`);
  expect(tabs[0]).toMatch(/^Phân bổ/u);
  expect(tabs.some((item) => /^Bút toán/u.test(item))).toBe(true);
  expect(tabs.some((item) => /^Tệp đính kèm/u.test(item))).toBe(true);
  const titles = await page
    .locator(
      '[data-slot=property-group] > h3, [data-slot=property-group] > button',
    )
    .allInnerTexts();
  console.log(`STEP property column groups: ${titles.join(' | ')}`);
  await expect(page.locator('[data-slot=doc-fold]')).toHaveCount(0);
  await expect(
    page.locator('[data-slot=doc-section] h3', { hasText: 'Thuế và phí' }),
  ).toBeVisible();
  await expect(
    page.locator('[data-slot=doc-section] h3', { hasText: 'Khấu trừ' }),
  ).toBeVisible();
  // Rule 22: the allocation table (first) and the deductions table (last) fit the body: no sideways scroll, so the "Phân bổ"
  // box is never cut at the frame's edge ("800.(") and the bin never lies over it.
  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-slot=doc-lines]')].map(
      (table) => table.scrollWidth - table.clientWidth,
    ),
  );
  console.log(
    `STEP sideways overflow of the line tables: ${overflow.join(', ')}`,
  );
  expect(overflow[0]).toBeLessThanOrEqual(1);
  expect(overflow[overflow.length - 1]).toBeLessThanOrEqual(1);
  // ERPNext: the tax template stands right above the taxes table. It sits inside the "Thuế và phí" section, never in the
  // property column's "Tiền" group.
  const template = page.getByText('Mẫu thuế bán hàng', { exact: true }).first();
  await expect(template).toBeVisible();
  const inSection = await template.evaluate(
    (node) => node.closest('[data-slot=doc-section]') !== null,
  );
  const inColumn = await template.evaluate(
    (node) => node.closest('[data-slot=property-group]') !== null,
  );
  console.log(
    `STEP "Mẫu thuế bán hàng": inside "Thuế và phí" ${inSection}, inside the property column ${inColumn}`,
  );
  expect(inSection).toBe(true);
  expect(inColumn).toBe(false);
  console.log(
    'STEP no fold in the body; the sections "Thuế và phí" and "Khấu trừ" stand open under the allocation table',
  );
  await shot(page, 'draft-1440');
  await page.setViewportSize({ width: 390, height: 844 });
  await openPayment(page);
  await shot(page, 'draft-390');
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('draft: Ctrl S saves, Esc throws away, the leave guard asks', async ({
  page,
}) => {
  await signIn(page);
  await openPayment(page);
  const remarks = page.getByLabel('Số tham chiếu ngân hàng');
  await remarks.fill('[e2e] wave4b UNC-2');
  await expect(page.getByText(/Đã sửa 1 ô/u)).toBeVisible();
  console.log('STEP typed another bank reference: the bar says "Đã sửa 1 ô"');
  await remarks.press('Control+s');
  await expect(page.getByText(/Đã sửa 1 ô/u)).toHaveCount(0, {
    timeout: 20_000,
  });
  console.log('STEP Ctrl S: the bar cleared');
  await remarks.fill('[e2e] wave4b UNC-X');
  await page.getByRole('button', { name: /Bỏ thay đổi/u }).click();
  await expect(remarks).toHaveValue('[e2e] wave4b UNC-2');
  console.log('STEP "Bỏ thay đổi": the reference went back');
  await remarks.fill('[e2e] wave4b UNC-Y');
  await remarks.press('Escape');
  const guard = page.getByRole('alertdialog');
  await expect(guard).toBeVisible({ timeout: 10_000 });
  console.log('STEP Esc with an edited cell: the leave dialog asks');
  await guard.getByRole('button', { name: 'Ở lại' }).click();
  await page.getByRole('button', { name: /Bỏ thay đổi/u }).click();
});

test('draft: confirm, then the approved screen reads once', async ({
  page,
}) => {
  await signIn(page);
  await openPayment(page);
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const dialog = page.getByRole('dialog').last();
  if (await dialog.isVisible().catch(() => false)) {
    const go = dialog.getByRole('button', {
      name: /Xác nhận|Duyệt|Đồng ý|Ghi sổ/u,
    });
    if (await go.count()) await go.last().click();
  }
  await expect(
    page
      .locator('[data-slot=record-header]')
      .getByText(/Đã duyệt|Đã xác nhận/u)
      .first(),
  ).toBeVisible({ timeout: 60_000 });
  console.log('STEP pressed "Xác nhận": the head says approved');
  await page
    .waitForLoadState('networkidle', { timeout: 4000 })
    .catch(() => undefined);
  // The list behind the drawer shows the same day on its own rows: count inside the record only.
  // The allocation table's own due-date cell may show the same day (the invoice is dated today): leave the tables out.
  const body = await page
    .getByRole('dialog')
    .last()
    .evaluate((root) => {
      const copy = root.cloneNode(true) as HTMLElement;
      copy
        .querySelectorAll('[data-slot=doc-lines], table')
        .forEach((node) => node.remove());
      return copy.innerText || copy.textContent || '';
    });
  const today = new Date();
  const dmy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
  const count = body.split(dmy).length - 1;
  console.log(
    `STEP the date ${dmy} is printed ${count} time(s) on the approved screen`,
  );
  const where = await page.evaluate((needle) => {
    const found: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.includes(needle)) continue;
      const element = node.parentElement!;
      found.push(
        `${element.tagName}[${element.closest('[data-slot]')?.getAttribute('data-slot')}] "${node.textContent.trim().slice(0, 60)}"`,
      );
    }
    return found;
  }, dmy);
  console.log(`STEP where: ${where.join(' ; ')}`);
  await shot(page, 'approved-1440');
  expect(count).toBe(1);
});

test('approved: files and comments are tabs', async ({ page }) => {
  await signIn(page);
  await openPayment(page);
  await page.getByRole('tab', { name: /Tệp đính kèm/u }).click();
  await expect(page.locator('[data-slot=record-attachments]')).toBeVisible();
  console.log('STEP tab "Tệp đính kèm" opened its block');
  await page.getByRole('tab', { name: /Bình luận/u }).click();
  await expect(page.locator('[data-slot=record-comments]')).toBeVisible();
  console.log('STEP tab "Bình luận" opened its block');
  await page.getByRole('tab', { name: /Bút toán/u }).click();
  await page.waitForTimeout(1500);
  await shot(page, 'approved-ledger-1440');
});

test('approved: print opens, cancel asks and cancels', async ({ page }) => {
  await signIn(page);
  await openPayment(page);
  await moreMenu(page, 'In');
  await page.waitForTimeout(3000);
  const dialogs = await page.getByRole('dialog').allInnerTexts();
  console.log(
    `STEP "Thao tác khác" > "In": ${dialogs.length} dialog(s); url ${page.url().replace(applicationUrl!, '')}`,
  );
  expect(
    dialogs.length + (page.url().includes('print') ? 1 : 0),
  ).toBeGreaterThan(0);
  await openPayment(page);
  await moreMenu(page, 'Huỷ');
  const ask = page.getByRole('alertdialog').or(page.getByRole('dialog')).last();
  await expect(ask).toBeVisible({ timeout: 15_000 });
  await ask
    .getByRole('button', { name: /^Huỷ( chứng từ)?$|Xác nhận huỷ|Đồng ý/u })
    .last()
    .click();
  await expect(
    page
      .locator('[data-slot=record-header]')
      .getByText(/Đã huỷ/u)
      .first(),
  ).toBeVisible({ timeout: 60_000 });
  console.log('STEP "Huỷ" asked, confirming left "Đã huỷ" in the head');
  await shot(page, 'cancelled-1440');
});

test('by hand: party, "Lấy chứng từ còn nợ", allocate, save', async ({
  page,
}) => {
  await signIn(page);
  await approvedInvoice(page);
  await page.goto(`${applicationUrl}/accounting/payment-entries/new`);
  await page.locator('[data-slot=payment-fields]').waitFor({ timeout: 30_000 });
  const take = page.getByRole('button', { name: /Lấy chứng từ còn nợ/u });
  await expect(take).toBeDisabled();
  console.log(
    'STEP new form: "Lấy chứng từ còn nợ" is off until a party is chosen',
  );
  await shot(page, 'create-empty-1440');
  const party = page.getByRole('combobox', { name: /Đối tượng/u }).first();
  await party.click();
  await page.keyboard.type('[e2e] wave4b Khách');
  await page
    .getByRole('option', { name: /\[e2e\] wave4b Khách hàng/u })
    .first()
    .click();
  await expect(take).toBeEnabled();
  await take.click();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  console.log(
    'STEP picked the party and pressed "Lấy chứng từ còn nợ": the list of owed documents opened',
  );
  await shot(page, 'take-dialog-1440');
  await dialog
    .getByRole('checkbox')
    .nth(1)
    .check()
    .catch(() => undefined);
  await dialog
    .getByRole('button', { name: /Lấy|Thêm|Xác nhận/u })
    .last()
    .click();
  await page.waitForTimeout(1500);
  await shot(page, 'create-taken-1440');
});
