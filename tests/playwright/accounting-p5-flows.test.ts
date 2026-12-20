/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// P5: the accounting dimension on a fixed-asset card, against the running application.
//   The dimension switch (Accounts Settings `enableAccountingDimensions`) and the first dimension are turned on for the run and put back
//   as they were at the end, whatever happens (the old values are read first and restored in `afterAll`).
//   1  An [e2e] draft card gets a value of the dimension from its form; the card is opened again and shows the value.
//   2  The card is approved, one period of depreciation is booked from the schedule tab, and the depreciation entry carries the dimension.
//   3  The entry and the card are cancelled.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [KEEP=1]
//   pnpm exec playwright test tests/playwright/accounting-p5-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const keep = process.env.KEEP === '1';
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 1100 } });
const expect = baseExpect.configure({ timeout: 15_000 });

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
async function send(
  page: Page,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  return {
    status: response.status(),
    body: (await response.json().catch(() => ({}))) as Row,
  };
}
async function post(page: Page, path: string, data: unknown): Promise<Row> {
  const done = await send(page, 'post', path, data);
  expect(done.status, `${path} ${JSON.stringify(done.body).slice(0, 400)}`).toBeLessThan(300);
  return done.body.data as Row;
}
const step = (page: Page, type: string, id: string, name: string) =>
  send(
    page,
    'post',
    `documents/${type}/records/${id}/transitions/${name}`,
    name === 'cancel' ? { reason: '[e2e] cleanup' } : {},
  );
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({ has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]') })
    .first();

const MARK = `[e2e] TSCĐ P5 ${Date.now().toString(36).slice(-4)}`;
const made: { type: string; id: string }[] = [];
let before: { enabled: boolean; fieldname: string; id: string; active: boolean; label: string } | undefined;

async function accountId(page: Page, number: string): Promise<string> {
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'accountNumber', op: 'contains', value: number }]),
  );
  const found = (await get(page, `documents/account/records?filter=${filter}&limit=10`)) as unknown as { items: Row[] };
  return found.items.find((row) => row.accountNumber === number)!.id as string;
}
async function first(page: Page, type: string): Promise<Row> {
  return ((await get(page, `documents/${type}/records?limit=1`)) as unknown as { items: Row[] }).items[0]!;
}

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  // The settings go back first: they are what the run must never leave changed.
  if (before) {
    const dimension = await send(page, 'put', `documents/accountingDimension/records/${before.id}/active`, {
      active: before.active,
    });
    const settings = await send(page, 'put', 'accounting/settings', {
      enableAccountingDimensions: before.enabled,
    });
    console.log('restore', dimension.status, settings.status);
  }
  if (!keep)
    for (const item of [...made].reverse()) {
      const process = await page.request.get(`${applicationUrl}/api/documents/${item.type}/records/${item.id}/process`);
      const status = process.status() === 200 ? ((await process.json()) as { data: { status: string } }).data.status : 'gone';
      if (status === 'approved') await step(page, item.type, item.id, 'cancel');
      else if (status === 'draft' || item.type === 'item' || item.type === 'assetCategory')
        await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
    }
  await page.close();
});

test('the dimension on a card: saved from the form, shown again, carried by the depreciation entry', async ({ page }) => {
  test.setTimeout(240_000);
  // A page error fails the run: picking a value used to throw "Cannot access 'put' before initialization" (doc-screen/cells.tsx).
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page);

  // ---- turn the dimension on for the run, after taking note of how it is now
  const now = (await get(page, 'accounting/dimensions')) as { enabled: boolean; dimensions: Row[] };
  // Any dimension will do: the first one made.
  const dim = now.dimensions[0]!;
  before = { enabled: now.enabled, fieldname: dim.fieldname as string, id: dim.id as string, active: dim.active as boolean, label: dim.label as string };
  const settings = await send(page, 'put', 'accounting/settings', { enableAccountingDimensions: true });
  expect(settings.status, JSON.stringify(settings.body).slice(0, 300)).toBe(200);
  const activated = await send(page, 'put', `documents/accountingDimension/records/${before.id}/active`, { active: true });
  expect(activated.status, JSON.stringify(activated.body).slice(0, 300)).toBeLessThan(300);
  const on = (await get(page, 'accounting/dimensions')) as { enabled: boolean; dimensions: Row[] };
  expect(on.enabled).toBe(true);
  expect(on.dimensions.find((item) => item.id === before!.id)!.active).toBe(true);

  // ---- an [e2e] category, an item and a draft card
  const category = await post(page, 'documents/assetCategory/records', {
    values: { name: `${MARK} nhóm` },
    lines: {
      financeBooks: [{ values: { depreciationMethod: 'straightLine', totalNumberOfDepreciations: 60, frequencyOfDepreciation: 1 } }],
      accounts: [{
        values: {
          fixedAssetAccount: await accountId(page, '211'),
          accumulatedDepreciationAccount: await accountId(page, '2141'),
          depreciationExpenseAccount: await accountId(page, '6274'),
        },
      }],
    },
  });
  made.push({ type: 'assetCategory', id: category.id as string });
  const ref = await first(page, 'item');
  const uom = (await first(page, 'uom')).id;
  const item = await post(page, 'documents/item/records', {
    code: `E2E-${crypto.randomUUID().slice(0, 8)}`, // Item Code naming: the code is required (item.py:185)
    values: { name: `${MARK} máy`, uom, itemGroup: ref.itemGroup, itemType: 'service', isFixedAsset: true, assetCategory: category.id },
  });
  made.push({ type: 'item', id: item.id as string });
  const hall = (await get(page, `documents/location/records?filter=${encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: '[e2e] Xưởng' }]))}&limit=1`)) as unknown as { items: Row[] };
  const cost = (await get(page, `documents/costCenter/records?limit=1&filter=${encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: 'Phòng Kế toán' }]))}`)) as unknown as { items: Row[] };
  const card = await post(page, 'documents/asset/records', {
    values: {
      itemCode: item.id, assetName: `${MARK} thẻ`, location: hall.items[0]!.id, costCenter: cost.items[0]!.id,
      calculateDepreciation: true, purchaseDate: '2026-08-31', availableForUseDate: '2026-08-31', netPurchaseAmount: 60_000_000, assetQuantity: 1,
    },
    lines: { financeBooks: [{ values: { depreciationMethod: 'straightLine', totalNumberOfDepreciations: 60, frequencyOfDepreciation: 1, depreciationStartDate: '2026-09-30' } }] },
  });
  made.push({ type: 'asset', id: card.id as string });

  // ---- 1  the value is typed on the form and saved
  await page.goto(`${applicationUrl}/fixed-assets/assets/${card.id}`, { waitUntil: 'networkidle' });
  const dlg = drawer(page);
  await expect(dlg).toBeVisible({ timeout: 45_000 });
  await shot(page, 'p5-card-draft');
  // A draft card opens ready to type; the dimension cell is in the fold "Chiều kế toán", closed while nothing is chosen.
  await dlg.getByRole('button', { name: /Chiều kế toán/u }).first().click();
  await expect(dlg.getByText(before.label).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, 'p5-card-edit');
  // The first dimension is made of units of measure (its `documentType`): any unit will do.
  const chosen = await first(page, 'uom');
  const opener = dlg.getByLabel(before.label).first();
  await opener.click();
  await page.keyboard.type(String(chosen.name ?? chosen.code ?? '').slice(0, 12));
  await page.getByRole('option', { name: String(chosen.name) }).first().click();
  const trigger = dlg.getByRole('combobox', { name: before.label }).first();
  await expect(trigger).toContainText(String(chosen.name));
  await page.waitForTimeout(600);
  await shot(page, 'p5-card-picked');
  await dlg.getByRole('button', { name: /^Lưu nháp/u }).click();
  await expect
    .poll(async () => ((await get(page, `documents/asset/records/${card.id}`)) as Row)[before!.fieldname], { timeout: 20_000 })
    .toBe(chosen.id);

  // ---- open the card again: the value shows
  await page.goto(`${applicationUrl}/fixed-assets/assets/${card.id}`, { waitUntil: 'networkidle' });
  await expect(drawer(page)).toBeVisible({ timeout: 45_000 });
  await expect(drawer(page).getByText(String(chosen.name ?? chosen.code)).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, 'p5-card-reopened');

  // ---- 2  approve, book one period, the entry carries the dimension
  const approved = await step(page, 'asset', card.id as string, 'submit');
  expect(approved.status, JSON.stringify(approved.body).slice(0, 300)).toBeLessThan(300);
  await page.reload({ waitUntil: 'networkidle' });
  await drawer(page).getByRole('tab', { name: /Lịch khấu hao/u }).first().click();
  const book = drawer(page).locator('[data-slot=asset-schedule-book]').first();
  await expect(book).toBeVisible({ timeout: 30_000 });
  await book.locator('[data-action=asset-book-depreciation]').first().click();
  await expect(book.locator('a[href*="journal"]').first()).toBeVisible({ timeout: 30_000 });
  const schedule = (await get(page, `accounting/assetSchedule?asset=${card.id}`)) as unknown as { schedules: Row[] };
  const booked = (schedule.schedules[0]!.rows as Row[]).filter((row) => row.journalEntry);
  expect(booked).toHaveLength(1);
  const entryId = booked[0]!.journalEntry as string;
  await shot(page, 'p5-schedule-booked');
  made.push({ type: 'journalEntry', id: entryId });
  const ledger = (await get(page, `documents/journalEntry/records/${entryId}`)) as Row;
  // The entry's lines name the dimension (a line of the entry holds `"<fieldname>":"<id>"`).
  expect(JSON.stringify(ledger)).toContain(`"${before.fieldname}":"${chosen.id}"`);

  // ---- 3  cancel the entry, then the card
  const cancelled = await step(page, 'journalEntry', entryId, 'cancel');
  expect(cancelled.status, JSON.stringify(cancelled.body).slice(0, 300)).toBeLessThan(300);
  expect(pageErrors).toEqual([]);
});
