/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Wave 6a: the flows of a catalog's record screen on the new frame, against the running application. One "[e2e]" item group
// is made through the API, then at each width:
//   1  open it: the tabs read "Thông tin", "Tệp đính kèm", "Bình luận", "Nhật ký" in this order and no card folds;
//   2  "Sửa" (or `E`), type a new name, Esc: the question "bỏ thay đổi" comes, "Ở lại" keeps the typed name;
//   3  Ctrl S saves, the screen reads again with the new name, the save bar stands at the foot of the pane;
//   4  the "Tệp đính kèm" tab takes a small picture and counts it;
//   5  "⋯", "Xoá", confirm: the drawer closes and the record is gone.
// The record is removed through the API at the end whatever happened.
// APP_URL=https://erpc.superbai.io/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/catalog-flows.test.ts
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

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}

// A 1×1 transparent PNG: the smallest file the attachment allowlist takes.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const profiles = [
  { name: '1440 mouse', width: 1440, height: 900, touch: false },
  { name: '390 touch', width: 390, height: 844, touch: true },
];

for (const profile of profiles)
  test(`an item group: tabs, no fold, edit, Esc, save, a file, delete (${profile.name})`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: profile.width, height: profile.height },
      isMobile: profile.touch,
      hasTouch: profile.touch,
    });
    const page = await context.newPage();
    await signIn(page);
    const name = `[e2e] wave6a ${profile.width}-${Date.now()}`;
    const made = await page.request.post(
      `${applicationUrl}/api/documents/itemGroup/records`,
      { data: { values: { name } }, headers: writeHeaders() },
    );
    expect(made.status()).toBeLessThan(300);
    const id = ((await made.json()) as { data: { id: string } }).data.id;
    try {
      await page.goto(`${applicationUrl}/stock/item-groups/${id}`);
      await page
        .locator('[data-slot=record-header]')
        .waitFor({ timeout: 60_000 });

      // 1 The tabs and the folds.
      const tabs = page.getByRole('tab');
      await expect(tabs.first()).toContainText(/Thông tin|Info/u);
      const labels = (await tabs.allTextContents()).map((text) =>
        text.replace(/\d+$/u, '').trim(),
      );
      expect(labels.slice(-3)).toEqual([
        'Tệp đính kèm',
        'Bình luận',
        'Nhật ký',
      ]);
      await expect(page.locator('[data-slot=record-summary-fold]')).toHaveCount(
        0,
      );
      await expect(page.locator('[data-slot=doc-fold]')).toHaveCount(0);

      // 2 Edit, type, Esc asks, "Ở lại" keeps it.
      const edit = profile.touch
        ? page.locator('[data-slot=catalog-edit-bar] button')
        : page.locator('[data-slot=catalog-edit]');
      await edit.click();
      const box = page.getByRole('textbox').first();
      await box.waitFor();
      const renamed = `${name} sửa`;
      await box.fill(renamed);
      await page.keyboard.press('Escape');
      const stay = page.getByRole('button', { name: /Ở lại|Stay/u });
      await expect(stay).toBeVisible();
      await stay.click();
      await expect(page.getByRole('textbox').first()).toHaveValue(renamed);

      // 3 Ctrl S saves; the bar leaves; the new name reads.
      await page.keyboard.press('Control+s');
      await expect(page.getByText(renamed).first()).toBeVisible();
      await expect(page.locator('[data-slot=doc-bar]')).toHaveCount(0);

      // 4 A file in the "Tệp đính kèm" tab.
      await page.getByRole('tab', { name: /Tệp đính kèm/u }).click();
      await page.locator('input[type=file]').first().setInputFiles({
        name: 'e2e-wave6a.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await expect(page.getByText('e2e-wave6a.png').first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.getByRole('tab', { name: /Tệp đính kèm\s*1/u }),
      ).toBeVisible();

      // 5 Delete from the "⋯" menu.
      await page
        .getByRole('button', { name: /Thao tác khác|More actions/u })
        .click();
      await page.getByRole('menuitem', { name: /Xoá|Delete/u }).click();
      // The confirm question is the last dialog open (the drawer is the first).
      await page
        .locator('[role=alertdialog],[role=dialog]')
        .last()
        .getByRole('button', { name: /^(Xoá|Delete)(\s|$)/u })
        .click();
      await expect(page.locator('[data-slot=record-header]')).toHaveCount(0, {
        timeout: 30_000,
      });
      const after = await page.request.get(
        `${applicationUrl}/api/documents/itemGroup/records/${id}`,
      );
      expect(after.status()).toBe(404);
    } finally {
      await page.request
        .delete(`${applicationUrl}/api/documents/itemGroup/records/${id}`, {
          headers: writeHeaders(),
        })
        .catch(() => undefined);
      await context.close();
    }
  });

// ---------------------------------------------------------------------------------------------------------------------
// The kept features of the record screen (wave 6a, brief section 3): a price list's table (add, edit, delete a line, the
// column settings with "Dính", the column resize handle), an item's picture and an inherited default. 1440 only: under 48rem
// the table is cards.

type Row = Record<string, unknown>;
async function listOf(page: Page, path: string): Promise<Row[]> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: { items: Row[] } }).data.items;
}
async function make(page: Page, type: string, body: unknown): Promise<string> {
  const response = await page.request.post(
    `${applicationUrl}/api/documents/${type}/records`,
    { data: body, headers: writeHeaders() },
  );
  expect(response.status(), type).toBeLessThan(300);
  return ((await response.json()) as { data: { id: string } }).data.id;
}
async function remove(page: Page, type: string, id: string): Promise<void> {
  await page.request
    .delete(`${applicationUrl}/api/documents/${type}/records/${id}`, {
      headers: writeHeaders(),
    })
    .catch(() => undefined);
}

test('a price list: edit, add and delete a line, column settings, resize handle (1440 mouse)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signIn(page);
  const items = await listOf(page, 'documents/item/records?limit=4');
  expect(items.length).toBeGreaterThanOrEqual(3);
  const id = await make(page, 'priceList', {
    values: { name: `[e2e] wave6a price ${Date.now()}` },
    lines: {
      items: [
        { values: { item: items[0]!.id, price: '1000' } },
        { values: { item: items[1]!.id, price: '2000' } },
      ],
    },
  });
  try {
    await page.goto(`${applicationUrl}/sales/price-lists/${id}`);
    await page
      .locator('[data-slot=record-header]')
      .waitFor({ timeout: 60_000 });
    // The first tab is the table and counts its lines.
    await expect(page.getByRole('tab').first()).toContainText(/Giá\s*2/u);
    await page.locator('[data-slot=catalog-edit]').click();

    // Edit the first price.
    const first = page.getByRole('textbox', { name: /Giá, dòng 1/u });
    await first.fill('1500');
    // Add a line: a new row with an item box appears.
    await page.getByRole('button', { name: /^Thêm dòng/u }).click();
    await expect(
      page.getByRole('textbox', { name: /Giá, dòng 3/u }),
    ).toBeVisible();
    // Delete the second line.
    await page.getByRole('button', { name: /^Xoá dòng 2$/u }).click();

    // The handle to resize a column is in the editing header; the column settings open and offer "Dính" for a column.
    await expect(
      page.getByRole('separator', { name: /độ rộng cột/u }).first(),
    ).toBeAttached();
    await page.getByRole('button', { name: /Cấu hình cột/u }).click();
    await expect(page.getByText('Dính').first()).toBeVisible();
    await page.keyboard.press('Escape');

    // Leave without saving: the question comes, "Bỏ thay đổi" drops it, the table reads as stored (2 lines, 1000).
    await page.keyboard.press('Escape');
    await page
      .getByRole('button', { name: /Bỏ thay đổi/u })
      .last()
      .click();
    await expect(page.getByRole('tab').first()).toContainText(/Giá\s*2/u);
  } finally {
    await remove(page, 'priceList', id);
    await context.close();
  }
});

test('an item: its picture shows after upload and an inherited default reads (1440 mouse)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signIn(page);
  // The inherited default: the audit's fixed-asset item has a group whose empty boxes take the company's value.
  await page.goto(
    `${applicationUrl}/stock/items/bf9d35a6-43d3-43d6-ae4c-979390a64fc1`,
  );
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await expect(page.locator('[data-slot=catalog-view-defaults]')).toBeVisible();

  // The picture: an item of its own, one image in "Tệp đính kèm", then the picture is drawn in "Thông tin".
  const groups = await listOf(page, 'documents/itemGroup/records?limit=1');
  const units = await listOf(page, 'documents/uom/records?limit=1');
  const id = await make(page, 'item', {
    code: `E2E-W6A-${Date.now()}`,
    values: {
      name: `[e2e] wave6a item ${Date.now()}`,
      itemGroup: groups[0]!.id,
      uom: units[0]!.id,
    },
  });
  try {
    await page.goto(`${applicationUrl}/stock/items/${id}`);
    await page
      .locator('[data-slot=record-header]')
      .waitFor({ timeout: 60_000 });
    await page.getByRole('tab', { name: /Tệp đính kèm/u }).click();
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'e2e-wave6a-item.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await expect(page.getByText('e2e-wave6a-item.png').first()).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole('tab').first().click();
    await expect(page.locator('[data-slot=item-image] img')).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await remove(page, 'item', id);
    await context.close();
  }
});

test('a price list: a column dragged wider keeps its width after the page is reloaded (1440 mouse)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signIn(page);
  const items = await listOf(page, 'documents/item/records?limit=2');
  const id = await make(page, 'priceList', {
    values: { name: `[e2e] wave6a width ${Date.now()}` },
    lines: {
      items: [{ values: { item: items[0]!.id, price: '1000' } }],
    },
  });
  const handle = () =>
    page.getByRole('separator', { name: /độ rộng cột Giá/u }).first();
  const open = async () => {
    await page.goto(`${applicationUrl}/sales/price-lists/${id}`);
    await page
      .locator('[data-slot=record-header]')
      .waitFor({ timeout: 60_000 });
    await page.locator('[data-slot=catalog-edit]').click();
    await handle().waitFor();
  };
  try {
    await open();
    // The handle belongs to the column's header cell: its width is the column's width.
    const width = () =>
      handle().evaluate(
        (el) => el.parentElement!.getBoundingClientRect().width,
      );
    const before = await width();
    expect(before).toBeGreaterThan(0);
    // Drag the right edge of the "Giá" column 60px to the right, then read the width again.
    const box = (await handle().boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(width).toBeGreaterThan(before + 20);
    const dragged = await width();
    // The widths are saved to the person's settings a moment after the drag.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    // Leave the form without saving and reload: the width is the person's, not the record's.
    await page.keyboard.press('Escape');
    const discard = page.getByRole('button', { name: /Bỏ thay đổi/u }).last();
    if (await discard.isVisible().catch(() => false)) await discard.click();
    await open();
    // The saved widths arrive after the form opens: poll for them.
    await expect
      .poll(async () => Math.abs((await width()) - dragged), {
        timeout: 15_000,
      })
      .toBeLessThan(2);
  } finally {
    await remove(page, 'priceList', id);
    await context.close();
  }
});
