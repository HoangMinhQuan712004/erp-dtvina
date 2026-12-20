/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// U-B20-3 flow against the running application (ERPNext Asset Value Adjustment, Asset Repair, Asset Capitalization), on an approved "[e2e]" card:
//   1  A value adjustment lowering the card by 1.000.000 is typed from the card's menu, approved; the card's value and its schedule change.
//   2  It is cancelled; the card and its schedule are as they were.
//   3  A pending repair is typed from the card's menu; the card shows "Đang hỏng".
//   4  The repair is marked completed (the completion date is filled), takes a purchase invoice and its cost, is added to the asset cost and approved.
//   5  It is cancelled; the card is as it was.
//   6  A new composite card is typed, its notice leads to a capitalization of one card and one service into it, approved.
//   7  It is cancelled; the cards are as they were, and the composite card is deleted.
// 390 touch: steps 1 and 3 by tapping.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-ub20-3-flows.test.ts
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
const SHOTS = '/tmp/erp2-ub20-3';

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
const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value);
const filterOf = (...conditions: Row[]) =>
  encodeURIComponent(JSON.stringify(conditions));

test.use({ actionTimeout: 20_000 });

const FIXTURE = '[e2e] TSCĐ UB20-3';

async function accountId(page: Page, number: string): Promise<string> {
  const found = await get(
    page,
    `documents/account/records?filter=${filterOf({ field: 'accountNumber', op: 'contains', value: number })}&limit=10`,
  );
  return (found.items as Row[]).find((row) => row.accountNumber === number)!
    .id as string;
}
async function firstOf(page: Page, type: string): Promise<Row> {
  return (
    (await get(page, `documents/${type}/records?limit=1`)).items as Row[]
  )[0]!;
}

/**
 * The card the flow works on: an approved "[e2e]" card that calculates depreciation and is not out of order. A cleaned database has
 * none (the clean-up cancels or turns off what the flows left), so the first run makes a category, an item and a card of 60.000.000
 * over 60 months, approved, and keeps them: an approved card cannot be removed and the flow leaves it as it found it.
 */
async function findCard(page: Page): Promise<Row> {
  const card = await findOrMakeCard(page);
  // The depreciation that is due is booked first, as the daily job does at 01:20 (the "Ghi khấu hao" button of the card). Capitalising
  // a card books its depreciation up to the capitalization date and cancelling it does not take that back (asset_capitalization.py), so a
  // card with due rows nobody has booked yet ends the flow two periods lower than it started: the value the flow compares with is
  // read after the due rows are booked. Booking again books nothing.
  const booked = await send(
    page,
    'post',
    `accounting/assets/${card.id}/bookDepreciation`,
    {},
  );
  expect(booked.status, JSON.stringify(booked.body).slice(0, 300)).toBeLessThan(
    300,
  );
  return card;
}

async function findOrMakeCard(page: Page): Promise<Row> {
  const search = () =>
    get(
      page,
      `documents/asset/records?q=${encodeURIComponent('[e2e]')}&limit=50&filter=${filterOf(
        { field: 'status', op: 'eq', value: 'approved' },
        {
          field: 'assetStatus',
          op: 'in',
          value: ['submitted', 'partiallyDepreciated'],
        },
        { field: 'calculateDepreciation', op: 'eq', value: true },
      )}`,
    );
  const found = ((await search()).items as Row[])[0];
  if (found) return found;
  const named = async (type: string): Promise<Row | undefined> =>
    (
      (
        await get(
          page,
          `documents/${type}/records?limit=100&q=${encodeURIComponent(FIXTURE)}`,
        )
      ).items as Row[]
    ).find((row) => String(row.name).startsWith(FIXTURE));
  let category = await named('assetCategory');
  if (!category) {
    const made = await send(page, 'post', 'documents/assetCategory/records', {
      values: { name: `${FIXTURE} nhóm` },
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
              capitalWorkInProgressAccount: await accountId(page, '2411'),
            },
          },
        ],
      },
    });
    expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(
      300,
    );
    category = made.body.data as Row;
  }
  let item = await named('item');
  if (!item) {
    const ref = await firstOf(page, 'item');
    const made = await send(page, 'post', 'documents/item/records', {
      code: `E2E-${crypto.randomUUID().slice(0, 8)}`, // Item Code naming: the code is required (item.py:185)
      values: {
        name: `${FIXTURE} máy`,
        uom: (await firstOf(page, 'uom')).id,
        itemGroup: ref.itemGroup,
        itemType: 'service',
        isFixedAsset: true,
        assetCategory: category.id,
      },
    });
    expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(
      300,
    );
    item = made.body.data as Row;
  }
  const cost = (
    (
      await get(
        page,
        `documents/costCenter/records?limit=1&filter=${filterOf({ field: 'name', op: 'contains', value: 'Phòng Kế toán' })}`,
      )
    ).items as Row[]
  )[0]!;
  const location = (
    (
      await get(
        page,
        `documents/location/records?limit=1&filter=${filterOf({ field: 'name', op: 'contains', value: '[e2e] Xưởng' })}`,
      )
    ).items as Row[]
  )[0]!;
  const record = await send(page, 'post', 'documents/asset/records', {
    values: {
      itemCode: item.id,
      assetName: `${FIXTURE} thẻ`,
      location: location.id,
      costCenter: cost.id,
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
  expect(record.status, JSON.stringify(record.body).slice(0, 300)).toBeLessThan(
    300,
  );
  const approved = await send(
    page,
    'post',
    `documents/asset/records/${record.body.data.id}/transitions/submit`,
    {},
  );
  expect(
    approved.status,
    JSON.stringify(approved.body).slice(0, 300),
  ).toBeLessThan(300);
  const again = ((await search()).items as Row[])[0];
  expect(
    again,
    'the made card is approved and calculates depreciation',
  ).toBeTruthy();
  return again!;
}
const cardNow = (page: Page, id: string) =>
  get(page, `documents/asset/records/${id}`);

/** Huỷ of a record page: the "…" menu of the header, then the plain "Huỷ <số>?" question (form.js, no reason box). */
async function cancelInUi(page: Page) {
  await page.getByRole('button', { name: 'Thao tác khác' }).click();
  await page.getByRole('menuitem', { name: 'Huỷ', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .last()
    .getByRole('button', { name: /^Huỷ chứng từ/u })
    .last()
    .click();
}

/** Types a date into the date picker named `label` (dd/mm/yyyy). */
async function typeDate(page: Page, label: string | RegExp, text: string) {
  await page.getByLabel(label).first().click();
  const box = page.getByPlaceholder('dd/mm/yyyy');
  await box.fill(text);
  await box.press('Enter');
}

/** Saves the draft with the bottom bar's main button, then approves it from its own page. */
async function saveAndApprove(page: Page) {
  await page.locator('[data-slot="doc-bar-primary"]').first().click();
  // The save opens the draft; the draft's "Xác nhận" approves it.
  await page
    .getByRole('button', { name: 'Xác nhận' })
    .first()
    .click({ timeout: 30_000 });
  await expect(page.getByText('Đã duyệt').first()).toBeVisible({
    timeout: 30_000,
  });
}

/** The difference account is chosen by the person (asset_value_adjustment.json `difference_account`, no default). */
async function chooseDifferenceAccount(page: Page, touch: boolean) {
  const box = page.getByRole('combobox', { name: /Tài khoản chênh lệch/ });
  await box.click();
  // On a phone the picker is a sheet whose search box is not focused: it is filled by name.
  const search = page.getByPlaceholder('Gõ mã hoặc tên');
  if (touch) await search.fill('412');
  else await page.keyboard.type('412');
  const option = page.getByRole('option', { name: /412/ }).first();
  if (touch) await option.tap();
  else await option.click();
}

async function openActions(page: Page, action: string, touch: boolean) {
  const menu = page.locator('[data-action="asset-actions"]');
  if (touch) await menu.tap();
  else await menu.click();
  const item = page.locator(`[data-action="${action}"]`);
  if (touch) await item.tap();
  else await item.click();
}

async function scheduleText(page: Page, id: string): Promise<string> {
  await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
    waitUntil: 'networkidle',
  });
  await page
    .getByRole('tab', { name: 'Lịch khấu hao' })
    .click({ timeout: 60_000 });
  await page.waitForTimeout(800);
  return (
    await page.locator('[role="tabpanel"]:visible').first().innerText()
  ).replace(/\s+/g, ' ');
}

test('a card is adjusted, repaired and capitalised, each approved and cancelled (1440 mouse)', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const made: { type: string; id: string }[] = [];
  let composite = '';
  try {
    await signIn(page);
    const card = await findCard(page);
    const id = card.id as string;
    const before = await cardNow(page, id);
    const scheduleBefore = await scheduleText(page, id);

    // 1: a value adjustment from the card's menu
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await openActions(page, 'asset-adjust', false);
    await page.waitForURL(/asset-value-adjustments\/new\?fromAsset=/);
    await expect(page.getByRole('combobox', { name: 'Tài sản' })).toContainText(
      before.number,
    );
    await typeDate(page, 'Ngày đánh giá lại', '30/11/2026');
    const current = Number(before.valueAfterDepreciation);
    await page.getByLabel('Giá trị mới').fill(String(current - 1_000_000));
    await page.getByLabel('Giá trị mới').press('Tab');
    await chooseDifferenceAccount(page, false);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            [...document.querySelectorAll('input')].some((input) =>
              /-1\.000\.000/.test(input.value),
            ) || /-1\.000\.000/.test(document.body.innerText),
        ),
      )
      .toBe(true);
    await page.screenshot({ path: `${SHOTS}/flow-1-form.png` });
    await saveAndApprove(page);
    await page.waitForURL(/asset-value-adjustments\/[0-9a-f-]{36}/, {
      timeout: 30_000,
    });
    const adjustmentId = page
      .url()
      .match(/asset-value-adjustments\/([0-9a-f-]{36})/)![1]!;
    made.push({ type: 'assetValueAdjustment', id: adjustmentId });
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${SHOTS}/flow-1-approved.png` });
    // The card follows the approval a moment later (an effect after the commit): read until it did, as the cancel below does.
    await expect(async () => {
      const adjusted = await cardNow(page, id);
      expect(Number(adjusted.valueAfterDepreciation)).toBe(current - 1_000_000);
    }).toPass({ timeout: 20_000 });
    const scheduleAfter = await scheduleText(page, id);
    expect(scheduleAfter).not.toBe(scheduleBefore);
    await page.screenshot({ path: `${SHOTS}/flow-1-card-schedule.png` });

    // 2: cancel it
    await page.goto(
      `${applicationUrl}/fixed-assets/asset-value-adjustments/${adjustmentId}`,
      { waitUntil: 'networkidle' },
    );
    await cancelInUi(page);
    await expect(async () => {
      const back = await cardNow(page, id);
      expect(Number(back.valueAfterDepreciation)).toBe(current);
    }).toPass({ timeout: 20_000 });
    expect(await scheduleText(page, id)).toBe(scheduleBefore);
    await page.screenshot({ path: `${SHOTS}/flow-2-cancelled.png` });

    // 3: a pending repair
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await openActions(page, 'asset-repair', false);
    await page.waitForURL(/asset-repairs\/new\?fromAsset=/);
    await typeDate(page, 'Ngày hỏng', '29/11/2026');
    await page.getByLabel('Mô tả sự cố').fill('[e2e] hỏng trục chính');
    await page.screenshot({ path: `${SHOTS}/flow-3-form.png` });
    await page.getByRole('button', { name: /^Lưu/ }).first().click();
    await page.waitForURL(/asset-repairs\/[0-9a-f-]{36}/, { timeout: 30_000 });
    const repairId = page.url().match(/asset-repairs\/([0-9a-f-]{36})/)![1]!;
    made.push({ type: 'assetRepair', id: repairId });
    await page.waitForLoadState('networkidle');
    expect((await cardNow(page, id)).assetStatus).toBe('outOfOrder');
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await expect(
      page.locator('[data-asset-status="outOfOrder"]').first(),
    ).toContainText('Đang hỏng');
    await page.screenshot({ path: `${SHOTS}/flow-3-out-of-order.png` });

    // 4: completed, with a purchase invoice, added to the asset cost, approved
    await page.goto(`${applicationUrl}/fixed-assets/asset-repairs/${repairId}`, {
      waitUntil: 'networkidle',
    });
    await page.getByText('Hoàn thành', { exact: true }).first().click();
    await expect(page.getByLabel(/Ngày hoàn thành/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Thêm hoá đơn mua' }).click();
    // An approved purchase invoice with an expense line that is neither stock nor a fixed asset.
    const invoices = await get(
      page,
      'documents/purchaseInvoice/records?limit=50',
    );
    let invoiceNumber = '';
    for (const row of (invoices.items ?? []) as Row[]) {
      if (row.status !== 'approved') continue;
      const found = await get(
        page,
        `accounting/assetRepairs/purchaseInvoiceAccounts?purchaseInvoice=${row.id}`,
      );
      if (
        (found.accounts ?? []).some(
          (item: { available: number }) => item.available > 0,
        )
      ) {
        invoiceNumber = String(row.number);
        break;
      }
    }
    expect(
      invoiceNumber,
      'an approved purchase invoice with an expense line',
    ).not.toBe('');
    await page.getByRole('combobox', { name: 'Hoá đơn mua' }).click();
    // The picker lists the twenty latest approved invoices; the chosen one may be older, so it is searched by number.
    await page.getByPlaceholder('Tìm hoá đơn mua').fill(invoiceNumber);
    await page
      .getByRole('option', { name: new RegExp(invoiceNumber) })
      .first()
      .click();
    // The invoice fills the expense account when it has one; otherwise it is chosen here.
    await page.waitForTimeout(1500);
    const account = page.getByRole('combobox', { name: 'Tài khoản chi phí' });
    await page.screenshot({ path: `${SHOTS}/flow-4-account.png` });
    if (!/\d{3}/.test((await account.innerText()) ?? '')) {
      await account.click();
      await page.getByRole('option').first().click();
    }
    await expect(
      page.getByRole('textbox', { name: 'Chi phí sửa chữa của dòng' }).first(),
    ).not.toHaveValue('');
    await page.screenshot({ path: `${SHOTS}/flow-4-form.png` });
    await page
      .getByRole('switch', { name: 'Vốn hoá chi phí sửa chữa' })
      .click();
    await page.getByLabel('Kéo dài thời gian sử dụng (tháng)').fill('12');
    // An open draft is saved with its own "Lưu", then its "Xác nhận" approves it.
    await page.getByRole('button', { name: /^Lưu/ }).first().click();
    await page
      .getByRole('button', { name: 'Xác nhận' })
      .first()
      .click({ timeout: 30_000 });
    await expect(async () => {
      const done = await get(page, `documents/assetRepair/records/${repairId}`);
      expect(done.status).toBe('approved');
    }).toPass({ timeout: 30_000 });
    const repaired = await cardNow(page, id);
    expect(Number(repaired.additionalAssetCost)).toBeGreaterThan(
      Number(before.additionalAssetCost ?? 0),
    );
    await page.screenshot({ path: `${SHOTS}/flow-4-approved.png` });

    // 5: cancel it
    await page.goto(`${applicationUrl}/fixed-assets/asset-repairs/${repairId}`, {
      waitUntil: 'networkidle',
    });
    await cancelInUi(page);
    await expect(async () => {
      const back = await cardNow(page, id);
      expect(Number(back.additionalAssetCost ?? 0)).toBe(
        Number(before.additionalAssetCost ?? 0),
      );
      expect(back.assetStatus).not.toBe('outOfOrder');
    }).toPass({ timeout: 20_000 });

    // 6: a new composite card, then the capitalization of the card and a service into it
    const items = (await get(
      page,
      'documents/asset/options/itemCode?search=UB20',
    )) as unknown as Row[];
    const locations = (await get(
      page,
      'documents/asset/options/location?search=',
    )) as unknown as Row[];
    await page.goto(`${applicationUrl}/fixed-assets/assets/new`, {
      waitUntil: 'networkidle',
    });
    await page.getByRole('combobox', { name: /Mặt hàng/ }).click();
    await page
      .getByRole('option', {
        name: new RegExp(items[0]!.name.replace(/[[\]]/g, '\\$&')),
      })
      .first()
      .click();
    await page.getByRole('combobox', { name: /Loại tài sản/ }).click();
    await page
      .getByRole('option', { name: 'Tài sản gộp', exact: true })
      .click();
    await page.getByRole('combobox', { name: /Vị trí/ }).click();
    await page.getByRole('option', { name: locations[0]!.name }).click();
    await typeDate(page, /Ngày mua/, '30/11/2026');
    await page.screenshot({ path: `${SHOTS}/flow-6-composite-form.png` });
    await page.getByRole('button', { name: /^Lưu/ }).first().click();
    await page.waitForURL(/accounting\/assets\/[0-9a-f-]{36}/, {
      timeout: 30_000,
    });
    composite = page.url().match(/assets\/([0-9a-f-]{36})/)![1]!;
    await page.waitForLoadState('networkidle');
    await expect(
      page.locator('[data-slot="asset-capitalize-first"]'),
    ).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/flow-6-notice.png` });
    await page.locator('[data-action="asset-capitalize"]').click();
    await page.waitForURL(/asset-capitalizations\/new\?fromAsset=/);
    await typeDate(page, 'Ngày ghi sổ', '30/11/2026');
    await page.getByRole('button', { name: 'Thêm tài sản' }).click();
    await page.getByRole('combobox', { name: 'Tài sản' }).last().click();
    // The list is paged: the card is found by its number, as a person types it (with the mouse the typing lands in the list).
    await page.waitForTimeout(600); // the list mounts and takes focus a moment after the click
    await page.keyboard.type(String(before.number));
    await page
      .getByRole('option', { name: new RegExp(before.number) })
      .first()
      .click();
    await expect(page.locator('[data-doc-row]').first()).toContainText(
      money(Number(before.valueAfterDepreciation)),
    );
    await page.getByRole('button', { name: 'Thêm dịch vụ' }).click();
    await page.getByRole('combobox', { name: 'Mặt hàng dịch vụ' }).click();
    await page.keyboard.type('Tư vấn');
    await page
      .getByRole('option', { name: /Tư vấn giải pháp/ })
      .first()
      .click();
    await page
      .getByRole('combobox', { name: 'Tài khoản chi phí' })
      .last()
      .click();
    await page.keyboard.type('6422');
    await page
      .getByRole('option', { name: /Chi phí vật liệu quản lý/ })
      .first()
      .click();
    // The consumed card's row has a price of its own: the service row is the one with the service's item cell.
    await page
      .locator('[data-doc-row]')
      .filter({
        has: page.getByRole('combobox', { name: 'Mặt hàng dịch vụ' }),
      })
      .getByLabel('Đơn giá')
      .fill('2000000');
    await page.screenshot({ path: `${SHOTS}/flow-6-capitalization-form.png` });
    await saveAndApprove(page);
    await page.waitForURL(/asset-capitalizations\/[0-9a-f-]{36}/, {
      timeout: 30_000,
    });
    const capitalizationId = page
      .url()
      .match(/asset-capitalizations\/([0-9a-f-]{36})/)![1]!;
    made.push({ type: 'assetCapitalization', id: capitalizationId });
    await expect(async () => {
      const done = await get(
        page,
        `documents/assetCapitalization/records/${capitalizationId}`,
      );
      expect(done.status).toBe('approved');
    }).toPass({ timeout: 40_000 });
    await page.screenshot({ path: `${SHOTS}/flow-6-approved.png` });
    const target = await cardNow(page, composite);
    // ERPNext books the consumed card's depreciation up to the capitalization date before it takes its value (asset_capitalization.py), so what
    // the composite card gets is the card's value after that booking, not the value the flow started with: the first run on a card that
    // is due three periods starts at 60.000.000 and the target gets 57.000.000 + 2.000.000.
    const consumed = await cardNow(page, id);
    expect(consumed.assetStatus).toBe('capitalized');
    expect(Number(target.valueAfterDepreciation)).toBe(
      Number(consumed.valueAfterDepreciation) + 2_000_000,
    );
    expect(Number(consumed.valueAfterDepreciation)).toBeLessThanOrEqual(
      Number(before.valueAfterDepreciation),
    );
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await page.screenshot({ path: `${SHOTS}/flow-6-consumed-card.png` });

    // 7: cancel it
    await page.goto(
      `${applicationUrl}/fixed-assets/asset-capitalizations/${capitalizationId}`,
      { waitUntil: 'networkidle' },
    );
    await cancelInUi(page);
    await expect(async () => {
      const back = await cardNow(page, id);
      expect(['submitted', 'partiallyDepreciated']).toContain(back.assetStatus);
    }).toPass({ timeout: 30_000 });
    const final = await cardNow(page, id);
    expect(Number(final.valueAfterDepreciation)).toBe(current);
  } finally {
    // What a failed run left approved is cancelled again (newest first), so the card goes back to what it was.
    for (const doc of [...made].reverse()) {
      const row = await get(page, `documents/${doc.type}/records/${doc.id}`);
      if (row.status === 'approved')
        await send(
          page,
          'post',
          `documents/${doc.type}/records/${doc.id}/transitions/cancel`,
          { reason: '[e2e] cleanup' },
        );
      else if (row.status === 'draft')
        await send(page, 'delete', `documents/${doc.type}/records/${doc.id}`);
    }
    // The composite card is a draft: it goes away.
    if (composite)
      await send(page, 'delete', `documents/asset/records/${composite}`);
    await context.close();
  }
});

test('the adjustment and the repair are typed by touch (390)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  let repairId = '';
  let adjustmentId = '';
  try {
    await signIn(page);
    const card = await findCard(page);
    const id = card.id as string;
    const before = await cardNow(page, id);
    const current = Number(before.valueAfterDepreciation);

    // 1 by touch
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await openActions(page, 'asset-adjust', true);
    await page.waitForURL(/asset-value-adjustments\/new\?fromAsset=/);
    await page.getByLabel('Ngày đánh giá lại').first().tap();
    await page.getByPlaceholder('dd/mm/yyyy').fill('30/11/2026');
    await page.getByPlaceholder('dd/mm/yyyy').press('Enter');
    await page.getByLabel('Giá trị mới').tap();
    await page.getByLabel('Giá trị mới').fill(String(current - 1_000_000));
    await page.getByLabel('Giá trị mới').press('Tab');
    await chooseDifferenceAccount(page, true);
    await page.screenshot({ path: `${SHOTS}/touch-1-form.png` });
    await page.locator('[data-slot="doc-bar-primary"]').first().tap();
    await page.waitForURL(/asset-value-adjustments\/[0-9a-f-]{36}/, {
      timeout: 30_000,
    });
    adjustmentId = page
      .url()
      .match(/asset-value-adjustments\/([0-9a-f-]{36})/)![1]!;
    await page.waitForLoadState('networkidle');
    // The saved draft is approved by its own "Xác nhận", by touch.
    await page.getByRole('button', { name: 'Xác nhận' }).first().tap();
    await expect(page.getByText('Đã duyệt').first()).toBeVisible({
      timeout: 30_000,
    });
    await page.screenshot({ path: `${SHOTS}/touch-1-approved.png` });
    await expect(async () => {
      expect(Number((await cardNow(page, id)).valueAfterDepreciation)).toBe(
        current - 1_000_000,
      );
    }).toPass({ timeout: 20_000 });
    await send(
      page,
      'post',
      `documents/assetValueAdjustment/records/${adjustmentId}/transitions/cancel`,
      { reason: '[e2e]' },
    );
    await expect(async () => {
      expect(Number((await cardNow(page, id)).valueAfterDepreciation)).toBe(
        current,
      );
    }).toPass({ timeout: 20_000 });

    // 3 by touch
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await openActions(page, 'asset-repair', true);
    await page.waitForURL(/asset-repairs\/new\?fromAsset=/);
    await page.getByLabel('Ngày hỏng').first().tap();
    await page.getByPlaceholder('dd/mm/yyyy').fill('29/11/2026');
    await page.getByPlaceholder('dd/mm/yyyy').press('Enter');
    await page.screenshot({ path: `${SHOTS}/touch-3-form.png` });
    await page.getByRole('button', { name: /^Lưu/ }).first().tap();
    await page.waitForURL(/asset-repairs\/[0-9a-f-]{36}/, { timeout: 30_000 });
    repairId = page.url().match(/asset-repairs\/([0-9a-f-]{36})/)![1]!;
    await page.waitForLoadState('networkidle');
    await page.goto(`${applicationUrl}/fixed-assets/assets/${id}`, {
      waitUntil: 'networkidle',
    });
    await expect(
      page.locator('[data-asset-status="outOfOrder"]').first(),
    ).toContainText('Đang hỏng');
    await page.screenshot({ path: `${SHOTS}/touch-3-out-of-order.png` });
  } finally {
    if (adjustmentId) {
      const row = await get(
        page,
        `documents/assetValueAdjustment/records/${adjustmentId}`,
      );
      if (row.status === 'approved')
        await send(
          page,
          'post',
          `documents/assetValueAdjustment/records/${adjustmentId}/transitions/cancel`,
          { reason: '[e2e] cleanup' },
        );
      else if (row.status === 'draft')
        await send(
          page,
          'delete',
          `documents/assetValueAdjustment/records/${adjustmentId}`,
        );
    }
    if (repairId)
      await send(page, 'delete', `documents/assetRepair/records/${repairId}`);
    await context.close();
  }
});
