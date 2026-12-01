/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The frame of System settings › Kế toán and the parts it is built from (docs/design/accounting-ui.md, "Làm lại", sessions A
// and B), against the running application: the linked-record field (× inside the box, root-coloured numbers, no cut names),
// the form frame (70rem column, rows, "Đã sửa" with the old value, the save bar that says how many), and the leave question that
// can save. (The in-page settings search and its "/" shortcut were removed to follow ERPNext, commit 2530dcdc.)
// Nothing is saved: every change is discarded or left by "Bỏ thay đổi". Signs in with an account that may read and update
// the accounting settings, given by whoever runs it; SHOTS_DIR, when set, receives a screenshot per step. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-settings-frame.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

const shot = async (page: Page, name: string) => {
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number; clientWidth: number })
          .scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

const sizes = [
  { width: 1440, height: 900 },
  { width: 1024, height: 800 },
  { width: 768, height: 1000 },
  { width: 390, height: 844 },
];
for (const scheme of ['light', 'dark'] as const) {
  for (const { width, height } of sizes) {
    const touch = width < 1024;
    test.describe(`${scheme} at ${width}px`, () => {
      test.use({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: width < 768,
        colorScheme: scheme,
      });
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      const tag = `${scheme}-${width}`;

      test('the company tab: the 70rem frame, the linked-record field and the leave question', async ({
        page,
      }) => {
        await signIn(page);
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        // The head names the module, not the tab; the frame is one centred column.
        await expect(
          page.getByRole('heading', { level: 1, name: 'Kế toán' }),
        ).toBeVisible();
        const frame = page.locator('[data-slot="settings-form-frame"]');
        await expect(frame).toBeVisible();
        const box = await frame.boundingBox();
        expect(box!.width).toBeLessThanOrEqual(1120 + 1);
        expect(await fitsTheViewport(page)).toBe(true);
        await shot(page, `company-${tag}`);

        // The account field: × inside the box, number in bold, name never cut.
        const revenue = page.getByRole('combobox', {
          name: 'Tài khoản doanh thu',
          exact: true,
        });
        await revenue.scrollIntoViewIfNeeded();
        const field = await revenue.boundingBox();
        const clearBox = await revenue
          .locator('xpath=..')
          .locator('[data-slot="picker-clear"]')
          .boundingBox();
        if (clearBox) {
          expect(clearBox.x).toBeGreaterThanOrEqual(field!.x);
          expect(clearBox.x + clearBox.width).toBeLessThanOrEqual(
            field!.x + field!.width,
          );
          // Not nested: the open button holds no button.
          expect(await revenue.locator('button').count()).toBe(0);
        }
        await press(revenue);
        const options = page.getByRole('option');
        await expect(options.first()).toBeVisible();
        await shot(page, `company-picker-${tag}`);
        const cut = await page.locator('[role="option"] .truncate').count();
        expect(cut).toBe(0);
        // Take the last choice offered, so the field changes.
        const count = await options.count();
        await press(options.nth(count - 1));
        expect(await fitsTheViewport(page)).toBe(true);

        // Leaving with a change: three ways out, "Ở lại" is the one with the focus.
        await press(page.getByRole('tab', { name: 'Khoá sổ' }));
        const question = page.getByRole('alertdialog');
        await expect(question).toBeVisible();
        const buttons = question.getByRole('button');
        await expect(buttons).toHaveText([
          'Ở lại',
          'Bỏ thay đổi',
          'Lưu rồi đi',
        ]);
        await expect(
          question.getByRole('button', { name: 'Ở lại' }),
        ).toBeFocused();
        await shot(page, `leave-${tag}`);
        await page.keyboard.press('Enter');
        await expect(question).toBeHidden();
        await expect(page).toHaveURL(/accounting\/company/u);
        // The bar says how many fields changed; "Bỏ thay đổi" puts everything back without asking.
        const bar = page.locator('[data-slot="save-bar"]');
        await expect(bar).toContainText('Đã sửa 1 ô');
        await shot(page, `company-dirty-${tag}`);
        await press(bar.getByRole('button', { name: 'Bỏ thay đổi' }));
        await expect(bar).toBeHidden();
      });

      test('the closing tab: a changed row, its old value, the bar, "Bỏ thay đổi"', async ({
        page,
      }) => {
        await signIn(page);
        await page.goto(`${applicationUrl}/settings/accounting/closing`);
        const row = page.locator(
          '[data-setting-id="roleAllowedForFrozenEntries"]',
        );
        await expect(row).toBeVisible();
        await shot(page, `closing-${tag}`);
        const select = row.getByRole('combobox');
        await press(select);
        const choices = page.getByRole('option');
        await expect(choices.first()).toBeVisible();
        // The last role of the list: the field starts empty or on another role, so this changes it.
        const total = await choices.count();
        await press(choices.nth(total - 1));
        await expect(row.locator('[data-slot="changed-chip"]')).toHaveText(
          'Đã sửa',
        );
        await expect(row.locator('[data-slot="previous-value"]')).toContainText(
          'Trước khi sửa',
        );
        const bar = page.locator('[data-slot="save-bar"]');
        await expect(bar).toContainText('Đã sửa 1 ô');
        // The page keeps the bar's height free: after scrolling to the foot the last row is not under the bar.
        await page.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        const last = await page
          .locator('[data-slot="setting-row"]')
          .last()
          .boundingBox();
        const barBox = await bar.boundingBox();
        expect(last!.y + last!.height).toBeLessThanOrEqual(barBox!.y + 1);
        await shot(page, `closing-dirty-${tag}`);
        await press(bar.getByRole('button', { name: 'Bỏ thay đổi' }));
        await expect(row.locator('[data-slot="changed-chip"]')).toBeHidden();
        await expect(bar).toBeHidden();
      });
    });
  }
}
