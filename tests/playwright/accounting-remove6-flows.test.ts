/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// Remove-6 flows (asset card buttons as asset.js shows them) built on the U-B20-2 set-up; was: U-B20-2 flows against the running application (the depreciation schedule, the purchase of a fixed asset and its sale):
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

    test(`a one-unit card offers Tách thẻ, the scrap date starts empty and is required (${name})`, async ({
      page,
    }) => {
      const card = await makeCard(page);
      await page.goto(`${applicationUrl}/accounting/assets/${card.id}`, {
        waitUntil: 'networkidle',
      });
      const dlg = drawer(page);
      await press(dlg.locator('[data-action=asset-actions]').first(), phone);
      // asset.js: Split Asset is in Actions whatever the quantity.
      await expect(page.locator('[data-action=asset-split]').first()).toBeVisible();
      await expect(page.locator('[data-action=asset-move]').first()).toBeVisible();
      await expect(page.locator('[data-action=asset-scrap]').first()).toBeVisible();
      await shot(page, `remove6-actions-${tag}`);
      // The split dialog refuses a quantity that leaves nothing, in words.
      await press(page.locator('[data-action=asset-split]').first(), phone);
      const split = page.locator('[data-slot=asset-split-dialog]');
      await expect(split).toBeVisible();
      await split.locator('input').fill('1');
      await press(
        page.locator('button:has-text("Tách thẻ")').last(),
        phone,
      );
      await expect(page.getByText(/Nhập số nguyên/u).first()).toBeVisible();
      await shot(page, `remove6-split-${tag}`);
      await page.keyboard.press('Escape');
      await expect(split).toBeHidden();
      // The scrap dialog: the date is empty; confirming says so and sends nothing.
      await press(dlg.locator('[data-action=asset-actions]').first(), phone);
      await press(page.locator('[data-action=asset-scrap]').first(), phone);
      const scrap = page.locator('[data-slot=asset-scrap-dialog]');
      await expect(scrap).toBeVisible();
      await expect(scrap.locator('#asset-scrap-date')).not.toContainText(/\d{2}\/\d{2}\/\d{4}/u);
      await press(
        page.locator('button:has-text("Huỷ bỏ tài sản")').last(),
        phone,
      );
      await expect(scrap.getByText('Chọn ngày huỷ bỏ.')).toBeVisible();
      expect(await statusOf(page, card)).toBe('approved');
      await shot(page, `remove6-scrap-${tag}`);
      if (keep) return;
      await page.keyboard.press('Escape');
      await undo(page, card);
      expect(await statusOf(page, card)).toBe('cancelled');
    });
  });
}
