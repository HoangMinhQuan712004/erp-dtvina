/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// U-B20-2 flows against the running application (the depreciation schedule, the purchase of a fixed asset and its sale):
//   1  Depreciation: an [e2e] card of 60.000.000, straight line over 5 years, is approved; its tab "Lịch khấu hao" shows 60 rows of 1.000.000;
//      "Ghi khấu hao" on the first period that is due books it and the entry number shows; the entry is cancelled and the row is open again;
//      the card is cancelled.
//   2  Purchase and sale: an [e2e] purchase invoice of a fixed-asset item, quantity 2, typed on the screen (the location cell asks for the place),
//      approved; two draft cards are made and listed under "Liên quan" of the invoice; one card is approved and sold from its "Bán" button (the
//      sales invoice opens with the card in its row), the sales entries hold 811 and 711; the sale is cancelled; the card is scrapped and
//      restored; everything is cancelled.
//   Run at 1440 with the mouse, and at 390 with the finger (touch) for the same steps.
// Everything a run makes says "[e2e]" and is cancelled at the end. Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
// [SHOTS_DIR=…] [KEEP=1] pnpm exec playwright test tests/playwright/accounting-ub20-2-flows.test.ts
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
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: origin() },
    },
  );
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  // The request context reuses a socket the server closed while the page was busy (Node's 5 s keep-alive): that read fails with
  // ECONNRESET before the server sees it, so it is asked again. Any other failure, and any answer but 200, still fails the test.
  let response;
  for (let attempt = 0; ; attempt += 1) {
    try {
      response = await page.request.get(`${applicationUrl}/api/${path}`);
      break;
    } catch (error) {
      if (attempt >= 2 || !/ECONNRESET|socket hang up/u.test(String(error)))
        throw error;
    }
  }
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
  expect(
    done.status,
    `${path} ${JSON.stringify(done.body).slice(0, 400)}`,
  ).toBeLessThan(300);
  return done.body.data as Row;
}
const step = (page: Page, type: string, id: string, name: string) =>
  send(
    page,
    'post',
    `documents/${type}/records/${id}/transitions/${name}`,
    name === 'cancel' ? { reason: '[e2e] cleanup' } : {},
  );
// SHOTS_VARIANTS=1 (desk run only): each screen is also taken at 1024 and 768, and in dark mode at 1440, then the page goes back as it was.
const variants = process.env.SHOTS_VARIANTS === '1';
const shot = async (page: Page, name: string) => {
  if (!shots) return;
  await page.screenshot({ path: `${shots}/${name}.png` });
  if (!variants || !name.endsWith('-desk')) return;
  const base = page.viewportSize()!;
  const again = async (
    width: number,
    scheme: 'light' | 'dark',
    label: string,
  ) => {
    await page.setViewportSize({ width, height: base.height });
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(700);
    await page.screenshot({
      path: `${shots}/${name.replace(/-desk$/u, '')}-${label}.png`,
    });
  };
  await again(1024, 'light', '1024-light');
  await again(768, 'light', '768-light');
  await again(base.width, 'dark', 'desk-dark');
  await page.setViewportSize(base);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(400);
};

interface Made {
  readonly type: string;
  readonly id: string;
}
const made: Made[] = [];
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
  if (status === 'approved') await step(page, item.type, item.id, 'cancel');
  else if (status === 'draft')
    await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
}

const drawer = (page: Page): Locator =>
  page
    .locator('[role=dialog]')
    .filter({
      has: page.locator('h2, [data-slot=document-frame], [data-slot=doc-view]'),
    })
    .first();
async function press(target: Locator, touch: boolean): Promise<void> {
  if (touch) await target.tap();
  else await target.click();
}
async function typeInto(
  page: Page,
  text: string,
  touch: boolean,
): Promise<void> {
  if (!touch) {
    await page.keyboard.type(text);
    return;
  }
  const handle = await page.evaluateHandle(() => {
    const boxes = [
      ...document.querySelectorAll<HTMLInputElement>('input'),
    ].filter((input) => {
      const rect = input.getBoundingClientRect();
      if (
        rect.width === 0 ||
        rect.height === 0 ||
        input.closest('[data-doc-field]') !== null ||
        input.type === 'hidden'
      )
        return false;
      const top = document.elementFromPoint(
        rect.x + rect.width / 2,
        rect.y + rect.height / 2,
      );
      return top === input || input.contains(top);
    });
    return boxes.at(-1) ?? null;
  });
  const box = handle.asElement();
  if (!box) throw new Error('The picker has no search box');
  await box.tap();
  await box.fill(text);
}
async function pickFrom(
  page: Page,
  opener: Locator,
  searchText: string,
  option: RegExp | string,
  touch: boolean,
) {
  await press(opener, touch);
  await typeInto(page, searchText, touch);
  await press(page.getByRole('option', { name: option }).first(), touch);
  await page.waitForTimeout(1200);
}
const escaped = (text: string): RegExp =>
  new RegExp(text.replace(/[[\]().*+?^${}|\\]/gu, '\\$&'), 'u');

const MARK = `[e2e] TSCĐ UB20-2 ${Date.now().toString(36).slice(-4)}`;
let setup: {
  category: string;
  plain: string;
  auto: string;
  hall: string;
  supplier: string;
  customer: string;
};

async function accountId(page: Page, number: string): Promise<string> {
  const filter = encodeURIComponent(
    JSON.stringify([{ field: 'accountNumber', op: 'contains', value: number }]),
  );
  const found = (await get(
    page,
    `documents/account/records?filter=${filter}&limit=10`,
  )) as unknown as { items: Row[] };
  return found.items.find((row) => row.accountNumber === number)!.id as string;
}
async function first(page: Page, type: string): Promise<Row> {
  return (
    (await get(page, `documents/${type}/records?limit=1`)) as unknown as {
      items: Row[];
    }
  ).items[0]!;
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  const category = await post(page, 'documents/assetCategory/records', {
    values: { name: `${MARK} nhóm` },
    lines: {
      financeBooks: [
        {
          values: {
            depreciationMethod: 'straightLine',
            totalNumberOfDepreciations: 60,
            frequencyOfDepreciation: 1,
          },
        },
      ],
      accounts: [
        {
          values: {
            fixedAssetAccount: await accountId(page, '211'),
            accumulatedDepreciationAccount: await accountId(page, '2141'),
            depreciationExpenseAccount: await accountId(page, '6274'),
            // A card bought on an invoice is approved through the work-in-progress account (asset.py `cwip`).
            capitalWorkInProgressAccount: await accountId(page, '2411'),
          },
        },
      ],
    },
  });
  made.push({ type: 'assetCategory', id: category.id as string });
  const ref = await first(page, 'item');
  const uom = (await first(page, 'uom')).id;
  const item = (name: string, extra: Row) =>
    post(page, 'documents/item/records', {
      code: `E2E-${crypto.randomUUID().slice(0, 8)}`, // Item Code naming: the code is required (item.py:185)
      values: {
        name,
        uom,
        itemGroup: ref.itemGroup,
        itemType: 'service',
        isFixedAsset: true,
        assetCategory: category.id,
        ...extra,
      },
    });
  const plain = await item(`${MARK} máy cắt`, {});
  const auto = await item(`${MARK} máy tiện`, {
    autoCreateAssets: true,
    assetNamingSeries: 'TS-.YYYY.-',
  });
  made.push(
    { type: 'item', id: plain.id as string },
    { type: 'item', id: auto.id as string },
  );
  const hall = (await get(
    page,
    `documents/location/records?filter=${encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: '[e2e] Xưởng' }]))}&limit=1`,
  )) as unknown as { items: Row[] };
  const supplier = (await get(
    page,
    `documents/supplier/records?filter=${encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: '[e2e]' }]))}&limit=1`,
  )) as unknown as { items: Row[] };
  // Own customer: the ones left by other runs are inactive and the picker does not offer them.
  const customer = await post(page, 'documents/customer/records', {
    values: { name: `${MARK} khách`, customerType: 'company' },
  });
  made.push({ type: 'customer', id: customer.id as string });
  setup = {
    category: category.id as string,
    plain: plain.id as string,
    auto: auto.id as string,
    hall: hall.items[0]!.id as string,
    supplier: supplier.items[0]!.name as string,
    customer: `${MARK} khách`,
  };
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  if (!keep)
    for (const item of [...made].reverse()) {
      if (
        item.type === 'item' ||
        item.type === 'assetCategory' ||
        item.type === 'customer'
      )
        await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
      else await undo(page, item);
    }
  await page.close();
});

/** A card of 60.000.000 over 60 months that starts three months back, so periods are due; approved. */
async function makeCard(page: Page): Promise<Made> {
  const cost = (await get(
    page,
    `documents/costCenter/records?limit=1&filter=${encodeURIComponent(JSON.stringify([{ field: 'name', op: 'contains', value: 'Phòng Kế toán' }]))}`,
  )) as unknown as { items: Row[] };
  const record = await post(page, 'documents/asset/records', {
    values: {
      itemCode: setup.plain,
      assetName: `${MARK} thẻ`,
      location: setup.hall,
      costCenter: cost.items[0]!.id,
      calculateDepreciation: true,
      purchaseDate: '2026-08-31',
      availableForUseDate: '2026-08-31',
      netPurchaseAmount: 60_000_000,
      assetQuantity: 1,
    },
    lines: {
      financeBooks: [
        {
          values: {
            depreciationMethod: 'straightLine',
            totalNumberOfDepreciations: 60,
            frequencyOfDepreciation: 1,
            depreciationStartDate: '2026-09-30',
          },
        },
      ],
    },
  });
  const card: Made = { type: 'asset', id: record.id as string };
  made.push(card);
  const approved = await step(page, 'asset', card.id, 'submit');
  expect(
    approved.status,
    JSON.stringify(approved.body).slice(0, 300),
  ).toBeLessThan(300);
  await expect
    .poll(() => statusOf(page, card), { timeout: 20_000 })
    .toBe('approved');
  return card;
}

const tabOf = (page: Page, name: RegExp): Locator =>
  page.getByRole('tab', { name }).first();

for (const phone of [false, true]) {
  const name = phone ? '390 touch' : '1440';
  test.describe(`at ${name}`, () => {
    test.use({
      viewport: phone
        ? { width: 390, height: 900 }
        : { width: 1440, height: 1100 },
      hasTouch: phone,
      isMobile: phone,
    });
    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });
    const tag = phone ? 'phone' : 'desk';

    test(`depreciation: 60 rows of 1.000.000, book one period, cancel its entry, cancel the card (${name})`, async ({
      page,
    }) => {
      const card = await makeCard(page);
      await page.goto(`${applicationUrl}/fixed-assets/assets/${card.id}`, {
        waitUntil: 'networkidle',
      });
      await press(tabOf(page, /Lịch khấu hao/u), phone);
      const book = drawer(page)
        .locator('[data-slot=asset-schedule-book]')
        .first();
      await expect(book).toBeVisible({ timeout: 30_000 });
      // 60 periods of 1.000.000 make 60.000.000, none booked yet, and the rows are read by page number.
      await expect(book.getByText('60.000.000').first()).toBeVisible();
      await expect(book.getByText('1.000.000').first()).toBeVisible();
      const schedule = (await get(
        page,
        `accounting/assetSchedule?asset=${card.id}`,
      )) as unknown as { schedules: Row[] };
      expect(schedule.schedules[0]!.rows).toHaveLength(60);
      expect(
        schedule.schedules[0]!.rows.every(
          (row: Row) => row.depreciationAmount === 1_000_000,
        ),
      ).toBe(true);
      await shot(page, `ub20-2-schedule-${tag}`);

      // The first period that is due is booked from its button.
      await press(
        book.locator('[data-action=asset-book-depreciation]').first(),
        phone,
      );
      const entryLink = book.locator('a[href*="journal"]').first();
      await expect(entryLink).toBeVisible({ timeout: 30_000 });
      const number = (await entryLink.textContent())!.trim();
      expect(number).toMatch(/\S/u);
      await shot(page, `ub20-2-schedule-booked-${tag}`);
      const after = (await get(
        page,
        `accounting/assetSchedule?asset=${card.id}`,
      )) as unknown as { schedules: Row[] };
      const booked = (after.schedules[0]!.rows as Row[]).filter(
        (row) => row.journalEntry,
      );
      expect(booked).toHaveLength(1);

      // Cancelling the entry opens the row again.
      const cancelled = await step(
        page,
        'journalEntry',
        booked[0]!.journalEntry as string,
        'cancel',
      );
      expect(
        cancelled.status,
        JSON.stringify(cancelled.body).slice(0, 300),
      ).toBeLessThan(300);
      const reopened = (await get(
        page,
        `accounting/assetSchedule?asset=${card.id}`,
      )) as unknown as { schedules: Row[] };
      expect(
        (reopened.schedules[0]!.rows as Row[]).filter(
          (row) => row.journalEntry,
        ),
      ).toHaveLength(0);
      await page.reload({ waitUntil: 'networkidle' });
      await press(tabOf(page, /Lịch khấu hao/u), phone);
      await expect(
        drawer(page).locator('[data-action=asset-book-depreciation]').first(),
      ).toBeVisible({ timeout: 30_000 });
      if (keep) return;
      await undo(page, card);
      expect(await statusOf(page, card)).toBe('cancelled');
    });

    test(`purchase of two cards, sale of one, scrap and restore of the other (${name})`, async ({
      page,
    }) => {
      // ---- the purchase invoice, typed on the screen
      await page.goto(`${applicationUrl}/purchasing/purchase-invoices/new`, {
        waitUntil: 'networkidle',
      });
      let dlg = drawer(page);
      await expect(dlg).toBeVisible({ timeout: 45_000 });
      await pickFrom(
        page,
        dlg.getByText('Chọn nhà cung cấp').first(),
        setup.supplier,
        escaped(setup.supplier),
        phone,
      );
      await page.waitForTimeout(1500);
      await dlg.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
      // The item table comes first; the payment schedule table below it also has `data-doc-row` rows, and the invoice draws one
      // as soon as a due date is known (the supplier's term), so `.last()` was the schedule's row, not the item's.
      const row = dlg.locator('[data-doc-row]').first();
      await pickFrom(
        page,
        row.getByRole('combobox').first(),
        `${MARK} máy tiện`,
        escaped(`${MARK} máy tiện`),
        phone,
      );
      await page.waitForTimeout(1500);
      const qty = row.getByLabel(/^Số lượng/u).first();
      await qty.fill('2');
      await qty.blur();
      const price = row.getByLabel(/^Đơn giá/u).first();
      await price.fill('10000000');
      await price.blur();
      // Two units of 10.000.000 make 20.000.000, and nothing else may have taken the number.
      await expect(qty).toHaveValue('2');
      // The line's details are a popup over the record (owner 2026-12-07): its own dialog, the record behind it is inert, so
      // the figures are typed first and the popup is read and closed ("Xong") before the invoice is saved.
      const open = row.getByRole('button', { name: /Mở chi tiết dòng/u });
      if (await open.count()) await open.click();
      // The popup is the dialog named by the line's item; the record's own dialog stays in the page behind it.
      const popup = page.getByRole('dialog', {
        name: escaped(`${MARK} máy tiện`),
      });
      // The row of a fixed-asset item asks for the place and shows its category; a row of any other item would not.
      await expect(
        popup.getByText('Nhóm tài sản', { exact: true }).first(),
      ).toBeVisible();
      await expect(
        popup.getByText('Vị trí tài sản', { exact: true }).first(),
      ).toBeVisible();
      await shot(page, `ub20-2-purchase-row-${tag}`);
      await pickFrom(
        page,
        popup
          .locator('[data-doc-field$="assetLocation"]')
          .getByRole('combobox')
          .first(),
        '[e2e]',
        /\[e2e\]/u,
        phone,
      );
      await press(popup.getByRole('button', { name: /^Xong/u }), phone);
      await expect(popup).toBeHidden();
      const created = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /documents\/purchaseInvoice\/records$/u.test(response.url()),
      );
      await press(
        dlg.getByRole('button', { name: /Lưu hoá đơn/u }).last(),
        phone,
      );
      const answer = await created;
      if (answer.status() >= 300)
        await shot(page, `ub20-2-purchase-save-failed-${tag}`);
      expect(answer.status(), await answer.text()).toBeLessThan(300);
      await expect(page).toHaveURL(
        /\/purchasing\/purchase-invoices\/[0-9a-f-]{36}/u,
        { timeout: 20_000 },
      );
      const invoice: Made = { type: 'purchaseInvoice', id: idOfUrl(page) };
      made.push(invoice);
      const approved = await step(
        page,
        'purchaseInvoice',
        invoice.id,
        'submit',
      );
      expect(
        approved.status,
        JSON.stringify(approved.body).slice(0, 300),
      ).toBeLessThan(300);
      await page.reload({ waitUntil: 'networkidle' });

      // ---- two draft cards, listed under "Liên quan" of the invoice
      const cards = (await get(
        page,
        `documents/asset/records?filter=${encodeURIComponent(JSON.stringify([{ field: 'purchaseInvoice', op: 'eq', value: invoice.id }]))}&limit=10`,
      )) as unknown as { items: Row[] };
      expect(cards.items).toHaveLength(2);
      for (const item of cards.items)
        made.push({ type: 'asset', id: item.id as string });
      // A card an invoice makes has no available-for-use date; ERPNext asks for it when the card is approved (asset.py:415).
      for (const item of cards.items) {
        const dated = await send(
          page,
          'patch',
          `documents/asset/records/${item.id}`,
          {
            values: { availableForUseDate: item.purchaseDate },
          },
        );
        expect(
          dated.status,
          JSON.stringify(dated.body).slice(0, 300),
        ).toBeLessThan(300);
      }
      await page.waitForTimeout(3000);
      await shot(page, `ub20-2-purchase-approved-${tag}`);
      // The cards are not drawn on the invoice (ERPNext lists them in Connections); the API read above is what proves them.

      // ---- one card is approved and sold from its button
      const [soldCard, keptCard] = cards.items.map((item) => ({
        type: 'asset',
        id: item.id as string,
      }));
      const approvedCard = await step(page, 'asset', soldCard!.id, 'submit');
      expect(
        approvedCard.status,
        JSON.stringify(approvedCard.body).slice(0, 300),
      ).toBeLessThan(300);
      await page.goto(`${applicationUrl}/fixed-assets/assets/${soldCard!.id}`, {
        waitUntil: 'networkidle',
      });
      dlg = drawer(page);
      await expect(
        dlg.locator('[data-action=asset-actions]').first(),
      ).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(800);
      await shot(page, `ub20-2-card-approved-${tag}`);
      await press(dlg.locator('[data-action=asset-actions]').first(), phone);
      await press(page.locator('[data-action=asset-sell]').first(), phone);
      await page.waitForTimeout(600);
      await shot(page, `ub20-2-sell-dialog-${tag}`);
      const sellDialog = page.getByRole('dialog').last();
      await press(
        sellDialog.getByRole('button', { name: /^Bán( ?Enter)?$/u }).last(),
        phone,
      );
      await expect(page).toHaveURL(/sales-invoices\/new\?.*fromAsset=/u, {
        timeout: 20_000,
      });
      dlg = drawer(page);
      await pickFrom(
        page,
        dlg.getByText('Chọn khách hàng').first(),
        setup.customer,
        escaped(setup.customer),
        phone,
      );
      await page.waitForTimeout(1500);
      // The card is in the first row, with the item and what it is worth; the price is the person's.
      const saleRow = dlg.locator('[data-doc-row]').first();
      const rate = saleRow.getByLabel(/^Đơn giá/u).first();
      await rate.fill('9000000');
      await rate.blur();
      // The line's details are a popup over the record (owner 2026-12-07): read and filled there, closed with "Xong".
      const saleOpen = saleRow.getByRole('button', {
        name: /Mở chi tiết dòng/u,
      });
      if (await saleOpen.count()) await saleOpen.click();
      const salePopup = page
        .getByRole('dialog', { name: /Chi tiết dòng|^\[e2e\]/u })
        .last();
      await expect(
        salePopup.getByText('Thẻ tài sản', { exact: true }).first(),
      ).toBeVisible({ timeout: 30_000 });
      await shot(page, `ub20-2-sales-row-${tag}`);
      await pickFrom(
        page,
        salePopup.getByText('Chọn tài khoản kế toán').first(),
        'Doanh thu bán hàng',
        /Doanh thu bán hàng/u,
        phone,
      );
      await pickFrom(
        page,
        salePopup.getByText(/^Chọn trung tâm/u).first(),
        'Phòng Kế toán',
        /Phòng Kế toán/u,
        phone,
      );
      await press(salePopup.getByRole('button', { name: /^Xong/u }), phone);
      await expect(salePopup).toBeHidden();
      const sold = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /documents\/salesInvoice\/records$/u.test(response.url()),
      );
      await press(
        dlg.getByRole('button', { name: /Lưu hoá đơn/u }).last(),
        phone,
      );
      const soldAnswer = await sold;
      if (soldAnswer.status() >= 300)
        await shot(page, `ub20-2-sales-save-failed-${tag}`);
      expect(soldAnswer.status(), await soldAnswer.text()).toBeLessThan(300);
      await expect(page).toHaveURL(/sales-invoices\/[0-9a-f-]{36}/u, {
        timeout: 20_000,
      });
      const sale: Made = { type: 'salesInvoice', id: idOfUrl(page) };
      made.push(sale);
      const saleApproved = await step(page, 'salesInvoice', sale.id, 'submit');
      expect(
        saleApproved.status,
        JSON.stringify(saleApproved.body).slice(0, 300),
      ).toBeLessThan(300);
      const entries = (await get(
        page,
        `accounting/ledger/entries/salesInvoice/${sale.id}`,
      )) as unknown as { entries?: Row[]; items?: Row[] };
      const text = JSON.stringify(entries);
      expect(text).toMatch(/811/u);
      expect(text).toMatch(/711/u);
      await page.reload({ waitUntil: 'networkidle' });
      await shot(page, `ub20-2-sale-approved-${tag}`);
      expect(
        (await get(page, `documents/asset/records/${soldCard!.id}`))
          .assetStatus,
      ).toBe('sold');

      // ---- the sale is cancelled, the card is back
      await undo(page, sale);
      expect(
        (await get(page, `documents/asset/records/${soldCard!.id}`))
          .assetStatus,
      ).not.toBe('sold');

      // ---- the other card: approved, scrapped, restored
      await step(page, 'asset', keptCard!.id, 'submit');
      await page.goto(`${applicationUrl}/fixed-assets/assets/${keptCard!.id}`, {
        waitUntil: 'networkidle',
      });
      dlg = drawer(page);
      await press(dlg.locator('[data-action=asset-actions]').first(), phone);
      await press(page.locator('[data-action=asset-scrap]').first(), phone);
      // The date starts empty (asset.js scrap_asset): pick today in the calendar before confirming.
      await press(page.locator('#asset-scrap-date'), phone);
      await press(
        page
          .locator('[role=gridcell][data-today=true] button, [data-today=true]')
          .first(),
        phone,
      );
      await press(
        page
          .getByRole('dialog')
          .last()
          .getByRole('button', { name: /Huỷ bỏ tài sản/u })
          .last(),
        phone,
      );
      await expect
        .poll(
          async () =>
            (await get(page, `documents/asset/records/${keptCard!.id}`))
              .assetStatus,
          { timeout: 20_000 },
        )
        .toBe('scrapped');
      await page.reload({ waitUntil: 'networkidle' });
      await shot(page, `ub20-2-scrapped-${tag}`);
      await press(
        drawer(page).locator('[data-action=asset-restore]').first(),
        phone,
      );
      await press(
        page
          .getByRole('dialog')
          .last()
          .getByRole('button', { name: /^Khôi phục( ?Enter)?$/u })
          .last(),
        phone,
      );
      await expect
        .poll(
          async () =>
            (await get(page, `documents/asset/records/${keptCard!.id}`))
              .assetStatus,
          { timeout: 20_000 },
        )
        .not.toBe('scrapped');
      // The asset-category form (the switch fix), opened from the list.
      await page.goto(
        `${applicationUrl}/fixed-assets/asset-categories/${setup.category}`,
        { waitUntil: 'networkidle' },
      );
      await page.waitForTimeout(1200);
      await shot(page, `ub20-2-category-form-${tag}`);
      if (keep) return;
      // The cards come before the invoice that made them.
      for (const card of [soldCard!, keptCard!]) await undo(page, card);
      await undo(page, invoice);
    });
  });
}
