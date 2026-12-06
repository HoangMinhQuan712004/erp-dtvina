/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The journal entry (Phiếu kế toán) on the shared record frame of wave 4a (record-layout.md rules 1-36), driven like a person at
// 1440 on records the test makes itself ("[e2e]" remarks, removed by `scripts/deploy/clean-test-data.mjs`). Each step logs what was
// pressed and seen.
//   1  Draft: tabs "Định khoản N", "Bút toán", files, comments, log; no folded card; the required row holds the date and the purpose.
//   2  Typing the purpose says "Đã sửa"; Ctrl S saves it and the purpose becomes the line under the code.
//   3  Leave guard: an edited box and ✕ ask before leaving.
//   4  An unbalanced draft is refused at "Xác nhận" and the Money group shows the gap in red.
//   5  A balanced draft is confirmed; the Money group says "Cân"; an empty after-approval field is a dashed box and "Cập nhật" appears.
//   6  Cancel from "…" asks first and ends as "Đã huỷ".
//   7  The draft's own tools: "Nhập nhanh", the template and the fill buttons.
//   8  Comments and files are tabs.
// Run with APP_URL=https://…/main E2E_EMAIL=… E2E_PASSWORD=… (staging), then
//   pnpm exec playwright test tests/playwright/journal-frame-flows.test.ts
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
const stamp = String(Date.now()).slice(-6);
let balancedId = '';
let unbalancedId = '';
let errorId = '';
let cancelId = '';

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

async function accountsToUse(page: Page): Promise<[string, string]> {
  const list = await api(page, 'GET', '/documents/account/records?limit=100');
  const usable = (list.data?.items ?? []).filter(
    (item: Record<string, unknown>) =>
      !item.isGroup &&
      item.active &&
      item.reportType === 'balanceSheet' &&
      (!item.accountType || item.accountType === 'equity'),
  );
  expect(usable.length).toBeGreaterThan(1);
  return [usable[0].id as string, usable[1].id as string];
}

async function makeEntry(
  page: Page,
  remark: string,
  credit: number,
): Promise<{ id: string; number: string }> {
  const [one, two] = await accountsToUse(page);
  const made = await api(page, 'POST', '/documents/journalEntry/records', {
    values: {
      voucherType: 'journalEntry',
      postingDate: new Date().toISOString().slice(0, 10),
      userRemark: remark,
    },
    lines: {
      accounts: [
        { values: { account: one, debitInAccountCurrency: 1000000 } },
        { values: { account: two, creditInAccountCurrency: credit } },
      ],
    },
  });
  expect(made.status).toBe(201);
  return { id: made.data.id as string, number: made.data.number as string };
}

async function open(page: Page, id: string): Promise<void> {
  await page.goto(`${applicationUrl}/accounting/journal-entries/${id}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

const bar = (page: Page) => page.locator('[data-slot=doc-bar]');

test('makes the drafts it works on', async ({ page }) => {
  await signIn(page);
  const balanced = await makeEntry(page, `[e2e] cân ${stamp}`, 1000000);
  const unbalanced = await makeEntry(page, `[e2e] lệch ${stamp}`, 400000);
  const toCancel = await makeEntry(page, `[e2e] huỷ ${stamp}`, 1000000);
  balancedId = balanced.id;
  unbalancedId = unbalanced.id;
  cancelId = toCancel.id;
  console.log(
    `STEP made drafts ${balanced.number}, ${unbalanced.number}, ${toCancel.number}`,
  );
});

test('1 draft: the tabs, no folded card, the required row', async ({
  page,
}) => {
  await signIn(page);
  await open(page, balancedId);
  const tabs = page.getByRole('tablist').first();
  for (const name of [
    /^Định khoản\s*2/u,
    /^Bút toán/u,
    /^Tệp đính kèm/u,
    /^Bình luận/u,
    /^Nhật ký/u,
  ])
    await expect(tabs.getByRole('tab', { name })).toBeVisible();
  console.log('STEP tabs Định khoản 2, Bút toán, Tệp đính kèm, Bình luận, Nhật ký');
  await expect(page.locator('[data-slot=doc-fold]')).toHaveCount(0);
  const required = page.locator('[data-slot=required-row]');
  await expect(
    required.locator('[data-doc-field=postingDate]'),
  ).toBeVisible();
  await expect(required.locator('[data-doc-field=userRemark]')).toBeVisible();
  await expect(
    page.locator('[data-slot=doc-totals] [data-total=debit]'),
  ).toContainText('1.000.000');
  await expect(
    page.locator('[data-slot=doc-totals] [data-total=difference]'),
  ).toContainText('Cân');
  await expect(bar(page)).toContainText('Lưu nháp');
  console.log('STEP no fold; required row has date and purpose; Money says Cân; bar has Lưu nháp');
});

test('2 typing the purpose says "Đã sửa" and Ctrl S saves it', async ({
  page,
}) => {
  await signIn(page);
  await open(page, balancedId);
  const box = page
    .locator('[data-slot=required-row] [data-doc-field=userRemark]')
    .locator('textarea, input')
    .first();
  await box.fill(`[e2e] cân đã sửa ${stamp}`);
  await expect(bar(page)).toContainText(/Đã sửa/u);
  await page.keyboard.press('Control+s');
  await expect(bar(page)).not.toContainText(/Đã sửa/u, { timeout: 20_000 });
  await page.reload();
  await page.locator('[data-slot=record-header]').waitFor();
  await expect(
    page.locator('[data-slot=record-header]'),
  ).toContainText(`cân đã sửa ${stamp}`);
  console.log('STEP typed in the purpose box: bar said Đã sửa; Ctrl S saved; after reload the head shows the purpose');
});

test('3 leave guard asks before ✕ when a box is edited', async ({ page }) => {
  await signIn(page);
  await open(page, balancedId);
  const box = page
    .locator('[data-slot=required-row] [data-doc-field=userRemark]')
    .locator('textarea, input')
    .first();
  await box.fill(`[e2e] chưa lưu ${stamp}`);
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Đóng|Close/u })
    .click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  console.log('STEP edited the purpose, pressed ✕: a question dialog opened');
  await page.keyboard.press('Escape');
});

test('4 an unbalanced draft is refused and the Money group shows the gap in red', async ({
  page,
}) => {
  await signIn(page);
  await open(page, unbalancedId);
  const gap = page.locator(
    '[data-slot=doc-totals] [data-total=difference]',
  );
  await expect(gap).toContainText('600.000');
  await expect(gap).toHaveClass(/text-destructive/u);
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Xác nhận/u })
    .click();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-slot=record-header]')).toContainText(
    /Nháp/u,
  );
  console.log('STEP unbalanced: gap 600.000 in red; pressed Xác nhận; it stayed a draft');
});

test('5 a balanced draft is confirmed; an empty after-approval field is a dashed box and "Cập nhật" appears', async ({
  page,
}) => {
  await signIn(page);
  await open(page, balancedId);
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Xác nhận/u })
    .click();
  // "Duyệt vĩnh viễn <số>?" (frappe's confirm before a submit): a dialog with the button "Duyệt".
  const sure = page.getByRole('dialog').filter({ hasText: /Duyệt vĩnh viễn/u });
  await sure.waitFor({ timeout: 15_000 });
  await sure.getByRole('button', { name: /^Duyệt$/u }).click();
  await expect(page.locator('[data-slot=record-header]')).toContainText(
    /Đã duyệt|Đã ghi sổ/u,
    { timeout: 30_000 },
  );
  await expect(
    page.locator('[data-slot=doc-totals] [data-total=difference]'),
  ).toContainText('Cân');
  // "Trả cho / Nhận từ" (`pay_to_recd_from`, allow_on_submit) is empty: a dashed box with a hint (rule 15).
  const row = page.locator('[data-doc-field=payToRecdFrom]');
  const empty = row.locator('[data-slot=allow-empty]');
  await expect(empty).toBeVisible();
  await empty.click();
  await row.locator('input, textarea').first().fill(`[e2e] ${stamp}`);
  await expect(bar(page)).toContainText(/Cập nhật/u);
  console.log('STEP confirmed; Money says Cân; pressed a dashed box: an input; the bar offers Cập nhật');
});

test('6 cancel asks first and ends cancelled', async ({ page }) => {
  await signIn(page);
  await open(page, cancelId);
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Xác nhận/u })
    .click();
  // "Duyệt vĩnh viễn <số>?" (frappe's confirm before a submit): a dialog with the button "Duyệt".
  const sure = page.getByRole('dialog').filter({ hasText: /Duyệt vĩnh viễn/u });
  await sure.waitFor({ timeout: 15_000 });
  await sure.getByRole('button', { name: /^Duyệt$/u }).click();
  await expect(page.locator('[data-slot=record-header]')).toContainText(
    /Đã duyệt|Đã ghi sổ/u,
    { timeout: 30_000 },
  );
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Thêm thao tác|Thao tác|More/u })
    .click();
  await page.getByRole('menuitem', { name: /Huỷ/u }).click();
  await page
    .getByRole('alertdialog')
    // "Huỷ <số>?" (frappe's "Permanently Cancel"): the question, then the red button "Huỷ".
    .getByRole('button', { name: /^Huỷ$/u })
    .last()
    .click();
  await expect(page.locator('[data-slot=record-header]')).toContainText(
    /Đã huỷ/u,
    { timeout: 30_000 },
  );
  console.log('STEP confirmed then cancelled from the menu: a question first, then the chip said Đã huỷ');
});

test('7 the new-entry form: Nhập nhanh, template and fill buttons are there', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
  await page
    .locator('[data-slot=required-row]')
    .waitFor({ timeout: 60_000 });
  await expect(
    page.getByRole('button', { name: /Nhập nhanh/u }),
  ).toBeVisible();
  await expect(page.locator('[data-slot=doc-fold]')).toHaveCount(0);
  await page.getByRole('button', { name: /Nhập nhanh/u }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  console.log('STEP new form: required row; Nhập nhanh opened its dialog');
  await page.keyboard.press('Escape');
});

test('8 comments and files are tabs', async ({ page }) => {
  await signIn(page);
  await open(page, unbalancedId);
  await page.getByRole('tab', { name: /^Bình luận/u }).click();
  const box = page.getByRole('combobox', { name: 'Viết bình luận' });
  await box.click();
  await box.pressSequentially(`[e2e] ghi chú ${stamp}`);
  await box.press('Control+Enter');
  await expect(page.getByText(`[e2e] ghi chú ${stamp}`)).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page.getByRole('tab', { name: /^Bình luận 1 mục/u }),
  ).toBeVisible();
  await page.getByRole('tab', { name: /^Tệp đính kèm/u }).click();
  await expect(
    page.getByRole('button', { name: /Thêm tệp/u }).first(),
  ).toBeVisible();
  console.log('STEP comment sent and shown in its tab; files tab shows "Thêm tệp"');
});

test('9 Esc discards what was typed and the purpose comes back', async ({
  page,
}) => {
  await signIn(page);
  await open(page, unbalancedId);
  const box = page
    .locator('[data-slot=required-row] [data-doc-field=userRemark]')
    .locator('textarea, input')
    .first();
  const before = await box.inputValue();
  await box.fill(`[e2e] sẽ bỏ ${stamp}`);
  await expect(bar(page)).toContainText(/Đã sửa/u);
  // The bar names the key: "Bỏ thay đổi  Esc". Pressed outside a box, so the key is the screen's, not the box's.
  await page.locator('[data-slot=record-header]').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Escape');
  await expect(bar(page)).not.toContainText(/Đã sửa/u, { timeout: 10_000 });
  await expect(box).toHaveValue(before);
  console.log('STEP typed in the purpose box; pressed Esc: the bar stopped saying Đã sửa and the old purpose came back');
});

test('10 Print is in the ... menu of an approved entry and opens the print screen', async ({
  page,
}) => {
  await signIn(page);
  await open(page, balancedId);
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Thêm thao tác|Thao tác|More/u })
    .click();
  await page.getByRole('menuitem', { name: /^In$/u }).click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 20_000 });
  console.log('STEP opened the ... menu of the approved entry, pressed In: the print dialog opened');
  await page.keyboard.press('Escape');
});

test('11 a server error on a line opens that line', async ({ page }) => {
  await signIn(page);
  const list = await api(page, 'GET', '/documents/account/records?limit=100');
  const items = (list.data?.items ?? []) as Record<string, unknown>[];
  const receivable = items.find((item) => item.accountType === 'receivable');
  const equity = items.find(
    (item) =>
      !item.isGroup && item.active && item.accountType === 'equity',
  );
  test.skip(!receivable || !equity, 'staging has no receivable account');
  // A receivable account without a party: the server refuses the confirm and names row 1.
  const made = await api(page, 'POST', '/documents/journalEntry/records', {
    values: {
      voucherType: 'journalEntry',
      postingDate: new Date().toISOString().slice(0, 10),
      userRemark: `[e2e] lỗi dòng ${stamp}`,
    },
    lines: {
      accounts: [
        { values: { account: receivable!.id, debitInAccountCurrency: 500000 } },
        { values: { account: equity!.id, creditInAccountCurrency: 500000 } },
      ],
    },
  });
  expect(made.status).toBe(201);
  errorId = made.data.id as string;
  await open(page, errorId);
  await page
    .locator('[data-slot=record-header]')
    .getByRole('button', { name: /Xác nhận/u })
    .click();
  const sure = page.getByRole('dialog').filter({ hasText: /Duyệt vĩnh viễn/u });
  await sure.waitFor({ timeout: 15_000 });
  await sure.getByRole('button', { name: /^Duyệt$/u }).click();
  await page.waitForTimeout(2500);
  await expect(page.locator('[data-slot=record-header]')).toContainText(/Nháp/u);
  // The refused line is open: its detail (side panel on a wide screen) shows the party box.
  await expect(
    page.locator('[data-slot=line-detail], [data-slot=doc-line-detail], [aria-expanded=true]').first(),
  ).toBeVisible();
  await page.screenshot({ path: 'storage/ui-workflow/wave4a/flow-error-line-1440.png' });
  console.log('STEP confirmed an entry whose receivable line has no party: it stayed a draft and the refused line is open');
});

test('12 the reference picker shows after the type of reference is chosen on a line', async ({
  page,
}) => {
  await signIn(page);
  await open(page, errorId || unbalancedId);
  const rows = page.locator('[data-slot=doc-lines] tbody tr');
  await rows.first().getByRole('button').first().click();
  await page.screenshot({ path: 'storage/ui-workflow/wave4a/flow-ref-open-1440.png' });
  const type = page.getByRole('combobox', { name: /Loại tham chiếu/u }).first();
  await type.click();
  await page.getByRole('option').first().click();
  await expect(
    page.getByRole('combobox', { name: /Chứng từ tham chiếu|Số chứng từ tham chiếu|Tham chiếu/u }).first(),
  ).toBeVisible({ timeout: 15_000 });
  console.log('STEP opened the first line, chose a type of reference: the picker for the voucher appeared');
});
