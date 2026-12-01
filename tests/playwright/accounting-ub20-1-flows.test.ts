/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// U-B20-1 flows against the running application (the fixed-asset card and the asset movement):
//   1  An [e2e] asset category (accounts 211, 2141 and 6274, a 60-month straight-line book) and an [e2e] fixed-asset item are made through the
//      API; the card of 60.000.000 is typed on the screen (the item and the place picked, the net amount typed) and the book rows fill by
//      themselves from the category; the card is saved and approved.
//   2  The card is moved to another place and to a person from its "Điều chuyển" tab (the form opens with the card in its first row), the
//      card shows the new place and person; the movement is cancelled and the card is back where it was; the card is cancelled.
//   Run at 1440 with the mouse, and at 390 with the finger (touch) for the same steps.
// Everything a run makes says "[e2e]" and is cancelled at the end. Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
// [SHOTS_DIR=…] [KEEP=1] pnpm exec playwright test tests/playwright/accounting-ub20-1-flows.test.ts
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
test.use({ actionTimeout: 15_000 });
const expect = baseExpect.configure({ timeout: 15_000 });

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

async function signIn(page: Page) {
  const response = await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: origin() },
  });
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function post(page: Page, path: string, data: unknown): Promise<Row> {
  const response = await page.request.post(`${applicationUrl}/api/${path}`, { data, headers: writeHeaders() });
  expect(response.status(), `${path} ${await response.text()}`).toBeLessThan(300);
  return ((await response.json()) as { data: Row }).data;
}
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

interface Made {
  readonly type: string;
  readonly id: string;
}
const made: Made[] = [];
const idOfUrl = (page: Page): string => new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;
async function statusOf(page: Page, { type, id }: Made): Promise<string> {
  const response = await page.request.get(`${applicationUrl}/api/documents/${type}/records/${id}/process`);
  if (response.status() !== 200) return 'gone';
  return ((await response.json()) as { data: { status: string } }).data.status;
}
async function undo(page: Page, item: Made): Promise<void> {
  const status = await statusOf(page, item);
  const base = `${applicationUrl}/api/documents/${item.type}/records/${item.id}`;
  if (status === 'approved')
    await page.request.post(`${base}/cancel`, { data: { reason: 'e2e cleanup' }, headers: writeHeaders() });
  else if (status === 'draft') await page.request.delete(base, { headers: writeHeaders() });
}

const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({ has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]') })
    .first();
/** The search box of an open picker holds the focus: typing before it does would land in a cell of the form. */
async function searchFocused(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        return active?.tagName === 'INPUT' && active.closest('[data-doc-field]') === null;
      }),
    )
    .toBe(true);
}
/**
 * Types into the open picker's search box. With the mouse the box holds the focus by itself; on the phone the keyboard is not raised
 * on its own, so the box is found (the visible input outside the form's cells) and tapped before it is typed into.
 */
async function typeSearch(page: Page, text: string, touch: boolean): Promise<void> {
  if (!touch) {
    await searchFocused(page);
    await page.keyboard.type(text);
    return;
  }
  const handle = await page.evaluateHandle(() => {
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input')].filter((input) => {
      const rect = input.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || input.closest('[data-doc-field]') !== null || input.type === 'hidden') return false;
      // Only a box nothing covers: the page behind an open drawer or sheet has inputs too.
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return top === input || input.contains(top);
    });
    return boxes.at(-1) ?? null;
  });
  const box = handle.asElement();
  if (!box) throw new Error('The picker has no search box');
  await box.tap();
  await box.fill(text);
}
/** A click with the mouse, or a tap with the finger when the run is the phone's. */
async function press(target: Locator, touch: boolean): Promise<void> {
  if (touch) await target.tap();
  else await target.click();
}
/** Picks a day of the month the open date picker shows. */
async function pickDay(page: Page, day: number, touch: boolean): Promise<void> {
  await press(
    page
      .locator('[role=gridcell]:not([data-outside]) button')
      .filter({ hasText: new RegExp(`^${day}$`, 'u') })
      .first(),
    touch,
  );
  await page.waitForTimeout(800);
}
async function pickFrom(page: Page, field: Locator, searchText: string, option: RegExp | string, touch: boolean) {
  await press(field.getByRole('combobox').first(), touch);
  await typeSearch(page, searchText, touch);
  await press(page.getByRole('option', { name: option }).first(), touch);
  await page.waitForTimeout(1200);
}

const MARK = `[e2e] TSCĐ UB20 ${Date.now().toString(36).slice(-4)}`;
let setup: { item: string; hall: string; yard: string; category: string };

async function accountId(page: Page, number: string): Promise<string> {
  const filter = encodeURIComponent(JSON.stringify([{ field: 'accountNumber', op: 'contains', value: number }]));
  const found = (await get(page, `documents/account/records?filter=${filter}&limit=10`)) as unknown as { items: Row[] };
  return found.items.find((row) => row.accountNumber === number)!.id as string;
}
async function idByName(page: Page, type: string, name: string): Promise<string> {
  const filter = encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: name }]));
  const found = (await get(page, `documents/${type}/records?filter=${filter}&limit=10`)) as unknown as { items: Row[] };
  return found.items.find((row) => row.name === name)!.id as string;
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  // The category: the fixed asset account 211, the accumulated depreciation of the tangible fixed assets 2141 (214 itself is a group) and the
  // depreciation expense 6274, with the 60-month straight-line book a new card takes.
  const category = await post(page, 'documents/assetCategory/records', {
    values: { name: `${MARK} nhóm` },
    lines: {
      financeBooks: [
        { values: { depreciationMethod: 'straightLine', totalNumberOfDepreciations: 60, frequencyOfDepreciation: 1 } },
      ],
      accounts: [
        {
          values: {
            fixedAssetAccount: await accountId(page, '211'),
            accumulatedDepreciationAccount: await accountId(page, '2141'),
            depreciationExpenseAccount: await accountId(page, '6274'),
          },
        },
      ],
    },
  });
  made.push({ type: 'assetCategory', id: category.id as string });
  const first = async (type: string): Promise<string> =>
    ((await get(page, `documents/${type}/records?limit=1`)) as unknown as { items: Row[] }).items[0]!.id as string;
  const item = await post(page, 'documents/item/records', {
    code: `E2E-${crypto.randomUUID().slice(0, 8)}`, // Item Code naming: the code is required (item.py:185)
    values: {
      name: `${MARK} máy cắt`,
      uom: await first('uom'),
      itemGroup: await first('itemGroup'),
      itemType: 'service',
      isFixedAsset: true,
      assetCategory: category.id,
    },
  });
  made.push({ type: 'item', id: item.id as string });
  setup = {
    item: `${MARK} máy cắt`,
    category: category.id as string,
    hall: await idByName(page, 'location', '[e2e] Xưởng 08bda'),
    yard: await idByName(page, 'location', '[e2e] Sân 08bda'),
  };
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  // Items and categories have no cancel: the item is left switched off as the run's own leftover if it cannot be removed.
  if (!keep)
    for (const item of [...made].reverse()) {
      if (item.type === 'item' || item.type === 'assetCategory') {
        await page.request.delete(`${applicationUrl}/api/documents/${item.type}/records/${item.id}`, {
          headers: writeHeaders(),
        });
      } else await undo(page, item);
    }
  await page.close();
});

for (const phone of [false, true]) {
  const name = phone ? '390 touch' : '1440';
  test.describe(`at ${name}`, () => {
    test.use({
      viewport: phone ? { width: 390, height: 900 } : { width: 1440, height: 1100 },
      hasTouch: phone,
      isMobile: phone,
    });
    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });
    const tag = phone ? 'phone' : 'desk';

    test(`card of 60.000.000: the books fill by themselves, approve, move, cancel the move, cancel the card (${name})`, async ({ page }) => {
      // ---- the card
      await page.goto(`${applicationUrl}/accounting/assets/new`, { waitUntil: 'networkidle' });
      const dlg = drawer(page);
      await expect(dlg.locator('[data-doc-field=itemCode]')).toBeVisible({ timeout: 45_000 });
      await pickFrom(page, dlg.locator('[data-doc-field=itemCode]'), MARK, new RegExp(MARK.replace(/[[\]]/gu, '\\$&'), 'u'), phone);
      // The name and the category come from the item.
      await expect(dlg.locator('[data-doc-field=assetName] input')).toHaveValue(new RegExp(`${setup.item.slice(0, 12).replace(/[[\]]/gu, '\\$&')}`, 'u'));
      await pickFrom(page, dlg.locator('[data-doc-field=location]'), 'Xưởng 08bda', /Xưởng 08bda/u, phone);
      // The server asks for a cost centre unless the company names one for the depreciation: the card names its own.
      await press(dlg.locator('[data-doc-field=costCenter]').getByRole('combobox').first(), phone);
      await press(page.getByRole('option').first(), phone);
      await page.waitForTimeout(800);
      // The card has a custodian from the start (a transfer with a person names the one who gives the asset up).
      await press(dlg.getByText('Thông tin khác', { exact: true }).first(), phone);
      await press(dlg.locator('[id$="-custodian"]').first(), phone);
      await press(page.getByRole('option').first(), phone);
      await page.waitForTimeout(800);
      await press(dlg.locator('[data-doc-field=calculateDepreciation] [role=switch]'), phone);
      for (const field of ['purchaseDate', 'availableForUseDate']) {
        // Day 1: the books start on the category's date or today (accounting/assetDefaults), and a card may not start before it is bought.
        await press(dlg.locator(`[data-doc-field=${field}] [data-slot=popover-trigger]`).first(), phone);
        await pickDay(page, 1, phone);
      }
      // No book rows before the amount: the amount is what asks the category.
      await dlg.locator('[data-doc-field=netPurchaseAmount] input').fill('60000000');
      await dlg.locator('[data-doc-field=netPurchaseAmount] input').blur();
      await expect(dlg.getByText(/60 lần, mỗi 1 tháng/u).first()).toBeVisible({ timeout: 20_000 });
      await shot(page, `ub20-card-books-${tag}`);
      const created = page.waitForResponse(
        (response) => response.request().method() === 'POST' && /documents\/asset\/records$/u.test(response.url()),
      );
      await press(dlg.getByRole('button', { name: /Lưu nháp/u }).last(), phone);
      const answer = await created;
      if (answer.status() >= 300) await shot(page, `ub20-card-save-failed-${tag}`);
      expect(answer.status(), await answer.text()).toBeLessThan(300);
      await expect(page).toHaveURL(/\/accounting\/assets\/[0-9a-f-]{36}/u, { timeout: 20_000 });
      const card: Made = { type: 'asset', id: idOfUrl(page) };
      made.push(card);
      await page.waitForTimeout(1500);
      await shot(page, `ub20-card-saved-${tag}`);
      await press(page.getByRole('button', { name: 'Xác nhận', exact: true }).first(), phone);
      await expect.poll(() => statusOf(page, card), { timeout: 20_000 }).toBe('approved');
      let record = await get(page, `documents/asset/records/${card.id}`);
      expect(record.location).toBe(setup.hall);
      expect(record.assetStatus).toBe('submitted');
      const keeper = record.custodian as string;
      expect(keeper).toBeTruthy();
      await shot(page, `ub20-card-approved-${tag}`);

      // ---- the movement, from the card's tab
      await page.goto(`${applicationUrl}/accounting/asset-movements/new?fromAsset=${card.id}`, { waitUntil: 'networkidle' });
      const move = drawer(page);
      // The card is in the first row as a transfer, with its place.
      await expect(move.getByText(/Xưởng 08bda/u).first()).toBeVisible({ timeout: 30_000 });
      await shot(page, `ub20-movement-prefilled-${tag}`);
      // The person is given too: "Chuyển vị trí và giao người" opens the cells of both.
      await press(move.locator('[data-doc-field=purpose]').getByRole('combobox').first(), phone);
      await press(page.getByRole('option', { name: 'Chuyển vị trí và giao người' }), phone);
      await page.waitForTimeout(800);
      await press(move.locator('[id*="-assets-0-targetLocation"]').first(), phone);
      await typeSearch(page, 'Sân 08bda', phone);
      await press(page.getByRole('option', { name: /Sân 08bda/u }).first(), phone);
      await page.waitForTimeout(800);
      await press(move.locator('[id*="-assets-0-toEmployee"]').first(), phone);
      await press(page.getByRole('option').nth(1), phone);
      await page.waitForTimeout(800);
      await shot(page, `ub20-movement-form-${tag}`);
      const madeMove = page.waitForResponse(
        (response) => response.request().method() === 'POST' && /documents\/assetMovement\/records$/u.test(response.url()),
      );
      await press(move.getByRole('button', { name: /Lưu nháp/u }).last(), phone);
      const moveAnswer = await madeMove;
      if (moveAnswer.status() >= 300) await shot(page, `ub20-movement-save-failed-${tag}`);
      expect(moveAnswer.status(), await moveAnswer.text()).toBeLessThan(300);
      await expect(page).toHaveURL(/\/accounting\/asset-movements\/[0-9a-f-]{36}/u, { timeout: 20_000 });
      const movement: Made = { type: 'assetMovement', id: idOfUrl(page) };
      made.push(movement);
      await page.waitForTimeout(1500);
      await press(page.getByRole('button', { name: 'Xác nhận', exact: true }).first(), phone);
      await expect.poll(() => statusOf(page, movement), { timeout: 20_000 }).toBe('approved');

      // ---- the card moved
      record = await get(page, `documents/asset/records/${card.id}`);
      expect(record.location).toBe(setup.yard);
      expect(record.custodian).toBeTruthy();
      expect(record.custodian).not.toBe(keeper);
      await page.goto(`${applicationUrl}/accounting/assets/${card.id}`, { waitUntil: 'networkidle' });
      await expect(drawer(page).getByText(/Sân 08bda/u).first()).toBeVisible({ timeout: 30_000 });
      await shot(page, `ub20-card-moved-${tag}`);

      // ---- the movement cancelled: the card is back
      await undo(page, movement);
      record = await get(page, `documents/asset/records/${card.id}`);
      expect(record.location).toBe(setup.hall);
      expect(record.custodian).toBe(keeper);
      await page.reload({ waitUntil: 'networkidle' });
      await expect(drawer(page).getByText(/Xưởng 08bda/u).first()).toBeVisible({ timeout: 30_000 });
      await shot(page, `ub20-card-reverted-${tag}`);

      // ---- the card cancelled
      if (keep) return;
      await undo(page, card);
      expect(await statusOf(page, card)).toBe('cancelled');
    });
  });
}
