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
