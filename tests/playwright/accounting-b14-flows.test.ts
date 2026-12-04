/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// U11-B14 flows against the running application (ERPNext journal_entry_template, auto_repeat.js, subscription.js):
//   1  A journal entry form: "Từ mẫu" picks a template and fills the account rows at once (no dialog, no warning). Then an approved journal entry's menu offers "Lặp định kỳ", which opens
//      Frappe's box (frequency, start date, end date); "OK" saves the auto repeat at once and the record shows its tabs (no "Tạo ngay").
//   2  A subscription: its "Thao tác" menu cancels it after a confirmation, and the status reads "Đã huỷ".
// Everything it makes is marked "[e2e]" and removed or cancelled at the end. Run with APP_URL=http://127.0.0.1:13100/main
// E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-b14-flows.test.ts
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

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function write(
  page: Page,
  method: 'post' | 'delete',
  path: string,
  data?: unknown,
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

const idOfUrl = (page: Page): string =>
  new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;

const made: { type: string; id: string }[] = [];
let template = '';
let source = '';
let subscription = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  const accounts = (
    (await get(page, 'documents/account/records?limit=100')).items as Row[]
  ).filter(
    (row) =>
      row.isGroup === false &&
      row.active &&
      !['receivable', 'payable'].includes(row.accountType),
  );
  expect(accounts.length).toBeGreaterThan(1);
  template = (
    await write(page, 'post', 'documents/journalEntryTemplate/records', {
      values: {
        name: '[e2e] Mẫu b14 flows',
        voucherType: 'journalEntry',
        isOpening: false,
      },
      lines: {
        accounts: [
          { values: { account: accounts[0]!.id } },
          { values: { account: accounts[1]!.id } },
        ],
      },
    })
  ).id as string;
  made.push({ type: 'journalEntryTemplate', id: template });
  // An entry already on an auto repeat is refused a second one, so take one that no repeat names.
  const used = new Set(
    (
      (await get(page, 'documents/autoRepeat/records?limit=100')).items as Row[]
    ).map((row) => row.referenceDocument),
  );
  const entries = (
    (await get(page, 'documents/journalEntry/records?limit=50')).items as Row[]
  ).filter((row) => row.status === 'approved' && !used.has(row.id));
  expect(
    entries.length,
    'an approved journal entry must exist',
  ).toBeGreaterThan(0);
  source = entries[0]!.id as string;
  const item = (
    (await get(page, 'documents/item/records?limit=1')).items as Row[]
  )[0]!.id;
  const customers = (
    (await get(page, 'documents/customer/records?limit=50')).items as Row[]
  ).filter((row) => String(row.name).startsWith('[e2e]'));
  expect(customers.length, 'an [e2e] customer must exist').toBeGreaterThan(0);
  const plan = (
    await write(page, 'post', 'documents/subscriptionPlan/records', {
      values: {
        name: `[e2e] Gói b14 flows ${Date.now()}`, // a subscription cannot be deleted, so its plan stays: the name is new each run
        currency: 'VND',
        item,
        priceDetermination: 'fixedRate',
        cost: 1_000_000,
        billingInterval: 'month',
        billingIntervalCount: 1,
      },
    })
  ).id as string;
  made.push({ type: 'subscriptionPlan', id: plan });
  subscription = (
    await write(page, 'post', 'documents/subscription/records', {
      values: {
        partyType: 'customer',
        party: customers[0]!.id,
        startDate: new Date().toISOString().slice(0, 10),
      },
      lines: { plans: [{ values: { plan, qty: 1 } }] },
    })
  ).id as string;
  made.push({ type: 'subscription', id: subscription });
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  // The subscription is cancelled (it may already be), then everything made is deleted when the server allows it.
  await page.request.post(
    `${applicationUrl}/api/accounting/subscriptions/${subscription}/cancel`,
    {
      data: {},
      headers: writeHeaders(),
    },
  );
  for (const item of made.reverse())
    await page.request.delete(
      `${applicationUrl}/api/documents/${item.type}/records/${item.id}`,
      {
        headers: writeHeaders(),
      },
    );
  await page.close();
});

test('"Từ mẫu" fills the rows at once, and an approved entry offers "Lặp định kỳ"', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
  await page
    .locator('[data-action=journal-from-template]')
    .click({ timeout: 40_000 });
  // As the `from_template` field of ERPNext: picking a template loads its rows at once, with no dialog, no warning and no undo.
  await page.getByRole('option', { name: /\[e2e\] Mẫu b14 flows/u }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByText('Hoàn tác')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/erp2-u11f/flow-template-picked.png' });
  // Picking again replaces the rows at once, the same way.
  await page.locator('[data-action=journal-from-template]').click();
  await page.getByRole('option', { name: /\[e2e\] Mẫu b14 flows/u }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // The approved entry's menu: "Lặp định kỳ" opens the form with the entry as the source.
  await page.goto(`${applicationUrl}/accounting/journal-entries/${source}`);
  await page
    .getByRole('button', { name: 'Thao tác khác' })
    .first()
    .click({ timeout: 40_000 });
  await page.getByRole('menuitem', { name: 'Lặp định kỳ' }).click();
  // Frappe's box (`new_auto_repeat_prompt`): frequency (required, empty), start date (today), end date; "OK" saves at once.
  const box = page
    .locator('[role=dialog]')
    .filter({ has: page.locator('[data-slot=repeat-dialog]') });
  await expect(box).toBeVisible({ timeout: 20_000 });
  await box.getByRole('button', { name: 'OK' }).click();
  await expect(box.getByText('Bắt buộc nhập.')).toBeVisible();
  await box.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Hàng tháng' }).click();
  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/repeat-box.png` });
  await box.getByRole('button', { name: 'OK' }).click();
  await expect(box).toHaveCount(0, { timeout: 30_000 });
  // The entry now offers "Xem lặp định kỳ" instead; the record has its tabs and no "Tạo ngay" (auto_repeat.js has none).
  await page
    .getByRole('button', { name: 'Thao tác khác' })
    .first()
    .click({ timeout: 40_000 });
  await expect(
    page.getByRole('menuitem', { name: 'Lặp định kỳ', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Xem lặp định kỳ' }).click();
  await expect(page).toHaveURL(/auto-repeats\/[0-9a-f-]{36}/u, {
    timeout: 30_000,
  });
  const repeat = idOfUrl(page);
  made.push({ type: 'autoRepeat', id: repeat });
  await expect(page.getByRole('tab', { name: 'Lịch dự kiến' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('button', { name: 'Tạo ngay' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Lịch dự kiến' }).click();
  await expect(page.getByText(/^1$/u).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'Các lần chạy' }).click();
  await expect(page.getByText('Chưa chạy lần nào')).toBeVisible();
  // Switch it off again: delete the repeat so the source is free (the cleanup deletes it too).
  await write(page, 'delete', `documents/autoRepeat/records/${repeat}`);
  made.pop();
});

test('a subscription is cancelled from its "Thao tác" menu after a confirmation', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/subscriptions/${subscription}`);
  await page
    .getByRole('button', { name: 'Thao tác' })
    .first()
    .click({ timeout: 40_000 });
  await page.getByRole('menuitem', { name: 'Huỷ thuê bao' }).click();
  await expect(page.getByText('Huỷ thuê bao này?')).toBeVisible();
  await page.getByRole('button', { name: 'Không huỷ' }).click();
  await expect(page.getByText('Huỷ thuê bao này?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Thao tác' }).first().click();
  await page.getByRole('menuitem', { name: 'Huỷ thuê bao' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Huỷ thuê bao' })
    .click();
  await expect(page.getByText('Đã huỷ').first()).toBeVisible({
    timeout: 30_000,
  });
  // The page shows "Đã huỷ" as the request goes out; the stored status follows a moment later (PostgreSQL in Docker, 2026-12-04).
  await expect(async () => {
    const record = await get(
      page,
      `documents/subscription/records/${subscription}`,
    );
    expect(record.subscriptionStatus).toBe('cancelled');
  }).toPass({ timeout: 20_000 });
});
