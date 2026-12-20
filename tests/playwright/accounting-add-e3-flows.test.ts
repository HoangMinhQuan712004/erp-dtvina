/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// add-e3 flows against the running application (ERPNext asset.js buttons, transaction.js `make_payment_request_with_schedule`,
// accounts_settings.json). Everything it makes is marked "[e2e]" and removed or cancelled at the end; the two settings it turns are put
// back as they were.
//   1  An approved card that does not calculate its depreciation: "Thao tác" has "Phiếu khấu hao"; it opens the journal entry form with
//      the voucher type Depreciation Entry and two lines that name the card, nothing saved.
//   2  An approved card of a category that keeps capital work in progress: "Thao tác" has "Sổ cái", which opens the general ledger on it.
//   3  An approved sales invoice with two payment schedule rows: "Yêu cầu thanh toán" asks which rows (both ticked), one is unticked, and
//      a saved draft request of the other row opens. With both settings off the click opens the unsaved form and nothing is saved.
//   4  Thiết lập: the two switches of "Yêu cầu thanh toán" are saved and read again after a reload.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [ONLY=1440] [KEEP=1]
//   pnpm exec playwright test tests/playwright/accounting-add-e3-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const only = process.env.ONLY;
const keep = process.env.KEEP === '1';
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000 });
const expect = baseExpect.configure({ timeout: 20_000 });

const origin = () => new URL(applicationUrl!).origin;
type Row = Record<string, any>;
const MARK = `[e2e] add-e3 ${Date.now().toString(36).slice(-4)}`;

const profiles = [
  { name: '1440 mouse light', viewport: { width: 1440, height: 1100 }, touch: false, scheme: 'light' as const },
  { name: '1440 mouse dark', viewport: { width: 1440, height: 1100 }, touch: false, scheme: 'dark' as const },
  { name: '1024 mouse light', viewport: { width: 1024, height: 900 }, touch: false, scheme: 'light' as const },
  { name: '1024 mouse dark', viewport: { width: 1024, height: 900 }, touch: false, scheme: 'dark' as const },
  { name: '768 touch light', viewport: { width: 768, height: 1024 }, touch: true, scheme: 'light' as const },
  { name: '768 touch dark', viewport: { width: 768, height: 1024 }, touch: true, scheme: 'dark' as const },
  { name: '390 touch light', viewport: { width: 390, height: 844 }, touch: true, scheme: 'light' as const },
  { name: '390 touch dark', viewport: { width: 390, height: 844 }, touch: true, scheme: 'dark' as const },
];

async function signIn(page: Page) {
  const response = await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: origin() },
  });
  expect(response.status()).toBe(200);
}
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
async function send(page: Page, method: 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown) {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  return { status: response.status(), body: (await response.json().catch(() => ({}))) as Row };
}
async function post(page: Page, path: string, data: unknown): Promise<Row> {
  const done = await send(page, 'post', path, data);
  expect(done.status, `${path} ${JSON.stringify(done.body).slice(0, 500)}`).toBeLessThan(300);
  return done.body.data as Row;
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
const step = (page: Page, type: string, id: string, name: string) =>
  send(page, 'post', `documents/${type}/records/${id}/transitions/${name}`, name === 'cancel' ? { reason: '[e2e] cleanup' } : {});
const filterOf = (field: string, op: string, value: string) =>
  encodeURIComponent(JSON.stringify([{ field, op, value }]));
async function accountId(page: Page, number: string): Promise<string> {
  const found = (await get(page, `documents/account/records?filter=${filterOf('accountNumber', 'contains', number)}&limit=10`)) as Row;
  return (found.items as Row[]).find((row) => row.accountNumber === number)!.id as string;
}
/** An account of the type "capital work in progress" that postings may use (the category refuses any other). */
async function cwipAccount(page: Page): Promise<string> {
  const found = (await get(page, `documents/account/records?filter=${filterOf('accountType', 'eq', 'capitalWorkInProgress')}&limit=20`)) as Row;
  const account = (found.items as Row[]).find((row) => !row.isGroup) ?? (found.items as Row[])[0];
  expect(account, 'an account of type capitalWorkInProgress').toBeTruthy();
  return account!.id as string;
}
async function first(page: Page, type: string): Promise<Row> {
  return ((await get(page, `documents/${type}/records?limit=1`)) as Row).items[0] as Row;
}
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({ has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]') })
    .first();

interface Data {
  plainCard: string;
  cwipCard: string;
  invoice: string;
}
const made: { type: string; id: string }[] = [];
let data: Promise<Data> | undefined;
let settingsBefore: Row | undefined;

async function itemOf(page: Page, categoryId: string, name: string, extra: Row = {}): Promise<string> {
  const ref = await first(page, 'item');
  const uom = (await first(page, 'uom')).id;
  const item = await post(page, 'documents/item/records', {
    code: `E2E-${crypto.randomUUID().slice(0, 8)}`, // Item Code naming: the code is required (item.py:185)
    values: { name: `${MARK} ${name}`, uom, itemGroup: ref.itemGroup, itemType: 'service', isFixedAsset: true, assetCategory: categoryId, ...extra },
  });
  made.push({ type: 'item', id: item.id as string });
  return item.id as string;
}
const placeOf = async (page: Page) => ({
  hall: (((await get(page, `documents/location/records?filter=${filterOf('name', 'contains', '[e2e] Xưởng')}&limit=1`)) as Row).items as Row[])[0]!.id as string,
  cost: (((await get(page, `documents/costCenter/records?limit=1&filter=${filterOf('name', 'contains', 'Phòng Kế toán')}`)) as Row).items as Row[])[0]!.id as string,
});

/** A card that does not calculate its depreciation, approved. */
async function plainCardOf(page: Page, categoryId: string): Promise<string> {
  const item = await itemOf(page, categoryId, 'thẻ thường');
  const { hall, cost } = await placeOf(page);
  const card = await post(page, 'documents/asset/records', {
    values: {
      itemCode: item, assetName: `${MARK} thẻ thường`, location: hall, costCenter: cost,
      calculateDepreciation: false, purchaseDate: '2026-08-31', availableForUseDate: '2026-08-31', netPurchaseAmount: 60_000_000, assetQuantity: 1,
    },
  });
  made.push({ type: 'asset', id: card.id as string });
  const approved = await step(page, 'asset', card.id as string, 'submit');
  expect(approved.status, JSON.stringify(approved.body).slice(0, 400)).toBeLessThan(300);
  return card.id as string;
}

/** A card of a category that keeps capital work in progress: it comes from an approved purchase invoice, as ERPNext asks. */
async function cwipCardOf(page: Page, categoryId: string): Promise<string> {
  const item = await itemOf(page, categoryId, 'thẻ xây dựng dở dang', { autoCreateAssets: true, assetNamingSeries: 'TS-' });
  const { hall, cost } = await placeOf(page);
  const supplier = (await first(page, 'supplier')).id;
  const bill = await post(page, 'documents/purchaseInvoice/records', {
    // The company's currency: the first supplier of the development database may bill in USD, which needs an exchange rate the test does not own.
    values: { supplier, postingDate: '2026-08-31', currency: 'VND' },
    lines: { items: [{ values: { itemCode: item, qty: 1, rate: 5_000_000, assetLocation: hall, costCenter: cost } }] },
  });
  made.push({ type: 'purchaseInvoice', id: bill.id as string });
  const billed = await step(page, 'purchaseInvoice', bill.id as string, 'submit');
  expect(billed.status, JSON.stringify(billed.body).slice(0, 400)).toBeLessThan(300);
  // The invoice makes its card after it is approved; wait for it.
  let card: Row | undefined;
  await expect
    .poll(async () => {
      const recent = (await get(page, 'documents/asset/records?limit=30&sort=-createdAt')) as Row;
      card = (recent.items as Row[]).find((row) => row.purchaseInvoice === bill.id);
      return Boolean(card);
    }, { timeout: 60_000 })
    .toBe(true);
  made.push({ type: 'asset', id: card!.id as string });
  // The card the invoice makes has no available-for-use date, which ERPNext requires before it is submitted (asset.py:415).
  const dated = await send(page, 'patch', `documents/asset/records/${card!.id as string}`, { values: { availableForUseDate: '2026-08-31' } });
  expect(dated.status, JSON.stringify(dated.body).slice(0, 400)).toBeLessThan(300);
  const approved = await step(page, 'asset', card!.id as string, 'submit');
  expect(approved.status, JSON.stringify(approved.body).slice(0, 400)).toBeLessThan(300);
  return card!.id as string;
}

function prepare(page: Page): Promise<Data> {
  data ??= (async () => {
    const accounts = async (cwip: boolean) => ({
      fixedAssetAccount: await accountId(page, '211'),
      accumulatedDepreciationAccount: await accountId(page, '2141'),
      depreciationExpenseAccount: await accountId(page, '6274'),
      ...(cwip ? { capitalWorkInProgressAccount: await cwipAccount(page) } : {}),
    });
    const plainCategory = await post(page, 'documents/assetCategory/records', {
      values: { name: `${MARK} nhóm thường` },
      lines: { accounts: [{ values: await accounts(false) }] },
    });
    made.push({ type: 'assetCategory', id: plainCategory.id as string });
    const cwipCategory = await post(page, 'documents/assetCategory/records', {
      values: { name: `${MARK} nhóm xây dựng dở dang`, enableCwipAccounting: true },
      lines: { accounts: [{ values: await accounts(true) }] },
    });
    made.push({ type: 'assetCategory', id: cwipCategory.id as string });
    const plainCard = await plainCardOf(page, plainCategory.id as string);
    const cwipCard = await cwipCardOf(page, cwipCategory.id as string);

    // A sales invoice with two payment schedule rows: a copy of an approved one, with the 50/50 terms template.
    const half = (await get(page, `documents/paymentTermsTemplate/records?filter=${filterOf('name', 'contains', '50%')}&limit=5`)) as Row;
    const source = (await get(page, `documents/salesInvoice/records?limit=1&filter=${filterOf('number', 'eq', 'HDB-2026-00462')}`)) as Row;
    const copy = await post(page, `documents/salesInvoice/records/${source.items[0].id}/duplicate`, {});
    made.push({ type: 'salesInvoice', id: copy.id as string });
    const changed = await send(page, 'patch', `documents/salesInvoice/records/${copy.id}`, {
      values: { paymentTermsTemplate: half.items[0].id },
    });
    expect(changed.status, JSON.stringify(changed.body).slice(0, 500)).toBeLessThan(300);
    const approved = await step(page, 'salesInvoice', copy.id as string, 'submit');
    expect(approved.status, JSON.stringify(approved.body).slice(0, 500)).toBeLessThan(300);
    return { plainCard, cwipCard, invoice: copy.id as string };
  })();
  return data;
}

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  if (settingsBefore)
    console.log(
      'restore settings',
      (await send(page, 'put', 'accounting/settings', {
        fetchPaymentScheduleInPaymentRequest: settingsBefore.fetchPaymentScheduleInPaymentRequest,
        createPrInDraftStatus: settingsBefore.createPrInDraftStatus,
      })).status,
    );
  if (!keep) {
    const requests = (await get(page, `documents/paymentRequest/records?limit=50&filter=${filterOf('referenceName', 'eq', (await data)?.invoice ?? 'none')}`).catch(() => ({ items: [] }))) as Row;
    for (const request of (requests.items ?? []) as Row[])
      made.push({ type: 'paymentRequest', id: request.id as string });
    for (const item of [...made].reverse()) {
      const process = await page.request.get(`${applicationUrl}/api/documents/${item.type}/records/${item.id}/process`);
      const status = process.status() === 200 ? ((await process.json()) as { data: { status: string } }).data.status : 'gone';
      if (status === 'approved') await step(page, item.type, item.id, 'cancel');
      if (status === 'draft' || item.type === 'item' || item.type === 'assetCategory')
        await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
    }
  }
  await page.close();
});

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`add e3 ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots) await page.screenshot({ path: `${shots}/${name}-${slug}.png` });
    };

    test('a card that does not calculate: "Phiếu khấu hao" opens the unsaved entry', async ({ page }) => {
      test.setTimeout(240_000);
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(String(error)));
      await signIn(page);
      const { plainCard } = await prepare(page);
      await page.goto(`${applicationUrl}/fixed-assets/assets/${plainCard}`, { waitUntil: 'networkidle' });
      await expect(drawer(page)).toBeVisible({ timeout: 45_000 });
      await drawer(page).locator('[data-action=asset-actions]').first().click();
      await expect(page.locator('[data-action=asset-entry]')).toBeVisible();
      // A card of a category without capital work in progress has no "Sổ cái".
      await expect(page.locator('[data-action=asset-ledger]')).toHaveCount(0);
      await shot(page, 'asset-menu');
      const latest = async () => (((await get(page, 'documents/journalEntry/records?limit=1&sort=-createdAt')) as Row).items[0] as Row | undefined)?.id;
      const before = await latest();
      await page.locator('[data-action=asset-entry]').click();
      await expect(page).toHaveURL(/journal-entries\/new/u, { timeout: 30_000 });
      const form = page.locator('[data-slot=journal-create-drawer]');
      await expect(form).toBeVisible({ timeout: 30_000 });
      // The two lines name the card and the type is Depreciation Entry.
      await expect(form.getByRole('combobox', { name: /^Loại phiếu/u })).toContainText(/Phiếu khấu hao/u, { timeout: 30_000 });
      await expect(form.getByRole('combobox', { name: 'Tài khoản 1' })).toContainText(/6274/u);
      await expect(form.getByRole('combobox', { name: 'Tài khoản 2' })).toContainText(/2141/u);
      // No amount is filled: the person types the figure.
      await expect(form.getByRole('textbox', { name: 'Nợ 1' })).toHaveValue('');
      await expect(form.getByRole('textbox', { name: 'Có 2' })).toHaveValue('');
      await shot(page, 'entry-draft');
      expect(await overflow(page)).toBe(true);
      // Nothing was saved by opening it.
      expect(await latest()).toBe(before);
      expect(pageErrors).toEqual([]);
    });

    test('a card of a category with capital work in progress: "Sổ cái" opens the general ledger on it', async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page);
      const { cwipCard } = await prepare(page);
      await page.goto(`${applicationUrl}/fixed-assets/assets/${cwipCard}`, { waitUntil: 'networkidle' });
      await expect(drawer(page)).toBeVisible({ timeout: 45_000 });
      await drawer(page).locator('[data-action=asset-actions]').first().click();
      await expect(page.locator('[data-action=asset-ledger]')).toBeVisible();
      await shot(page, 'asset-menu-ledger');
      await page.locator('[data-action=asset-ledger]').click();
      await expect(page).toHaveURL(new RegExp(`general-ledger\\?voucher=${cwipCard}&from=2026-08-31&to=2026-08-31`, 'u'), { timeout: 30_000 });
      await expect(page.locator('main, [data-slot=report-page]').first()).toBeVisible();
      await shot(page, 'ledger-on-card');
      expect(await overflow(page)).toBe(true);
    });

    test('Yêu cầu thanh toán asks which schedule rows, then saves a draft', async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page);
      const { invoice } = await prepare(page);
      settingsBefore ??= await get(page, 'accounting/settings');
      await send(page, 'put', 'accounting/settings', { fetchPaymentScheduleInPaymentRequest: true, createPrInDraftStatus: true });
      const free = (await get(page, `accounting/paymentRequests/availableSchedules?referenceDoctype=salesInvoice&referenceName=${invoice}`)) as Row;
      test.skip(free.items.length < 2, 'the copy of the invoice has fewer than two free rows');
      await page.goto(`${applicationUrl}/sales/sales-invoices/${invoice}`, { waitUntil: 'networkidle' });
      await expect(drawer(page)).toBeVisible({ timeout: 45_000 });
      await drawer(page).getByRole('button', { name: /Thao tác|Actions/u }).first().click();
      await page.getByRole('menuitem', { name: /Yêu cầu thanh toán/u }).click();
      const dialog = page.locator('[data-slot=payment-request-schedules]');
      await expect(dialog).toBeVisible({ timeout: 20_000 });
      const boxes = dialog.getByRole('checkbox');
      await expect(boxes).toHaveCount(free.items.length);
      for (let index = 0; index < free.items.length; index += 1)
        await expect(boxes.nth(index)).toBeChecked();
      await shot(page, 'schedule-dialog');
      expect(await overflow(page)).toBe(true);
      // Untick every row: the dialog says to pick one; tick the second again and confirm.
      for (let index = 0; index < free.items.length; index += 1) await boxes.nth(index).click();
      await page.getByRole('button', { name: /Tạo yêu cầu thanh toán/u }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await boxes.nth(1).click();
      await page.getByRole('button', { name: /Tạo yêu cầu thanh toán/u }).click();
      await expect(page).toHaveURL(/payment-requests\/[0-9a-f-]{36}/u, { timeout: 30_000 });
      const id = page.url().match(/payment-requests\/([0-9a-f-]{36})/u)![1]!;
      const saved = (await get(page, `documents/paymentRequest/records/${id}`)) as Row;
      expect(saved.paymentRequestStatus).toBe('draft');
      expect(Number(saved.grandTotal)).toBe(Number(free.items[1].paymentAmount));
      await shot(page, 'request-draft');
      // Asking again offers only the other row.
      const left = (await get(page, `accounting/paymentRequests/availableSchedules?referenceDoctype=salesInvoice&referenceName=${invoice}`)) as Row;
      expect((left.items as Row[]).map((item) => item.id)).toEqual([free.items[0].id]);
      made.push({ type: 'paymentRequest', id });
    });

    test('with both settings off the click opens the unsaved form and nothing is saved', async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page);
      const { invoice } = await prepare(page);
      settingsBefore ??= await get(page, 'accounting/settings');
      const off = await send(page, 'put', 'accounting/settings', { fetchPaymentScheduleInPaymentRequest: false, createPrInDraftStatus: false });
      expect(off.status).toBe(200);
      const countOf = async () =>
        ((await get(page, `documents/paymentRequest/records?limit=1&filter=${filterOf('referenceName', 'eq', invoice)}`)) as Row).total;
      const before = await countOf();
      await page.goto(`${applicationUrl}/sales/sales-invoices/${invoice}`, { waitUntil: 'networkidle' });
      await expect(drawer(page)).toBeVisible({ timeout: 45_000 });
      await drawer(page).getByRole('button', { name: /Thao tác|Actions/u }).first().click();
      await page.getByRole('menuitem', { name: /Yêu cầu thanh toán/u }).click();
      await expect(page).toHaveURL(/payment-requests\/new\?fromInvoice=salesInvoice/u, { timeout: 30_000 });
      await expect(page.locator('[data-slot=payment-request-schedules]')).toHaveCount(0);
      await shot(page, 'request-unsaved');
      expect(await overflow(page)).toBe(true);
      expect(await countOf()).toBe(before);
      await send(page, 'put', 'accounting/settings', {
        fetchPaymentScheduleInPaymentRequest: settingsBefore.fetchPaymentScheduleInPaymentRequest,
        createPrInDraftStatus: settingsBefore.createPrInDraftStatus,
      });
    });

    test('Thiết lập: the two switches of "Yêu cầu thanh toán" save and read again after a reload', async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page);
      settingsBefore ??= await get(page, 'accounting/settings');
      await page.goto(`${applicationUrl}/settings/accounting/settings`, { waitUntil: 'networkidle' });
      const ask = page.locator('[data-setting-id=fetchPaymentScheduleInPaymentRequest]');
      const draft = page.locator('[data-setting-id=createPrInDraftStatus]');
      await expect(ask).toBeVisible({ timeout: 30_000 });
      await ask.scrollIntoViewIfNeeded();
      await shot(page, 'settings-group');
      const wasAsk = (await ask.getByRole('switch').getAttribute('aria-checked')) === 'true';
      const wasDraft = (await draft.getByRole('switch').getAttribute('aria-checked')) === 'true';
      await ask.getByRole('switch').click();
      await draft.getByRole('switch').click();
      await page.getByRole('button', { name: /^Lưu/u }).first().click();
      await expect.poll(async () => ((await get(page, 'accounting/settings')) as Row).createPrInDraftStatus).toBe(!wasDraft);
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('[data-setting-id=fetchPaymentScheduleInPaymentRequest]').getByRole('switch')).toHaveAttribute('aria-checked', String(!wasAsk));
      await expect(page.locator('[data-setting-id=createPrInDraftStatus]').getByRole('switch')).toHaveAttribute('aria-checked', String(!wasDraft));
      expect(await overflow(page)).toBe(true);
      // Back as it was.
      await send(page, 'put', 'accounting/settings', { fetchPaymentScheduleInPaymentRequest: wasAsk, createPrInDraftStatus: wasDraft });
      const now = (await get(page, 'accounting/settings')) as Row;
      expect([now.fetchPaymentScheduleInPaymentRequest, now.createPrInDraftStatus]).toEqual([wasAsk, wasDraft]);
    });
  });
}
