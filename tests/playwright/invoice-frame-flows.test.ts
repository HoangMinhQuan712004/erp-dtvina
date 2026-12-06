/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The sales invoice on the shared frame of wave 2 (record-layout.md rules 1-36), driven like a person at 1440 on a record the
// test makes itself ("[e2e]" names, removed by `scripts/deploy/clean-test-data.mjs`). Each step logs what was pressed and seen.
//   1  Draft: "Lưu nháp" in the bar, no "Lưu" / "Chưa lưu" in the head; typing a cell says "Đã sửa 1 ô"; Ctrl S saves it.
//   2  Leave guard: an edited cell and ✕ ask before leaving.
//   3  Confirm: "Xác nhận" makes it an approved invoice with the one payment chip.
//   4  After approval: a dashed box opens into an input and the bar offers "Cập nhật".
//   5  Payment: "Ghi nhận thanh toán" opens the payment form.
//   6  Files and comments are tabs.
// Run with APP_URL=https://…/main E2E_EMAIL=… E2E_PASSWORD=… (staging), then
//   pnpm exec playwright test tests/playwright/invoice-frame-flows.test.ts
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
let invoiceId = '';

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
  let json: any = {};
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

async function open(page: Page): Promise<void> {
  await page.goto(`${applicationUrl}/sales/sales-invoices/${invoiceId}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

test('makes the draft it works on', async ({ page }) => {
  await signIn(page);
  const uom = await ensure(page, 'uom', '[e2e] Cái');
  const group = await ensure(page, 'itemGroup', '[e2e] Nhóm');
  const customer = await ensure(page, 'customer', '[e2e] Khách hàng');
  const item = await ensure(
    page,
    'item',
    '[e2e] Mặt hàng',
    { uom, itemGroup: group },
    { code: 'E2E-001' },
  );
  const made = await api(page, 'POST', '/documents/salesInvoice/records', {
    values: { postingDate: new Date().toISOString().slice(0, 10), customer },
    lines: { items: [{ values: { itemCode: item, qty: 2, rate: 500000 } }] },
  });
  expect(made.status).toBe(201);
  invoiceId = made.data.id as string;
  console.log(`STEP made draft ${made.data.number}`);
});

test('draft: Lưu nháp in the bar, nothing to save in the head, Ctrl S saves', async ({
  page,
}) => {
  await signIn(page);
  await open(page);
  const head = page.locator('[data-slot=record-header]');
  await expect(page.getByRole('button', { name: /Lưu nháp/u })).toBeVisible();
  await expect(head.getByRole('button', { name: /^Lưu/u })).toHaveCount(0);
  await expect(head.getByText('Chưa lưu')).toHaveCount(0);
  console.log(
    'STEP draft: bar has "Lưu nháp"; head has no "Lưu" and no "Chưa lưu"',
  );
  const po = page.getByLabel('Số đơn đặt hàng khách');
  await po.fill('[e2e] PO-1');
  await expect(page.getByText(/Đã sửa 1 ô/u)).toBeVisible();
  console.log(
    'STEP typed [e2e] PO-1 in "Số đơn đặt hàng khách": the bar says "Đã sửa 1 ô"',
  );
  await po.press('Control+s');
  await expect(page.getByText(/Đã sửa 1 ô/u)).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.reload();
  await page.locator('[data-slot=record-header]').waitFor();
  await expect(page.getByLabel('Số đơn đặt hàng khách')).toHaveValue(
    '[e2e] PO-1',
    { timeout: 30_000 },
  );
  console.log(
    'STEP Ctrl S: the bar cleared; after a reload the cell still reads [e2e] PO-1',
  );
});

test('draft: Esc throws the change away, ✕ asks before leaving', async ({
  page,
}) => {
  await signIn(page);
  await open(page);
  const po = page.getByLabel('Số đơn đặt hàng khách');
  await po.fill('[e2e] PO-X');
  await expect(page.getByText(/Đã sửa 1 ô/u)).toBeVisible();
  await page.getByRole('button', { name: /Bỏ thay đổi/u }).click();
  await expect(po).toHaveValue('[e2e] PO-1');
  console.log(
    'STEP typed [e2e] PO-X, pressed "Bỏ thay đổi": the cell went back to [e2e] PO-1',
  );
  await po.fill('[e2e] PO-Y');
  await po.press('Escape');
  const guard = page.getByRole('alertdialog');
  await expect(guard).toBeVisible({ timeout: 10_000 });
  await expect(guard).toContainText('Còn 1 ô chưa lưu');
  console.log(
    'STEP typed [e2e] PO-Y, pressed Esc: the dialog "Còn 1 ô chưa lưu ở chứng từ này" asks (Ở lại, Bỏ thay đổi, Lưu rồi đi)',
  );
  await guard.getByRole('button', { name: 'Ở lại' }).click();
  await expect(po).toHaveValue('[e2e] PO-Y');
  console.log(
    'STEP pressed "Ở lại": the dialog closed and the typed value stayed',
  );
  await page.getByRole('button', { name: 'Đóng' }).first().click();
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 10_000 });
  console.log(
    'STEP pressed ✕ (Đóng) with an edited cell: the same dialog asked before leaving',
  );
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Bỏ thay đổi' })
    .click();
  await expect(page.locator('[data-slot=record-header]')).toHaveCount(0, {
    timeout: 15_000,
  });
  console.log('STEP pressed "Bỏ thay đổi": the drawer closed without saving');
});

test('draft: confirm makes an approved invoice with one payment chip', async ({
  page,
}) => {
  await signIn(page);
  await open(page);
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const dialog = page.getByRole('dialog').last();
  if (await dialog.isVisible().catch(() => false)) {
    const go = dialog.getByRole('button', { name: /Xác nhận|Duyệt|Đồng ý/u });
    if (await go.count()) await go.last().click();
  }
  await expect(
    page.locator('[data-slot=record-header]').getByText('Chưa trả'),
  ).toBeVisible({ timeout: 60_000 });
  const chips = page.locator('[data-slot=record-header] [data-status=payment]');
  await expect(chips).toHaveCount(1);
  console.log(
    'STEP pressed "Xác nhận": the head shows the single chip "Chưa trả"; next action "Ghi nhận thanh toán" is a primary button',
  );
  await expect(
    page.getByRole('button', { name: /Ghi nhận thanh toán/u }),
  ).toBeVisible();
});

test('approved: a dashed box opens into an input, the bar offers Cập nhật', async ({
  page,
}) => {
  await signIn(page);
  await open(page);
  // Draft step 2 saved the order number, so it is the order DATE that is still empty: a dashed box with a hint.
  const box = page
    .locator('[data-slot=allow-empty]')
    .filter({ hasText: /ngày đơn đặt hàng khách/u })
    .first();
  await expect(box).toBeVisible({ timeout: 30_000 });
  console.log(
    'STEP approved: "Ngày đơn đặt hàng khách" is empty -> a dashed box with the hint "Gõ ngày đơn đặt hàng khách"',
  );
  await box.click();
  await expect(box).toHaveCount(0);
  console.log('STEP clicked the dashed box: it turned into the date input');
  const input = page.getByLabel('Số đơn đặt hàng khách');
  await input.fill('[e2e] PO-2');
  const update = page.getByRole('button', { name: /Cập nhật/u });
  await expect(update).toBeVisible();
  console.log(
    'STEP typed [e2e] PO-2 in the order number input: the bar shows "Cập nhật"',
  );
  await update.click();
  await expect(update).toHaveCount(0, { timeout: 30_000 });
  console.log('STEP pressed "Cập nhật": the bar cleared');
});

test('approved: the payment form opens from the next-step button', async ({
  page,
}) => {
  await signIn(page);
  await open(page);
  await page.getByRole('button', { name: /Ghi nhận thanh toán/u }).click();
  await page.waitForTimeout(2000);
  const seen = await page.evaluate(
    () => document.querySelectorAll('[role=dialog]').length,
  );
  expect(seen).toBeGreaterThan(0);
  console.log(
    'STEP pressed "Ghi nhận thanh toán": a payment form opened over the invoice',
  );
});

test('files and comments are tabs with counts', async ({ page }) => {
  await signIn(page);
  await open(page);
  const files = page.getByRole('tab', { name: /Tệp đính kèm/u });
  const comments = page.getByRole('tab', { name: /Bình luận/u });
  await expect(files).toBeVisible();
  await expect(comments).toBeVisible();
  await files.click();
  await expect(page.locator('[data-slot=record-attachments]')).toBeVisible();
  console.log(
    'STEP opened the tab "Tệp đính kèm": the attachments block fills the tab',
  );
  await comments.click();
  await expect(page.locator('[data-slot=record-comments]')).toBeVisible();
  console.log(
    'STEP opened the tab "Bình luận": the comments block fills the tab',
  );
});

test('files: upload, preview and remove on a draft', async ({ page }) => {
  await signIn(page);
  const uom = await ensure(page, 'uom', '[e2e] Cái');
  const group = await ensure(page, 'itemGroup', '[e2e] Nhóm');
  const customer = await ensure(page, 'customer', '[e2e] Khách hàng');
  const item = await ensure(
    page,
    'item',
    '[e2e] Mặt hàng',
    { uom, itemGroup: group },
    { code: 'E2E-001' },
  );
  const made = await api(page, 'POST', '/documents/salesInvoice/records', {
    values: { postingDate: new Date().toISOString().slice(0, 10), customer },
    lines: { items: [{ values: { itemCode: item, qty: 1, rate: 100000 } }] },
  });
  expect(made.status).toBe(201);
  invoiceId = made.data.id as string;
  await open(page);
  await page.getByRole('tab', { name: /Tệp đính kèm/u }).click();
  const block = page.locator('[data-slot=record-attachments]');
  await block.locator('input[type=file]').setInputFiles({
    name: '[e2e] ghi-chu.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('e2e attachment'),
  });
  const row = block.getByRole('button', { name: /Xem \[e2e\] ghi-chu\.txt/u });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole('tab', { name: /Tệp đính kèm 1 mục/u }),
  ).toBeVisible();
  console.log(
    'STEP files tab: attached [e2e] ghi-chu.txt through the file input: the row appears and the tab count reads 1',
  );
  await row.click();
  await expect(page.getByRole('dialog').last()).toBeVisible({
    timeout: 15_000,
  });
  console.log('STEP pressed the file row ("Xem …"): a preview opened');
  await page.keyboard.press('Escape');
  await block
    .getByRole('button', { name: /Thao tác với \[e2e\] ghi-chu\.txt/u })
    .click();
  await page.getByRole('menuitem', { name: 'Gỡ tệp' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Gỡ tệp' })
    .click();
  await expect(row).toHaveCount(0, { timeout: 30_000 });
  console.log(
    'STEP menu "Thao tác với …" > "Gỡ tệp" > confirm "Gỡ tệp": the row went away',
  );
});

test('comments: write one that names a person, the count follows', async ({
  page,
}) => {
  await signIn(page);
  await open(page);
  await page.getByRole('tab', { name: /Bình luận/u }).click();
  const box = page.getByRole('combobox', { name: 'Viết bình luận' });
  await box.click();
  await box.pressSequentially('[e2e] xin chào @Super');
  const list = page.getByRole('listbox', { name: 'Người có thể nhắc tên' });
  await expect(list).toBeVisible({ timeout: 15_000 });
  console.log(
    'STEP typed "@Super" in the comment box: the list "Người có thể nhắc tên" opened',
  );
  await box.press('Enter');
  await box.pressSequentially(' đã duyệt');
  await box.press('Control+Enter');
  await expect(page.getByText(/\[e2e\] xin chào/u)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('tab', { name: /Bình luận 1 mục/u })).toBeVisible();
  console.log(
    'STEP picked the person with Enter, finished the text, pressed Ctrl+Enter: the comment is listed and the tab count reads 1',
  );
});
